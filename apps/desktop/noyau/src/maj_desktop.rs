//! Mise à jour d'AETHRYON Desktop, menée comme celle de Discord : une petite fenêtre cherche, télécharge, puis passe le
//! relais à AETHRYON Setup, qui installe et rouvre l'application (fenêtre et enchaînement : src-tauri/src/maj.rs).
//! Ici, ce qui se vérifie sans Windows :
//!
//! 1. Annonce : `latest.json` à l'adresse FIGÉE `URL_ANNONCE`, publié avec le setup (web/scripts/fetch-downloads.sh) :
//!    `{"version","file","sha256","size","released","notes"}` — `version` est celle d'AETHRYON Desktop contenue dans
//!    le setup (comparée à `crate::VERSION`), `file` le nom du setup (`AETHRYON-Setup-<version du setup>.exe`).
//! 2. Téléchargement du setup (même dossier du site, HTTPS, aucune redirection, taille bornée) dans
//!    `%TEMP%\AETHRYON-mise-a-jour\`, au fil de l'eau et sous un nom provisoire ; taille, SHA-256 et en-tête « MZ »
//!    contrôlés sur le disque. Un setup déjà téléchargé en entier, encore identique à l'annonce, est repris tel quel.
//! 3. Lancement : `AETHRYON-Setup-….exe --mettre-a-jour --attendre <pid> --position x,y`.
//! 4. Garde-fou : la version est notée (`Essai`) AVANT ce lancement. Si AETHRYON redémarre dans une version plus
//!    ancienne, l'installation a échoué : cette version-là n'est plus jamais relancée toute seule.

use crate::reseau::{self, Racines};
use crate::{atomique, horloge};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, AtomicU32};
use std::time::Duration;

/// Adresse de l'annonce, figée (production).
pub const URL_ANNONCE: &str = "https://aethryon.fr/downloads/desktop/latest.json";
const BASE: &str = "https://aethryon.fr/downloads/desktop/";
const ANNONCE_MAX: u64 = 64 * 1024;
/// Le setup 2.0.0-beta.15 fait 9 Mio ; avec les outils de téléchargement (FFmpeg…), bien davantage.
pub const SETUP_MAX: u64 = 300 * 1024 * 1024;
/// Attente de l'annonce au démarrage : ensuite, AETHRYON s'ouvre quoi qu'il arrive.
pub const RECHERCHE_AU_DEMARRAGE: Duration = Duration::from_millis(2500);
/// Attente de l'annonce, application ouverte.
pub const RECHERCHE: Duration = Duration::from_secs(20);
/// Titre de la fenêtre du setup (setup/src-tauri/tauri.conf.json) : son arrivée à l'écran ferme AETHRYON Desktop.
pub const TITRE_DU_SETUP: &str = "Installation d'AETHRYON";
/// Page de téléchargement d'AETHRYON Setup, figée : repli quand le setup publié ne peut pas être lancé.
pub const PAGE_TELECHARGEMENT: &str = "https://aethryon.fr/#porte-desktop";

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Phase {
    Repos,
    Recherche,
    AJour,
    Disponible,
    Telechargement,
    Verification,
    Installation,
    Erreur,
}

/// Ce que voient les fenêtres : commande `maj_etat`, événement `maj` (contrat 3.0, §2.2).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct EtatMaj {
    pub phase: Phase,
    pub actuelle: String,
    /// Version proposée, tant qu'elle n'est pas installée.
    pub version: Option<String>,
    pub notes: Vec<String>,
    /// Octets, pendant le téléchargement.
    pub fait: u64,
    pub total: u64,
    pub message: Option<String>,
}

