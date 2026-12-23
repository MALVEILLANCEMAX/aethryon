//! Lien confié au PC : n'importe quelle page web PUBLIQUE, en HTTPS (yt-dlp décide de ce qu'il sait lire), sauf les
//! plateformes refusées par décision du propriétaire. Contrôle fait avant toute requête, puis sur l'adresse finale que
//! rend yt-dlp (redirection, lecteur intégré à une autre page).
//!
//! Limite connue : le nom n'est pas résolu ici ; un nom public qui désigne une machine privée n'est pas repéré (le
//! certificat HTTPS exigé par yt-dlp le rend sans intérêt).

use super::erreurs::{echec, Echec};
use crate::conversion;
use unicode_normalization::UnicodeNormalization;

/// Plateformes refusées : nom affiché et domaines (sous-domaines compris). Copie des entrées « refusee » de
/// docs/CATALOGUE-PLATEFORMES.json ; l'essai `parite_avec_le_catalogue` les compare.
pub const REFUSEES: [(&str, &[&str]); 15] = [
    ("YouTube Music", &["music.youtube.com", "music.youtu.be", "music.youtube-nocookie.com", "youtubemusic.com"]),
    ("SoundCloud", &["soundcloud.com", "snd.sc"]),
    ("Spotify", &["spotify.com", "spotify.link"]),
    ("Deezer", &["deezer.com", "deezer.page.link", "dzr.page.link"]),
    ("Apple Music", &["music.apple.com"]),
    ("Amazon Music", &["music.amazon.com", "music.amazon.fr"]),
    ("Tidal", &["tidal.com"]),
    ("Bandcamp", &["bandcamp.com"]),
    ("Mixcloud", &["mixcloud.com"]),
    ("Audiomack", &["audiomack.com"]),
    ("Netflix", &["netflix.com"]),
    ("Disney+", &["disneyplus.com"]),
    ("Prime Video", &["primevideo.com"]),
    ("Canal+", &["canalplus.com"]),
    ("Crunchyroll", &["crunchyroll.com"]),
];

/// Fins de nom qui ne désignent jamais un site public (réseau local, noms réservés, Tor).
const PRIVES: [&str; 14] = ["localhost", "local", "localdomain", "internal", "intranet", "lan", "home", "corp", "private", "arpa", "test", "invalid", "example", "onion"];

const TEXTE_LIEN: &str = "Lien refusé : colle l'adresse complète d'une page web publique (https://…).";

/// Adresse sûre pour yt-dlp : HTTPS (un lien sans schéma ou en HTTP est réécrit), hôte public, ni identifiants, ni port,
/// ni fragment, 2 048 caractères au plus. `essai` : accepte aussi les serveurs locaux du banc (`http://127.0.0.1:…`).
/// Aucun message ne répète le lien.
pub fn valider(brut: &str, essai: bool) -> Result<String, Echec> {
    let refus = || echec("lien_refuse", TEXTE_LIEN);
    let t = brut.trim();
    if t.is_empty() {
        return Err(echec("lien_refuse", "Colle d'abord le lien d'une vidéo."));
    }
    if t.len() > conversion::URL_MAX || t.chars().any(|c| c.is_whitespace() || c.is_control() || c == '\\') {
        return Err(refus());
    }
    if essai && t.starts_with("http://127.0.0.1:") {
        return Ok(t.into());
    }
    let reste = match t.split_once("://") {
        Some((s, r)) if s.eq_ignore_ascii_case("https") || s.eq_ignore_ascii_case("http") => r,
        Some(_) => return Err(refus()),
        None => t,
    };
    let fin = reste.find(['/', '?', '#']).unwrap_or(reste.len());
    let hote = hote_public(reste[..fin].strip_suffix(":443").unwrap_or(&reste[..fin])).ok_or_else(refus)?;
    let url = format!("https://{hote}{}", reste[fin..].split('#').next().unwrap_or(""));
    match refusee(&url) {
        Some(nom) => Err(refus_plateforme(nom)),
        None => Ok(url),
    }
}

pub fn refus_plateforme(nom: &str) -> Echec {
    echec("lien_refuse", format!("{nom} ne permet pas la conversion."))
}

