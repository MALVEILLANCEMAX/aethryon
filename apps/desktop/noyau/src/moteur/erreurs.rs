//! Échecs du moteur : code stable (contrat §2.1), une phrase qui dit quoi faire, et ce que dit yt-dlp traduit d'après ses
//! vrais messages (relevés dans la version 2026.12.12). Un message d'yt-dlp n'est jamais montré ni écrit tel quel : il
//! peut contenir l'adresse ou le titre.

/// Codes : `moteur_absent`, `lien_refuse`, `introuvable`, `prive`, `age`, `region`, `robot`, `direct`, `drm`, `reseau`,
/// `espace`, `dossier` (aucun dossier de réception), `ecriture` (dossier de travail), `annule`, `interne`.
#[derive(Clone, Debug, PartialEq)]
pub struct Echec {
    pub code: &'static str,
    pub message: String,
    /// Une version plus récente d'yt-dlp peut réussir : mise à jour, puis UN nouvel essai.
    pub maj: bool,
}

pub fn echec(code: &'static str, message: impl Into<String>) -> Echec {
    Echec { code, message: message.into(), maj: false }
}

/// Même forme que les échecs de la conversion par le serveur : code et message.
impl From<Echec> for crate::conversion::Echec {
    fn from(e: Echec) -> Self {
        Self { code: e.code.into(), message: e.message }
    }
}

pub fn annule() -> Echec {
    echec("annule", "Annulé à ta demande.")
}

pub fn disque_plein() -> Echec {
    echec("espace", "Disque plein : libère de la place, puis réessaie.")
}

/// Le site, tel qu'on le nomme dans un message.
fn site(plateforme: Option<&str>) -> &'static str {
    match plateforme {
        Some("youtube") => "YouTube",
        Some("tiktok") => "TikTok",
        Some("x") => "X",
        _ => "Le site",
    }
}

/// Traduit la sortie d'erreur d'yt-dlp. `serveur` : la plateforme est aussi ouverte sur le serveur (le message peut le
/// proposer). L'ordre compte : « Sign in to confirm you're not a bot » n'est pas une vidéo privée.
pub fn traduire(sortie: &str, plateforme: Option<&str>, serveur: bool) -> Echec {
    let s = sortie.to_lowercase().replace('’', "'");
    let a = |l: &[&str]| l.iter().any(|m| s.contains(m));
    let maj = |e: Echec| Echec { maj: true, ..e };
    let ou_serveur = if serveur { ", ou passe par le serveur" } else { "" };
    if a(&["no space left on device", "errno 28", "winerror 112", "not enough space on the disk", "disk quota exceeded"]) {
        return disque_plein();
    }
    if a(&["unable to open for writing", "errno 13", "winerror 5]", "unable to create directory"]) {
        return echec("ecriture", "Écriture refusée dans le dossier de travail d'AETHRYON : autorise AETHRYON Desktop dans ton antivirus, puis réessaie.");
    }
    if a(&["drm protect", "drm-protect", "use drm"]) {
        return echec("drm", "Cette vidéo est protégée contre la copie : choisis-en une autre.");
    }
    if a(&["premieres in", "live event will begin", "live event has not started", "this live event", "is not currently live", "stream is offline"]) {
        return echec("direct", "Ce direct n'est pas encore disponible en vidéo : réessaie quand la rediffusion est en ligne.");
    }
    if a(&["confirm your age", "age-restricted", "age restricted", "inappropriate for some", "nsfw"]) {
        return echec("age", "Cette vidéo est soumise à une limite d'âge : choisis-en une autre.");
    }
    if a(&["not a bot", "captcha", "http error 429", "too many requests", "rate-limit", "likely being blocked", "ip address is blocked", "ip address is unable", "unusual traffic", "anti-bot", "http error 403"]) {
        return maj(echec("robot", format!("{} demande une vérification : réessaie dans quelques minutes{ou_serveur}.", site(plateforme))));
    }
    if a(&["available in your country", "geo restriction", "geo-restrict", "available from your location", "in your country on copyright"]) {
        return echec("region", "Cette vidéo n'est pas disponible dans ton pays : choisis-en une autre.");
    }
    if a(&["private video", "is private", "protected tweet", "members-only", "members only", "join this channel", "subscriber", "requires payment", "purchase"]) {
        return echec("prive", "Cette vidéo est privée : choisis une vidéo publique.");
    }
    if a(&["registered users", "requires authentication", "authentication is required", "login required", "log in", "sign in", "logged-in", "--cookies", "http error 401"]) {
        return echec("prive", "Cette vidéo demande un compte : choisis une vidéo publique.");
    }
    if a(&["unsupported url", "is not a valid url"]) {
        return echec("lien_refuse", "Page non prise en charge : colle le lien de la page d'une vidéo.");
    }
    if a(&["there is no video in", "no video could be found", "no media found"]) {
        return aucune_video();
    }
    if a(&["http error 404", "http error 410", "video unavailable", "video not available", "has been removed", "no longer available", "does not exist", "tweet is unavailable", "account has been", "video not found", "was not found", "page not found"]) {
        return echec("introuvable", "Vidéo introuvable ou supprimée : vérifie le lien.");
    }
    if a(&[
        "timed out", "timeout", "failed to resolve", "getaddrinfo", "connection refused", "connection reset", "connection aborted", "network is unreachable", "failed to establish", "remote end closed", "http error 5", "certificate", "ssl", "incomplete read",
        "bytes, expected", "winerror 100",
    ]) {
        return echec("reseau", "Connexion impossible ou coupée : vérifie Internet, puis réessaie.");
    }
    // Page lue mais mal comprise : souvent un site qui vient de changer.
    if a(&["no video formats found", "requested format is not available", "unable to extract", "failed to extract", "failed to parse"]) {
        return maj(echec("introuvable", format!("Vidéo illisible pour l'instant : réessaie plus tard{ou_serveur}.")));
    }
    maj(echec("interne", format!("La conversion a échoué : réessaie{ou_serveur}.")))
}