impl EtatMaj {
    pub fn repos(actuelle: &str) -> EtatMaj {
        EtatMaj { phase: Phase::Repos, actuelle: actuelle.into(), version: None, notes: vec![], fait: 0, total: 0, message: None }
    }
    /// Résultat d'une recherche : `Disponible` ou `AJour`.
    pub fn trouve(r: &Recherche) -> EtatMaj {
        if r.disponible {
            EtatMaj { phase: Phase::Disponible, version: Some(r.annonce.version.clone()), notes: r.annonce.notes.clone(), ..EtatMaj::repos(&r.actuelle) }
        } else {
            EtatMaj { phase: Phase::AJour, ..EtatMaj::repos(&r.actuelle) }
        }
    }
}

#[derive(Clone, Debug)]
pub struct Source {
    base: String,
    racines: Racines,
}

impl Source {
    pub fn production() -> Source {
        Source { base: BASE.into(), racines: Racines::Mozilla }
    }
    #[cfg(any(test, feature = "essais"))]
    pub fn essai(base: &str, autorite_der: Vec<u8>) -> Source {
        Source { base: base.into(), racines: Racines::Essai(autorite_der) }
    }
}

/// `latest.json` d'AETHRYON Desktop, vérifié champ par champ.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Annonce {
    pub version: String,
    pub fichier: String,
    pub sha256: String,
    pub taille: u64,
    pub publiee: String,
    pub notes: Vec<String>,
}

/// Résultat d'une recherche.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Recherche {
    pub actuelle: String,
    pub disponible: bool,
    pub annonce: Annonce,
}

fn parties(v: &str) -> Option<([u64; 3], Option<u64>)> {
    let (noyau, pre) = match v.split_once('-') {
        Some((n, p)) => (n, Some(p.strip_prefix("beta.")?.parse::<u64>().ok()?)),
        None => (v, None),
    };
    let n: Vec<u64> = noyau.split('.').map(|x| if (1..=5).contains(&x.len()) && x.bytes().all(|c| c.is_ascii_digit()) { x.parse().ok() } else { None }).collect::<Option<_>>()?;
    (n.len() == 3).then(|| ([n[0], n[1], n[2]], pre))
}

/// Versions d'AETHRYON Desktop : `1.2.3` ou `1.2.3-beta.N` (une bêta précède la version finale).
pub fn comparer(a: &str, b: &str) -> Option<Ordering> {
    let (x, px) = parties(a)?;
    let (y, py) = parties(b)?;
    Some(x.cmp(&y).then(match (px, py) {
        (None, None) => Ordering::Equal,
        (Some(_), None) => Ordering::Less,
        (None, Some(_)) => Ordering::Greater,
        (Some(p), Some(q)) => p.cmp(&q),
    }))
}

/// Version portée par le nom d'un setup (`AETHRYON-Setup-3.0.0-beta.1.exe`).
fn version_du_setup(nom: &str) -> Option<&str> {
    nom.strip_prefix("AETHRYON-Setup-")?.strip_suffix(".exe").filter(|v| parties(v).is_some())
}

fn date_valide(s: &str) -> bool {
    s.len() == 10 && s.bytes().enumerate().all(|(i, c)| if i == 4 || i == 7 { c == b'-' } else { c.is_ascii_digit() })
}

pub fn lire_annonce(octets: &[u8]) -> Result<Annonce, String> {
    let Ok(serde_json::Value::Object(o)) = serde_json::from_slice::<serde_json::Value>(octets) else {
        return Err("latest.json illisible.".into());
    };
    let refus = |c: &str| Err(format!("latest.json : champ « {c} » invalide."));
    let s = |k: &str| o.get(k).and_then(|v| v.as_str());
    let Some(version) = s("version").filter(|v| parties(v).is_some()) else { return refus("version") };
    let Some(fichier) = s("file").filter(|f| version_du_setup(f).is_some()) else { return refus("file") };
    let Some(sha256) = s("sha256").filter(|h| h.len() == 64 && h.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))) else { return refus("sha256") };
    let Some(taille) = o.get("size").and_then(|v| v.as_u64()).filter(|t| (1..=SETUP_MAX).contains(t)) else { return refus("size") };
    let Some(publiee) = s("released").filter(|d| date_valide(d)) else { return refus("released") };
    let Some(notes) = o.get("notes").and_then(|v| v.as_array()).filter(|n| n.len() <= 30 && n.iter().all(|x| x.is_string())) else { return refus("notes") };
    let notes = notes
        .iter()
        .filter_map(|x| x.as_str())
        .map(|n| n.chars().map(|c| if c.is_control() { ' ' } else { c }).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ").chars().take(240).collect::<String>())
        .filter(|n| !n.is_empty())
        .take(8)
        .collect();
    Ok(Annonce { version: version.into(), fichier: fichier.into(), sha256: sha256.into(), taille, publiee: publiee.into(), notes })
}