/// Nom d'hôte public, normalisé comme le fera le réseau (pleine chasse, casse, point final) ; `None` : tout le reste
/// (adresse IP sous toutes ses formes, nom sans point, nom réservé, port, identifiants).
fn hote_public(brut: &str) -> Option<String> {
    let h = brut.nfkc().collect::<String>().replace('\u{3002}', ".").to_lowercase();
    let h = h.strip_suffix('.').unwrap_or(&h).to_string();
    let etiquettes: Vec<&str> = h.split('.').collect();
    let fin = etiquettes.last()?;
    let bien_formees = etiquettes.iter().all(|e| (1..=63).contains(&e.len()) && e.chars().all(|c| c.is_alphanumeric() || c == '-' || c == '_'));
    // Un nom dont la fin est un nombre est lu comme une adresse IP (127.1, 0x7f.1…).
    let nombre = fin.bytes().all(|b| b.is_ascii_digit()) || fin.starts_with("0x");
    (h.len() <= 253 && etiquettes.len() >= 2 && bien_formees && !nombre && !PRIVES.contains(fin)).then_some(h)
}

fn hote(url: &str) -> &str {
    let r = url.split_once("://").map_or(url, |(_, r)| r);
    let r = r.split(['/', '?', '#']).next().unwrap_or("");
    let r = r.rsplit_once('@').map_or(r, |(_, h)| h);
    r.split(':').next().unwrap_or("").trim_end_matches('.')
}

fn dans(hote: &str, domaine: &str) -> bool {
    hote == domaine || hote.strip_suffix(domaine).is_some_and(|r| r.ends_with('.'))
}

/// Nom de la plateforme refusée à laquelle mène cette adresse.
pub fn refusee(url: &str) -> Option<&'static str> {
    let h = hote(url).to_lowercase();
    REFUSEES.iter().find(|(_, d)| d.iter().any(|d| dans(&h, d))).map(|(n, _)| *n)
}

/// Condition remise à yt-dlp (`--match-filters`) : il ne télécharge rien d'un direct en cours, ni d'une plateforme
/// refusée atteinte par redirection.
pub fn filtre() -> String {
    let d: Vec<String> = REFUSEES.iter().flat_map(|(_, d)| d.iter()).map(|d| d.replace('.', "\\.")).collect();
    format!("!is_live & webpage_url_domain!~=?'(^|\\.)({})(:[0-9]+)?$'", d.join("|"))
}