pub fn aucune_video() -> Echec {
    echec("introuvable", "Aucune vidéo sur cette page : ouvre la vidéo, puis copie son lien.")
}

/// Ce que le journal garde d'une erreur : la dernière ligne « ERROR », sans adresse, ni identifiant, ni titre.
pub fn technique(sortie: &str) -> String {
    let l = sortie.lines().rev().find(|l| l.starts_with("ERROR:")).or_else(|| sortie.lines().last()).unwrap_or("").trim_start_matches("ERROR:").trim();
    // « [extracteur] identifiant: cause » → « [extracteur] cause ».
    let l = match l.strip_prefix('[').and_then(|r| r.split_once("] ")) {
        Some((extracteur, r)) => format!("[{extracteur}] {}", r.split_once(": ").map_or(r, |(_, cause)| cause)),
        None => l.to_string(),
    };
    let mots: Vec<&str> = l.split_whitespace().map(|m| if m.contains("://") { "…" } else { m }).collect();
    mots.join(" ").chars().take(200).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Messages réels (source d'yt-dlp 2026.12.12 et serveur local).
    #[test]
    fn erreurs_reelles_traduites() {
        for (sortie, code, maj) in [
            ("ERROR: [youtube] abc: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication.", "robot", true),
            ("ERROR: [youtube] abc: Sign in to confirm your age. This video may be inappropriate for some users.", "age", false),
            ("ERROR: [youtube] abc: Private video. Sign in if you've been granted access to this video", "prive", false),
            ("ERROR: [youtube] abc: Join this channel to get access to members-only content like this video", "prive", false),
            ("ERROR: [youtube] abc: Video unavailable. This video has been removed by the uploader", "introuvable", false),
            ("ERROR: [youtube] abc: Video unavailable. The uploader has not made this video available in your country", "region", false),
            ("ERROR: [youtube] abc: This content isn't available, try again later. Your account has been rate-limited by YouTube", "robot", true),
            ("ERROR: [youtube] abc: YouTube is requiring a captcha challenge before playback", "robot", true),
            ("ERROR: [youtube] abc: All player responses are invalid. Your IP is likely being blocked by Youtube", "robot", true),
            ("ERROR: [youtube] abc: Failed to extract any player response; please report this issue on  https://github.com/yt-dlp/yt-dlp/issues", "introuvable", true),
            ("ERROR: [youtube] abc: Premieres in 3 hours", "direct", false),
            ("ERROR: [youtube] abc: This live event will begin in 5 minutes.", "direct", false),
            ("ERROR: [youtube] abc: Requested format is not available. Use --list-formats for a list of available formats", "introuvable", true),
            ("ERROR: [site] abc: This video is DRM protected", "drm", false),
            ("ERROR: The requested site is known to use DRM protection. It will NOT be supported.", "drm", false),
            ("ERROR: [site] abc: This video is only available for registered users. Use --cookies-from-browser", "prive", false),
            ("ERROR: [site] abc: This video is not available from your location due to geo restriction", "region", false),
            ("ERROR: Unsupported URL: https://exemple.org/secret", "lien_refuse", false),
            ("ERROR: [site] abc: No video formats found!; please report this issue", "introuvable", true),
            ("ERROR: [TikTok] 7: Your IP address is blocked from accessing this post", "robot", true),
            ("ERROR: [TikTok] 7: Video not available, status code 10204", "introuvable", false),
            ("ERROR: [twitter] 1: NSFW tweet requires authentication. Use --cookies", "age", false),
            ("ERROR: [twitter] 1: You are not authorized to view this protected tweet", "prive", false),
            ("ERROR: [twitter] 1: No video could be found in this tweet", "introuvable", false),
            ("ERROR: [Reddit] a: Account authentication is required. Use --cookies", "prive", false),
            ("ERROR: [facebook] 1: This video is age-restricted and requires authentication", "age", false),
            ("ERROR: [Instagram] a: There is no video in this post", "introuvable", false),
            ("ERROR: [twitch:clips] a: This clip is no longer available", "introuvable", false),
            ("ERROR: [generic] mort: Unable to download webpage: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)", "introuvable", false),
            ("ERROR: unable to download video data: HTTP Error 403: Forbidden", "robot", true),
            ("ERROR: [generic] x: Unable to download webpage: HTTP Error 429: Too Many Requests", "robot", true),
            ("ERROR: [generic] x: Unable to download webpage: HTTP Error 503: Service Unavailable", "reseau", false),
            ("ERROR: [generic] x: Unable to download webpage: HTTPConnection(host='127.0.0.1', port=9): Failed to establish a new connection: [Errno 111] Connection refused", "reseau", false),
            ("ERROR: [generic] x: Unable to download webpage: Failed to resolve 'nexiste-pas.invalid' ([Errno -2] Name or service not known)", "reseau", false),
            ("ERROR: unable to write data: [Errno 28] No space left on device\nTraceback (most recent call last):\n  x", "espace", false),
            ("ERROR: unable to open for writing: [Errno 13] Permission denied: 'media.mp4.part'", "ecriture", false),
            ("Traceback (most recent call last):\n[PYI-12:ERROR] Failed to execute script", "interne", true),
            ("", "interne", true),
        ] {
            let e = traduire(sortie, Some("youtube"), true);
            assert_eq!((e.code, e.maj), (code, maj), "{sortie}\n→ {}", e.message);
            assert!(e.message.ends_with('.') && !e.message.contains("ERROR") && e.message.chars().count() <= 150, "{}", e.message);
        }
    }

    #[test]
    fn messages_adaptes_au_site() {
        let bot = "ERROR: [youtube] a: Sign in to confirm you're not a bot";
        assert_eq!(traduire(bot, Some("youtube"), true).message, "YouTube demande une vérification : réessaie dans quelques minutes, ou passe par le serveur.");
        assert_eq!(traduire(bot, Some("vimeo"), false).message, "Le site demande une vérification : réessaie dans quelques minutes.");
        assert_eq!(traduire("ERROR: [youtube] a: Private video.", None, true).message, "Cette vidéo est privée : choisis une vidéo publique.");
    }

    #[test]
    fn journal_sans_adresse_ni_identifiant() {
        assert_eq!(technique("WARNING: x\nERROR: [generic] mon-secret: Unable to download webpage: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)"), "[generic] Unable to download webpage: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)");
        assert_eq!(technique("ERROR: Unsupported URL: https://exemple.org/secret"), "Unsupported URL: …");
        assert_eq!(technique(""), "");
    }
}