/// Lit l'annonce et la compare à la version en cours (`actuelle`, `crate::VERSION` en production).
pub fn rechercher(src: &Source, actuelle: &str, delai: Duration) -> Result<Recherche, String> {
    let corps = reseau::obtenir(&src.racines, &format!("{}latest.json", src.base), ANNONCE_MAX, delai, &mut |_, _| {})?;
    let annonce = lire_annonce(&corps)?;
    let disponible = comparer(&annonce.version, actuelle) == Some(Ordering::Greater);
    Ok(Recherche { actuelle: actuelle.into(), disponible, annonce })
}

/// Recherche du démarrage : répond en `max` au plus, même si le réseau (résolution de nom, pare-feu) ne répond pas.
pub fn rechercher_vite(src: Source, actuelle: &str, max: Duration) -> Result<Recherche, String> {
    let (envoi, reponse) = std::sync::mpsc::channel();
    let v = actuelle.to_string();
    std::thread::spawn(move || {
        let _ = envoi.send(rechercher(&src, &v, max));
    });
    reponse.recv_timeout(max).unwrap_or_else(|_| Err("Délai dépassé : le site ne répond pas assez vite.".into()))
}

/// Dossier des téléchargements de mise à jour (`%TEMP%\AETHRYON-mise-a-jour`).
pub fn dossier_temporaire() -> PathBuf {
    std::env::temp_dir().join("AETHRYON-mise-a-jour")
}

/// Retire du dossier des téléchargements ce que `garder` n'accepte pas, puis le dossier lui-même s'il est vide.
fn vider(dossier: &Path, garder: &dyn Fn(&str) -> bool) {
    for e in fs::read_dir(dossier).into_iter().flatten().flatten() {
        if !garder(&e.file_name().to_string_lossy()) {
            let _ = fs::remove_file(e.path());
        }
    }
    let _ = fs::remove_dir(dossier);
}

/// Téléchargements devenus inutiles : interrompus, ou d'une version déjà installée ou dépassée.
pub fn nettoyer(dossier: &Path, actuelle: &str) {
    vider(dossier, &|nom| version_du_setup(nom).is_some_and(|v| comparer(v, actuelle) == Some(Ordering::Greater)));
}

/// Le fichier est exactement le setup annoncé : taille, SHA-256 et en-tête « MZ », lus sur le disque.
fn conforme(p: &Path, a: &Annonce) -> bool {
    use sha2::{Digest, Sha256};
    let Ok(mut f) = fs::File::open(p) else { return false };
    if f.metadata().map(|m| m.len()).ok() != Some(a.taille) {
        return false;
    }
    let (mut h, mut bloc, mut debut) = (Sha256::new(), vec![0u8; 256 * 1024], true);
    loop {
        match f.read(&mut bloc) {
            Ok(0) => break,
            Ok(n) if debut && !bloc[..n].starts_with(b"MZ") => return false,
            Ok(n) => h.update(&bloc[..n]),
            Err(_) => return false,
        }
        debut = false;
    }
    h.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>() == a.sha256
}