/// Plateforme affichée : celle du contrat (`youtube`, `tiktok`, `x`…), sinon le nom du site tiré de son domaine
/// (`www.arte.tv` → `arte`), qui est aussi l'identifiant du catalogue des interfaces (`instagram`, `vimeo`…).
pub fn plateforme(url: &str) -> Option<String> {
    if let Some(p) = conversion::plateforme(url) {
        return Some(p.into());
    }
    let h = hote(url).to_lowercase();
    let e: Vec<&str> = h.split('.').collect();
    // « bbc.co.uk » : la fin publique a deux étiquettes. Une adresse IP n'a pas de nom.
    let i = e.len().checked_sub(2).filter(|i| !e[i + 1].starts_with(|c: char| c.is_ascii_digit()))?;
    let i = if i > 0 && e[i].len() <= 3 && e[i + 1].len() == 2 { i - 1 } else { i };
    let p: String = e[i].chars().filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == '-').take(24).collect();
    (!p.is_empty()).then_some(p)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn page_publique_en_https_seulement() {
        for (brut, attendu) in [
            ("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3#t=4", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3"),
            ("  vimeo.com/123  ", "https://vimeo.com/123"),
            ("http://www.arte.tv/fr/videos/1/", "https://www.arte.tv/fr/videos/1/"),
            ("HTTPS://Exemple.ORG:443?a=b", "https://exemple.org?a=b"),
            ("https://médiathèque.fr/film", "https://médiathèque.fr/film"),
            ("https://exemple.org./v", "https://exemple.org/v"),
        ] {
            assert_eq!(valider(brut, false).unwrap(), attendu, "{brut}");
        }
        let long = format!("https://exemple.org/{}", "a".repeat(2048));
        for brut in [
            "", "bonjour", "https://", "ftp://exemple.org/a", "file:///etc/passwd", "ytsearch:chat", "javascript:alert(1)", "https://moi:mdp@exemple.org/", "https://exemple.org:8080/", "https://localhost/a",
            "https://nas/video", "https://nas.local/v", "https://routeur.lan/", "https://a.internal/", "https://127.0.0.1/", "https://127.1/", "https://2130706433/", "https://0x7f.0x1/", "https://0177.0.0.1/", "https://192.168.1.10/v",
            "https://169.254.169.254/latest/", "https://[::1]/", "https://[fe80::1]/", "https://１２７.0.0.1/", "https://exe\u{ad}mple.org/", "https://a..org/", "https://exemple.org/a b", "https://exemple.org\\@127.0.0.1/", "--exec=calc",
            "http://127.0.0.1:8800/v", &long,
        ] {
            let e = valider(brut, false).expect_err(brut);
            assert_eq!(e.code, "lien_refuse", "{brut}");
            assert!(["", "https://"].contains(&brut) || !e.message.contains(brut), "le lien n'est pas répété");
        }
        assert_eq!(valider("http://127.0.0.1:8800/v/a?x=1", true).unwrap(), "http://127.0.0.1:8800/v/a?x=1");
        assert!(valider("http://127.0.0.2:8800/v", true).is_err());
    }

    #[test]
    fn plateformes_refusees_sous_domaines_compris() {
        for (url, nom) in [
            ("https://music.youtube.com/watch?v=a", "YouTube Music"), ("https://soundcloud.com/a/b", "SoundCloud"), ("https://m.soundcloud.com/a", "SoundCloud"), ("https://open.spotify.com/track/1", "Spotify"), ("https://artiste.bandcamp.com/track/x", "Bandcamp"),
            ("music.apple.com/fr/album/1", "Apple Music"), ("http://www.netflix.com/watch/1", "Netflix"), ("https://WWW.DisneyPlus.com./fr", "Disney+"), ("https://ｓｐｏｔｉｆｙ.com/x", "Spotify"), ("https://deezer。com/x", "Deezer"), ("https://www.canalplus.com/x", "Canal+"),
        ] {
            let e = valider(url, false).expect_err(url);
            assert_eq!((e.code, e.message.as_str()), ("lien_refuse", format!("{nom} ne permet pas la conversion.").as_str()), "{url}");
        }
        for url in ["https://www.youtube.com/watch?v=a", "https://youtu.be/a", "https://notspotify.com/a", "https://exemple.org/?u=https://spotify.com/a", "https://www.apple.com/fr/", "https://tidal.com.exemple.org/"] {
            assert!(valider(url, false).is_ok(), "{url}");
        }
        assert_eq!(refusee("https://user:x@api.soundcloud.com:443/a"), Some("SoundCloud"), "adresse finale rendue par yt-dlp");
        assert!(filtre().starts_with("!is_live & webpage_url_domain!~=?'(^|\\.)(music\\.youtube\\.com|") && !filtre()[1..].contains("&&"));
    }

    /// La copie suit le catalogue : mêmes noms, mêmes domaines, rien d'oublié. Le catalogue est hors de `desktop/` :
    /// scripts/construire.sh le monte dans le conteneur d'essais.
    #[test]
    fn parite_avec_le_catalogue() {
        let chemin = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../docs/api/CATALOGUE-PLATEFORMES.json");
        let Ok(octets) = std::fs::read(chemin) else {
            eprintln!("NON VÉRIFIÉ : {chemin} absent (seul desktop/ est monté).");
            return;
        };
        let v: serde_json::Value = serde_json::from_slice(&octets).unwrap();
        let mut attendues: Vec<(String, Vec<String>)> = v["plateformes"].as_array().unwrap().iter().filter(|p| p["statut"] == "refusee")
            .map(|p| (p["nom"].as_str().unwrap().into(), p["domaines"].as_array().unwrap().iter().map(|d| d.as_str().unwrap().into()).collect())).collect();
        let mut copie: Vec<(String, Vec<String>)> = REFUSEES.iter().map(|(n, d)| (n.to_string(), d.iter().map(|d| d.to_string()).collect())).collect();
        attendues.sort();
        copie.sort();
        assert_eq!(copie, attendues, "recopie les entrées « refusee » du catalogue dans REFUSEES");
    }

    #[test]
    fn plateforme_tiree_du_domaine() {
        for (url, p) in [
            ("https://www.youtube.com/watch?v=a", "youtube"), ("https://x.com/a/status/1", "x"), ("https://bsky.app/profile/a", "bluesky"), ("https://www.instagram.com/reel/a", "instagram"), ("https://vimeo.com/1", "vimeo"),
            ("https://www.arte.tv/fr/", "arte"), ("https://www.bbc.co.uk/a", "bbc"), ("https://old.reddit.com/r/a", "reddit"), ("https://video.unige.ch/a", "unige"),
        ] {
            assert_eq!(plateforme(url).as_deref(), Some(p), "{url}");
        }
        assert_eq!((plateforme("https://мир.рф/a"), plateforme("http://127.0.0.1:8800/v")), (None, None));
    }
}