/// Télécharge le setup annoncé dans `dossier`, le vérifie, et rend son chemin. Rien n'est gardé s'il est refusé.
/// `copie` : le setup gardé à côté d'AETHRYON ; pour une réparation, c'est souvent déjà celui du site, rien à télécharger.
/// `avance(phase, octets reçus)` : `Telechargement`, puis `Verification`. `annule` arrête tout entre deux blocs.
pub fn telecharger(src: &Source, a: &Annonce, copie: Option<&Path>, dossier: &Path, annule: &AtomicBool, avance: &mut dyn FnMut(Phase, u64)) -> Result<PathBuf, String> {
    static NUMERO: AtomicU32 = AtomicU32::new(0);
    let cible = dossier.join(&a.fichier);
    vider(dossier, &|nom| nom == a.fichier);
    if let Some(c) = copie.filter(|c| !cible.exists() && fs::metadata(c).is_ok_and(|m| m.len() == a.taille)) {
        let _ = fs::create_dir_all(dossier).and_then(|()| fs::copy(c, &cible)); // Contrôlée comme un téléchargement.
    }
    if cible.exists() {
        avance(Phase::Verification, a.taille);
        if conforme(&cible, a) {
            return Ok(cible);
        }
        let _ = fs::remove_file(&cible);
    }
    avance(Phase::Telechargement, 0);
    fs::create_dir_all(dossier).map_err(|e| format!("Dossier temporaire inaccessible ({}).", e.kind()))?;
    // Nom propre à chaque essai : un téléchargement abandonné peut tenir le sien encore un moment.
    let numero = NUMERO.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    let provisoire = dossier.join(format!("{}.{}-{numero}.partiel", a.fichier, std::process::id()));
    let _ = fs::remove_file(&provisoire);
    let empreinte = reseau::telecharger_vers(&src.racines, &format!("{}{}", src.base, a.fichier), a.taille, Duration::from_secs(3600), &provisoire, annule, &mut |n| avance(Phase::Telechargement, n))?;
    avance(Phase::Verification, a.taille);
    let refus = |m: &str| {
        let _ = fs::remove_file(&provisoire);
        let _ = fs::remove_file(&cible);
        Err(m.to_string())
    };
    if empreinte != a.sha256 {
        return refus("Empreinte SHA-256 du setup différente de celle annoncée : fichier refusé, rien n'est lancé.");
    }
    if let Err(e) = fs::rename(&provisoire, &cible) {
        return refus(&format!("Écriture du setup impossible ({}).", e.kind()));
    }
    // Relu depuis le disque avant le lancement.
    if !conforme(&cible, a) {
        return refus("Le fichier reçu n'est pas le programme annoncé : rien n'est lancé.");
    }
    Ok(cible)
}

/// Arguments du setup, qui fait tout seul la mise à jour (ou une réparation, à version égale) puis rouvre AETHRYON : il
/// attend la fin de ce processus (`pid`) avant de toucher aux fichiers, et ouvre sa fenêtre à la place exacte de la
/// petite fenêtre (`position`, pixels physiques).
pub fn arguments_setup(pid: u32, position: Option<(i32, i32)>) -> Vec<String> {
    let mut a = vec!["--mettre-a-jour".into(), "--attendre".into(), pid.to_string()];
    if let Some((x, y)) = position {
        a.extend(["--position".into(), format!("{x},{y}")]);
    }
    a
}

/// Lance le setup vérifié. NON TESTÉ SOUS WINDOWS (un antivirus peut le retenir, ou le refuser).
pub fn lancer_setup(exe: &Path, arguments: &[String]) -> Result<Child, String> {
    let dossier = exe.parent().unwrap_or(Path::new("."));
    Command::new(exe).args(arguments).current_dir(dossier).spawn().map_err(|e| match e.kind() {
        std::io::ErrorKind::PermissionDenied => "Windows a refusé de lancer AETHRYON Setup. Un antivirus l'a peut-être bloqué.".into(),
        k => format!("AETHRYON Setup ne démarre pas ({k})."),
    })
}

/// Garde-fou contre les installations en boucle : version dont le setup a été lancé, tant qu'elle n'est pas en marche
/// (`R\etat\mise-a-jour.json`).
#[derive(Serialize, Deserialize)]
struct Essai {
    version: String,
    le: String,
}

/// À appeler AVANT de lancer le setup. En cas d'échec, il ne faut pas le lancer : une installation ratée recommencerait
/// à chaque démarrage.
pub fn noter_essai(fichier: &Path, version: &str) -> Result<(), String> {
    let essai = Essai { version: version.into(), le: horloge::iso(horloge::maintenant()) };
    atomique::ecrire_json(fichier, &essai, true).map_err(|e| format!("Écriture impossible dans le dossier d'AETHRYON ({}) : mise à jour remise à plus tard.", e.kind()))
}

/// L'installation de cette version a déjà été lancée, sans aboutir.
pub fn deja_essayee(fichier: &Path, version: &str) -> bool {
    atomique::lire_json::<Essai>(fichier).ok().is_some_and(|e| e.version == version)
}

/// Au démarrage : la version essayée est en marche (ou dépassée), l'essai est oublié.
pub fn oublier_essai(fichier: &Path, actuelle: &str) {
    if atomique::lire_json::<Essai>(fichier).ok().is_some_and(|e| comparer(&e.version, actuelle) != Some(Ordering::Greater)) {
        let _ = fs::remove_file(fichier);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reseau::serveur_essai::{Reponse, Serveur};
    use std::time::Instant;

    const NOM: &str = "AETHRYON-Setup-3.0.0-beta.2.exe";

    fn faux_setup() -> Vec<u8> {
        let mut d = b"MZ".to_vec();
        d.extend(std::iter::repeat_n(0x90u8, 300_000));
        d
    }

    fn annonce(version: &str, fichier: &str, d: &[u8]) -> Vec<u8> {
        serde_json::to_vec(&serde_json::json!({"version": version, "file": fichier, "sha256": aethryon_archive_extension::sha256_hex(d), "size": d.len(),
            "released": "2026-10-21", "notes": ["Bouton « Mettre à jour »"]})).unwrap()
    }

    /// Serveur qui publie `d` en version 3.0.0-beta.2.
    fn publier(d: &[u8]) -> (Serveur, Source) {
        let s = Serveur::demarrer();
        let src = Source::essai(&s.base, s.autorite.clone());
        s.route("/latest.json", Reponse::Ok(annonce("3.0.0-beta.2", NOM, d), "application/json"));
        s.route(&format!("/{NOM}"), Reponse::Ok(d.to_vec(), "application/vnd.microsoft.portable-executable"));
        (s, src)
    }

    fn chercher(src: &Source, actuelle: &str) -> Result<Recherche, String> {
        rechercher(src, actuelle, RECHERCHE)
    }

    fn prendre(src: &Source, a: &Annonce, dossier: &Path) -> Result<PathBuf, String> {
        telecharger(src, a, None, dossier, &AtomicBool::new(false), &mut |_, _| {})
    }

    #[test]
    fn titre_de_la_fenetre_du_setup() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../../../setup/src-tauri/tauri.conf.json")).unwrap();
        assert_eq!(conf["app"]["windows"][0]["title"], TITRE_DU_SETUP);
    }

    #[test]
    fn versions_avec_betas() {
        assert_eq!(comparer("1.0.0-beta.4", "1.0.0-beta.3"), Some(Ordering::Greater));
        assert_eq!(comparer("1.0.0", "1.0.0-beta.9"), Some(Ordering::Greater));
        assert_eq!(comparer("1.0.0-beta.10", "1.0.0-beta.9"), Some(Ordering::Greater));
        assert_eq!(comparer("1.1.0-beta.1", "1.0.9"), Some(Ordering::Greater));
        assert_eq!(comparer("1.0", "1.0.0"), None);
        assert_eq!(comparer("1.0.0-rc.1", "1.0.0"), None);
    }

    #[test]
    fn schema_exact() {
        let d = faux_setup();
        let a = lire_annonce(&annonce("1.0.0-beta.4", "AETHRYON-Setup-2.0.0-beta.3.exe", &d)).unwrap();
        assert_eq!((a.version.as_str(), a.fichier.as_str(), a.taille), ("1.0.0-beta.4", "AETHRYON-Setup-2.0.0-beta.3.exe", d.len() as u64));
        for f in ["../AETHRYON-Setup-2.0.0.exe", "AETHRYON-Setup-2.0.0.exe.bat", "https://x/AETHRYON-Setup-2.0.0.exe", "autre.exe", "AETHRYON-Setup-2.0.exe"] {
            assert!(lire_annonce(&annonce("1.0.0", f, &d)).is_err(), "{f}");
        }
        assert!(lire_annonce(&annonce("1.0.0-rc", "AETHRYON-Setup-2.0.0.exe", &d)).is_err());
    }

    /// Contrat avec l'interface : noms des phases et des champs.
    #[test]
    fn etat_pour_l_interface() {
        let phases = [Phase::Repos, Phase::Recherche, Phase::AJour, Phase::Disponible, Phase::Telechargement, Phase::Verification, Phase::Installation, Phase::Erreur];
        assert_eq!(serde_json::to_value(phases).unwrap(), serde_json::json!(["repos", "recherche", "a-jour", "disponible", "telechargement", "verification", "installation", "erreur"]));
        let r = |disponible| Recherche { actuelle: "3.0.0-beta.1".into(), disponible, annonce: lire_annonce(&annonce("3.0.0-beta.2", NOM, b"MZ")).unwrap() };
        assert_eq!(
            serde_json::to_value(EtatMaj::trouve(&r(true))).unwrap(),
            serde_json::json!({"phase": "disponible", "actuelle": "3.0.0-beta.1", "version": "3.0.0-beta.2", "notes": ["Bouton « Mettre à jour »"], "fait": 0, "total": 0, "message": null})
        );
        assert_eq!((EtatMaj::trouve(&r(false)).phase, EtatMaj::trouve(&r(false)).version), (Phase::AJour, None));
    }

    #[test]
    fn recherche_telechargement_verifie_et_refus() {
        let d = faux_setup();
        let (s, src) = publier(&d);
        let r = chercher(&src, "3.0.0-beta.1").unwrap();
        assert!(r.disponible);
        assert!(!chercher(&src, "3.0.0-beta.2").unwrap().disponible, "même version : rien à proposer");
        assert!(!chercher(&src, "3.0.0").unwrap().disponible, "version installée plus récente : rien à proposer");
        let t = tempfile::tempdir().unwrap();
        let mut vus = 0;
        let mut phases = vec![];
        let exe = telecharger(&src, &r.annonce, None, &t.path().join("maj"), &AtomicBool::new(false), &mut |p, n| {
            vus = n;
            if phases.last() != Some(&p) {
                phases.push(p)
            }
        })
        .unwrap();
        assert_eq!(phases, [Phase::Telechargement, Phase::Verification]);
        assert_eq!(vus, d.len() as u64);
        assert_eq!(fs::read(&exe).unwrap(), d);
        assert!(exe.ends_with(NOM));
        // Fichier servi modifié : refusé, rien n'est gardé.
        let mut altere = d.clone();
        altere[1000] = 0;
        s.route(&format!("/{NOM}"), Reponse::Ok(altere, "application/octet-stream"));
        let dossier = t.path().join("maj2");
        assert!(prendre(&src, &r.annonce, &dossier).unwrap_err().contains("SHA-256"));
        assert_eq!(fs::read_dir(&dossier).unwrap().count(), 0);
        // Pas un exe Windows (empreinte pourtant cohérente).
        let pas_exe = vec![b'x'; 2000];
        s.route("/latest.json", Reponse::Ok(annonce("3.0.0-beta.2", NOM, &pas_exe), "application/json"));
        s.route(&format!("/{NOM}"), Reponse::Ok(pas_exe, "application/octet-stream"));
        let r = chercher(&src, "3.0.0-beta.1").unwrap();
        assert!(prendre(&src, &r.annonce, &dossier).unwrap_err().contains("programme annoncé"));
        assert_eq!(fs::read_dir(&dossier).unwrap().count(), 0);
        // Redirection : refusée.
        s.route("/latest.json", Reponse::Redirection(format!("{}ailleurs.json", s.base)));
        assert!(chercher(&src, "3.0.0-beta.1").unwrap_err().contains("Redirection"));
    }

    #[test]
    fn telechargement_deja_complet_repris_sans_reseau() {
        let d = faux_setup();
        let (s, src) = publier(&d);
        let r = chercher(&src, "3.0.0-beta.1").unwrap();
        let t = tempfile::tempdir().unwrap();
        fs::write(t.path().join("AETHRYON-Setup-2.0.0-beta.15.exe"), b"MZ ancien").unwrap();
        fs::write(t.path().join(format!("{NOM}.12-0.partiel")), b"MZ coup").unwrap();
        let exe = prendre(&src, &r.annonce, t.path()).unwrap();
        assert_eq!(fs::read_dir(t.path()).unwrap().count(), 1, "restes des téléchargements précédents retirés");
        let mut phases = vec![];
        assert_eq!(telecharger(&src, &r.annonce, None, t.path(), &AtomicBool::new(false), &mut |p, _| phases.push(p)).unwrap(), exe);
        assert_eq!((phases, s.vus(&format!("/{NOM}"))), (vec![Phase::Verification], 1), "vérifié, pas retéléchargé");
        // Même taille, contenu abîmé : retéléchargé.
        let mut altere = d.clone();
        altere[1000] = 0;
        fs::write(&exe, altere).unwrap();
        assert_eq!(fs::read(prendre(&src, &r.annonce, t.path()).unwrap()).unwrap(), d);
        assert_eq!(s.vus(&format!("/{NOM}")), 2);
    }

    #[test]
    fn reparation_avec_le_setup_garde_sans_telechargement() {
        let d = faux_setup();
        let (s, src) = publier(&d);
        let r = chercher(&src, "3.0.0-beta.2").unwrap();
        let t = tempfile::tempdir().unwrap();
        let (garde, dossier) = (t.path().join("AETHRYON-Setup.exe"), t.path().join("maj"));
        fs::write(&garde, &d).unwrap();
        let mut phases = vec![];
        let mut prendre = || telecharger(&src, &r.annonce, Some(&garde), &dossier, &AtomicBool::new(false), &mut |p, _| phases.push(p));
        let exe = prendre().unwrap();
        assert_eq!((fs::read(&exe).unwrap(), s.vus(&format!("/{NOM}"))), (d.clone(), 0));
        // Même taille mais abîmé : celui du site est téléchargé.
        let mut altere = d.clone();
        altere[1000] = 0;
        fs::write(&garde, altere).unwrap();
        fs::remove_file(&exe).unwrap();
        assert_eq!(fs::read(prendre().unwrap()).unwrap(), d);
        assert_eq!((phases[0], s.vus(&format!("/{NOM}"))), (Phase::Verification, 1));
    }

    #[test]
    fn telechargement_abandonne_rien_ne_reste() {
        let d = faux_setup();
        let (s, src) = publier(&d);
        s.route(&format!("/{NOM}"), Reponse::Lente(d.clone(), 20_000, 30));
        let r = chercher(&src, "3.0.0-beta.1").unwrap();
        let t = tempfile::tempdir().unwrap();
        let annule = AtomicBool::new(false);
        let e = telecharger(&src, &r.annonce, None, t.path(), &annule, &mut |_, n| {
            if n > 0 {
                annule.store(true, std::sync::atomic::Ordering::SeqCst)
            }
        });
        assert!(e.unwrap_err().contains("annulé"));
        assert_eq!(fs::read_dir(t.path()).unwrap().count(), 0);
    }

    #[test]
    fn recherche_du_demarrage_bornee() {
        let (s, src) = publier(&faux_setup());
        assert!(rechercher_vite(src.clone(), "3.0.0-beta.1", RECHERCHE_AU_DEMARRAGE).unwrap().disponible);
        // Le site accepte la connexion mais ne répond pas : AETHRYON s'ouvre quand même à l'heure.
        s.route("/latest.json", Reponse::Lente(annonce("3.0.0-beta.2", NOM, b"MZ"), 1, 5_000));
        let debut = Instant::now();
        assert!(rechercher_vite(src, "3.0.0-beta.1", Duration::from_millis(400)).is_err());
        assert!(debut.elapsed() < Duration::from_millis(900), "{:?}", debut.elapsed());
        // Hors ligne (port fermé) : réponse immédiate.
        let debut = Instant::now();
        assert!(rechercher_vite(Source::essai("https://127.0.0.1:9/", vec![]), "3.0.0-beta.1", RECHERCHE_AU_DEMARRAGE).is_err());
        assert!(debut.elapsed() < Duration::from_millis(2600), "{:?}", debut.elapsed());
    }

    #[test]
    fn garde_fou_contre_une_version_en_echec() {
        let t = tempfile::tempdir().unwrap();
        let f = t.path().join("etat").join("mise-a-jour.json");
        assert!(!deja_essayee(&f, "3.0.0-beta.2"));
        noter_essai(&f, "3.0.0-beta.2").unwrap();
        // Rouvert dans l'ancienne version : cette mise à jour a échoué. Une version suivante aura sa chance.
        oublier_essai(&f, "3.0.0-beta.1");
        assert!(deja_essayee(&f, "3.0.0-beta.2") && !deja_essayee(&f, "3.0.0-beta.3"));
        // Rouvert dans la nouvelle (ou une plus récente) : essai oublié.
        for v in ["3.0.0-beta.2", "3.0.0"] {
            noter_essai(&f, "3.0.0-beta.2").unwrap();
            oublier_essai(&f, v);
            assert!(!f.exists(), "{v}");
        }
        // Impossible à noter : le setup ne doit pas être lancé.
        fs::write(t.path().join("fichier"), b"").unwrap();
        assert!(noter_essai(&t.path().join("fichier").join("mise-a-jour.json"), "3.0.0-beta.2").is_err());
    }

    #[test]
    fn arguments_du_setup() {
        assert_eq!(arguments_setup(4242, Some((-1200, 320))), ["--mettre-a-jour", "--attendre", "4242", "--position", "-1200,320"]);
        assert_eq!(arguments_setup(4242, None), ["--mettre-a-jour", "--attendre", "4242"]);
    }

    #[test]
    fn telechargements_inutiles_retires() {
        let t = tempfile::tempdir().unwrap();
        let d = t.path().join("maj");
        fs::create_dir(&d).unwrap();
        for n in ["AETHRYON-Setup-3.0.0-beta.1.exe", "AETHRYON-Setup-2.0.0-beta.15.exe", NOM, "AETHRYON-Setup-3.0.0-beta.2.exe.9-1.partiel"] {
            fs::write(d.join(n), b"MZ").unwrap();
        }
        nettoyer(&d, "3.0.0-beta.1");
        assert_eq!(fs::read_dir(&d).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect::<Vec<_>>(), [NOM], "seul reste un setup plus récent, complet");
        nettoyer(&d, "3.0.0-beta.2");
        assert!(!d.exists());
        nettoyer(&d, "3.0.0-beta.2"); // absent : rien
    }
}
