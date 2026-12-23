//! Intégration avec le système. Le trait [`Plateforme`] isole tout ce qui touche à Windows (registre HKCU,
//! Explorateur, processus, informations de version d'un exe, Known Folders). La logique qui s'en sert (Native
//! Messaging, démarrage automatique, détection de Premiere) est écrite ici, de façon portable, et testée sous
//! Linux avec une plateforme factice qui enregistre chaque opération.
//!
//! - `windows.rs` : implémentation réelle (`cfg(windows)`) — **NON TESTÉE SOUS WINDOWS** à ce stade ;
//! - `autre.rs` : remplaçant portable (Linux, essais) qui répond « non pris en charge ».

use serde::Serialize;
use std::path::{Path, PathBuf};

#[cfg(windows)]
mod windows;
#[cfg(not(windows))]
mod autre;
#[cfg(test)]
pub mod factice;

/// Plateforme du système en cours.
pub fn systeme() -> Box<dyn Plateforme> {
    #[cfg(windows)]
    {
        Box::new(windows::Windows)
    }
    #[cfg(not(windows))]
    {
        Box::new(autre::Autre)
    }
}

// ---- Faits fixes (audit §4) ----------------------------------------------------------------------------------------

/// Nom de l'exécutable de Premiere Pro.
pub const PREMIERE_EXE: &str = "Adobe Premiere Pro.exe";
/// Clés Native Messaging par utilisateur (HKCU) : Chrome, Edge, Brave.
pub const NAVIGATEURS_NM: [(&str, &str); 3] = [
    ("Chrome", "Software\\Google\\Chrome\\NativeMessagingHosts"),
    ("Edge", "Software\\Microsoft\\Edge\\NativeMessagingHosts"),
    ("Brave", "Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts"),
];
/// Démarrage automatique (HKCU) et nom de la valeur.
pub const CLE_RUN: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
pub const VALEUR_RUN: &str = "AETHRYON Desktop";

// ---- Types -----------------------------------------------------------------------------------------------------------

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstallPremiere {
    pub exe: String,
    pub dossier: String,
    /// Version de fichier lue dans l'exe (`26.5.2.13`), ou `None` si illisible.
    pub version: Option<String>,
    /// `Some(true)` si la version lue est ≥ 25.6.0 ; `None` si la version n'a pas pu être lue (jamais supposée).
    pub compatible: Option<bool>,
    /// Glisser-déposer (27.0 et plus) : seulement si la version le permet.
    pub glisser: Option<bool>,
    pub beta: bool,
    /// `dossier`, `registre` ou `manuel`.
    pub source: String,
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct DetectionPremiere {
    pub installations: Vec<InstallPremiere>,
    /// Installation retenue : la plus récente compatible (version stable de préférence), sinon la plus récente.
    pub principale: Option<InstallPremiere>,
    /// Ce qui a été cherché (pour l'écran « introuvable »).
    pub cherche: Vec<String>,
    pub en_cours: Option<bool>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct SortieProcessus {
    pub code: Option<i32>,
    pub sortie: String,
    pub duree_ms: u64,
}

pub trait Plateforme: Send + Sync {
    /// `windows` ou `autre`.
    fn nom(&self) -> &'static str;
    /// Candidats à `Adobe Premiere Pro.exe` : dossiers d'Adobe et indices du registre (chemin, source).
    fn candidats_premiere(&self) -> (Vec<(PathBuf, String)>, Vec<String>);
    /// Version de fichier d'un exécutable (`GetFileVersionInfoW`).
    fn version_fichier(&self, exe: &Path) -> Option<String>;
    fn existe(&self, chemin: &Path) -> bool {
        chemin.exists()
    }
    /// Un processus portant ce nom d'exe tourne-t-il ? `None` si on ne sait pas le dire.
    fn processus_present(&self, nom_exe: &str) -> Option<bool>;
    /// Ouvre un fichier avec l'application associée (média → lecteur par défaut).
    fn ouvrir(&self, chemin: &Path) -> Result<(), String>;
    /// Explorateur positionné sur le fichier.
    fn afficher_dans_explorateur(&self, chemin: &Path) -> Result<(), String>;
    /// Lance un programme détaché (Premiere Pro, AETHRYON Setup).
    fn lancer(&self, exe: &Path, args: &[String]) -> Result<(), String>;
    // Registre HKCU (chaînes seulement).
    fn reg_lire(&self, cle: &str, valeur: Option<&str>) -> Option<String>;
    fn reg_ecrire(&self, cle: &str, valeur: Option<&str>, donnee: &str) -> Result<(), String>;
    fn reg_supprimer_valeur(&self, cle: &str, valeur: &str) -> Result<(), String>;
    fn espace_libre(&self, chemin: &Path) -> Option<u64>;
    /// Dossier Téléchargements de l'utilisateur (Known Folder, même s'il a été déplacé).
    fn dossier_telechargements(&self) -> Option<PathBuf>;
    /// Dossiers Vidéos et Bureau de l'utilisateur (Known Folder) : proposés pour ranger les fichiers.
    fn dossier_videos(&self) -> Option<PathBuf>;
    fn dossier_bureau(&self) -> Option<PathBuf>;
    /// Texte du presse-papiers (vide s'il contient autre chose). Lu seulement quand l'utilisateur clique sur « Coller ».
    fn presse_papiers(&self) -> Result<String, String>;
    /// Dossiers de secours, dans l'ordre, quand le dossier des médias choisi est inutilisable (`crate::dossier`) :
    /// Téléchargements (celui de Windows, puis celui du profil s'il a été déplacé), puis le profil lui-même.
    fn dossiers_secours(&self) -> Vec<PathBuf> {
        let profil = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from);
        let mut l: Vec<PathBuf> = Vec::new();
        for d in [self.dossier_telechargements(), profil.as_ref().map(|p| p.join("Downloads")), profil].into_iter().flatten() {
            let d = d.join("AETHRYON");
            if d.is_absolute() && !l.contains(&d) {
                l.push(d);
            }
        }
        l
    }
}

// ---- Versions --------------------------------------------------------------------------------------------------------

/// `26.5.2.13` → `[26, 5, 2]` (les composants manquants valent 0).
pub fn lire_version(v: &str) -> Option<[u32; 3]> {
    let mut p = v.trim().split(['.', ',', ' ']).filter(|s| !s.is_empty()).map(|s| s.parse::<u32>().ok());
    let a = p.next()??;
    let b = p.next().unwrap_or(Some(0))?;
    let c = p.next().unwrap_or(Some(0))?;
    Some([a, b, c])
}

pub fn au_moins(v: &str, min: [u32; 3]) -> Option<bool> {
    lire_version(v).map(|x| x >= min)
}

/// Vrai si un nom de dossier ressemble à une installation de Premiere (« Adobe Premiere Pro 2026 », « (Beta) »).
pub fn est_dossier_premiere(nom: &str) -> bool {
    let n = nom.to_lowercase();
    n.starts_with("adobe premiere pro") && !n.contains("elements")
}

/// Assemble la détection à partir des candidats. Ne suppose aucune version : seule la version lue dans l'exe compte.
pub fn detecter_premiere(p: &dyn Plateforme, exe_manuel: Option<&Path>) -> DetectionPremiere {
    let (mut candidats, cherche) = p.candidats_premiere();
    if let Some(m) = exe_manuel {
        candidats.insert(0, (m.to_path_buf(), "manuel".into()));
    }
    let mut d = DetectionPremiere { cherche, ..Default::default() };
    for (exe, source) in candidats {
        if !p.existe(&exe) {
            continue;
        }
        let exe_txt = exe.to_string_lossy().into_owned();
        if d.installations.iter().any(|i| crate::noms::normaliser_pour_id(&i.exe) == crate::noms::normaliser_pour_id(&exe_txt)) {
            continue;
        }
        let version = p.version_fichier(&exe);
        let dossier = exe_txt.rsplit_once(['\\', '/']).map(|(d, _)| d.to_string()).unwrap_or_default();
        let beta = dossier.to_lowercase().contains("(beta)");
        d.installations.push(InstallPremiere {
            compatible: version.as_deref().and_then(|v| au_moins(v, crate::PREMIERE_MIN)),
            glisser: version.as_deref().and_then(|v| au_moins(v, crate::PREMIERE_GLISSER)),
            exe: exe_txt,
            dossier,
            version,
            beta,
            source,
        });
    }
    let cle = |i: &InstallPremiere| (i.compatible == Some(true), !i.beta, i.version.as_deref().and_then(lire_version).unwrap_or([0, 0, 0]));
    d.principale = d.installations.iter().max_by_key(|i| cle(i)).cloned();
    d.en_cours = p.processus_present(PREMIERE_EXE);
    d
}

// ---- Programmes lancés ---------------------------------------------------------------------------------------------

/// Sortie d'un programme décodée : UTF-16 petit-boutiste si elle en a l'air, sinon UTF-8 (avec remplacement).
pub fn decoder_sortie(octets: &[u8]) -> String {
    let zeros = octets.iter().skip(1).step_by(2).filter(|&&b| b == 0).count();
    if octets.len() >= 4 && zeros * 2 >= octets.len() / 2 {
        let mut u: Vec<u16> = octets.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        if u.first() == Some(&0xFEFF) {
            u.remove(0);
        }
        String::from_utf16_lossy(&u)
    } else {
        String::from_utf8_lossy(crate::atomique::sans_bom(octets)).into_owned()
    }
}

// ---- Native Messaging ----------------------------------------------------------------------------------------------

/// Manifeste de l'hôte (contrat §6) : `path` absolu vers `aethryon-desktop.exe` ; Chrome passe l'origine en argument,
/// que l'exe reconnaît comme le mode `--nm` (un manifeste ne peut pas porter d'argument).
pub fn manifeste_nm(exe: &Path) -> serde_json::Value {
    serde_json::json!({
        "name": crate::NOM_HOTE_NM,
        "description": "AETHRYON Desktop",
        "path": exe.to_string_lossy(),
        "type": "stdio",
        "allowed_origins": crate::EXTENSIONS_AUTORISEES.iter().map(|id| format!("chrome-extension://{id}/")).collect::<Vec<_>>(),
    })
}

pub fn cle_nm(base: &str) -> String {
    format!("{base}\\{}", crate::NOM_HOTE_NM)
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EtatNavigateur {
    pub navigateur: String,
    pub enregistre: bool,
    pub message: Option<String>,
}

/// Écrit le manifeste puis les trois clés HKCU (valeur par défaut = chemin du manifeste).
pub fn enregistrer_nm(p: &dyn Plateforme, exe: &Path, manifeste: &Path) -> Vec<EtatNavigateur> {
    if let Err(e) = crate::atomique::ecrire_json(manifeste, &manifeste_nm(exe), true) {
        return NAVIGATEURS_NM
            .iter()
            .map(|(n, _)| EtatNavigateur { navigateur: n.to_string(), enregistre: false, message: Some(format!("Manifeste non écrit ({}).", e.kind())) })
            .collect();
    }
    let m = manifeste.to_string_lossy().into_owned();
    NAVIGATEURS_NM
        .iter()
        .map(|(n, base)| match p.reg_ecrire(&cle_nm(base), None, &m) {
            Ok(()) => EtatNavigateur { navigateur: n.to_string(), enregistre: true, message: None },
            Err(e) => EtatNavigateur { navigateur: n.to_string(), enregistre: false, message: Some(e) },
        })
        .collect()
}

pub fn etat_nm(p: &dyn Plateforme, manifeste: &Path) -> Vec<EtatNavigateur> {
    let m = manifeste.to_string_lossy().into_owned();
    NAVIGATEURS_NM
        .iter()
        .map(|(n, base)| {
            let v = p.reg_lire(&cle_nm(base), None);
            let ok = v.as_deref().map(|v| v.eq_ignore_ascii_case(&m)).unwrap_or(false) && p.existe(manifeste);
            EtatNavigateur {
                navigateur: n.to_string(),
                enregistre: ok,
                message: match v {
                    None => Some("Clé absente.".into()),
                    Some(_) if !ok => Some("Clé présente mais manifeste différent ou absent.".into()),
                    _ => None,
                },
            }
        })
        .collect()
}

// ---- Démarrage automatique -------------------------------------------------------------------------------------------

/// Donnée de la valeur `Run` : exe entre guillemets, puis `--arriere-plan`.
pub fn commande_run(exe: &Path) -> String {
    format!("\"{}\" --arriere-plan", exe.to_string_lossy())
}

pub fn demarrage_auto(p: &dyn Plateforme, exe: &Path, actif: bool) -> Result<(), String> {
    if actif {
        p.reg_ecrire(CLE_RUN, Some(VALEUR_RUN), &commande_run(exe))
    } else {
        p.reg_supprimer_valeur(CLE_RUN, VALEUR_RUN)
    }
}

pub fn demarrage_auto_actif(p: &dyn Plateforme, exe: &Path) -> bool {
    p.reg_lire(CLE_RUN, Some(VALEUR_RUN)).map(|v| v.eq_ignore_ascii_case(&commande_run(exe))).unwrap_or(false)
}

/// Argument exact pour l'Explorateur : `/select,"<chemin>"`.
pub fn argument_explorateur(chemin: &Path) -> String {
    format!("/select,\"{}\"", chemin.to_string_lossy())
}

#[cfg(test)]
mod tests {
    use super::factice::Factice;
    use super::*;

    #[test]
    fn versions() {
        assert_eq!(lire_version("26.5.2.13"), Some([26, 5, 2]));
        assert_eq!(lire_version("25.6"), Some([25, 6, 0]));
        assert_eq!(lire_version("vingt"), None);
        assert_eq!(au_moins("25.6.0.0", crate::PREMIERE_MIN), Some(true));
        assert_eq!(au_moins("25.5.9", crate::PREMIERE_MIN), Some(false));
        assert_eq!(au_moins("26.5.2", crate::PREMIERE_GLISSER), Some(false));
        assert!(est_dossier_premiere("Adobe Premiere Pro 2026") && est_dossier_premiere("Adobe Premiere Pro (Beta)"));
        assert!(!est_dossier_premiere("Adobe Premiere Elements 2025") && !est_dossier_premiere("Adobe After Effects 2026"));
    }

    #[test]
    fn detection_sans_compatibilite_fictive() {
        let f = Factice::default();
        f.ajouter_premiere("C:\\Program Files\\Adobe\\Adobe Premiere Pro 2025\\Adobe Premiere Pro.exe", Some("25.2.1.4"));
        f.ajouter_premiere("C:\\Program Files\\Adobe\\Adobe Premiere Pro 2026\\Adobe Premiere Pro.exe", Some("26.5.2.13"));
        f.ajouter_premiere("C:\\Program Files\\Adobe\\Adobe Premiere Pro (Beta)\\Adobe Premiere Pro.exe", Some("27.1.0.5"));
        f.ajouter_premiere("C:\\Program Files\\Adobe\\Adobe Premiere Pro 2027\\Adobe Premiere Pro.exe", None);
        let d = detecter_premiere(&f, None);
        assert_eq!(d.installations.len(), 4);
        let p = d.principale.unwrap();
        assert_eq!(p.version.as_deref(), Some("26.5.2.13"), "stable et compatible avant la bêta");
        assert_eq!((p.compatible, p.glisser), (Some(true), Some(false)));
        let inconnue = d.installations.iter().find(|i| i.version.is_none()).unwrap();
        assert_eq!(inconnue.compatible, None, "version illisible : compatibilité inconnue, jamais supposée");
        assert_eq!(d.installations.iter().find(|i| i.version.as_deref() == Some("25.2.1.4")).unwrap().compatible, Some(false));
        let vide = detecter_premiere(&Factice::default(), None);
        assert!(vide.principale.is_none() && !vide.cherche.is_empty());
    }

    #[test]
    fn sortie_utf16() {
        let s = "AETHRYON 1.0 installé";
        let mut o = vec![0xFF, 0xFE];
        for u in s.encode_utf16() {
            o.extend_from_slice(&u.to_le_bytes());
        }
        assert_eq!(decoder_sortie(&o), s);
        assert_eq!(decoder_sortie(s.as_bytes()), s);
    }

    #[test]
    fn native_messaging_hkcu() {
        let d = tempfile::tempdir().unwrap();
        let f = Factice::default();
        let manifeste = d.path().join("nm").join("fr.aethryon.desktop.json");
        let exe = Path::new("C:\\Users\\Élodie\\AppData\\Local\\Programs\\AETHRYON\\aethryon-desktop.exe");
        let r = enregistrer_nm(&f, exe, &manifeste);
        assert!(r.iter().all(|e| e.enregistre));
        let m: serde_json::Value = serde_json::from_slice(&std::fs::read(&manifeste).unwrap()).unwrap();
        assert_eq!(m["name"], "fr.aethryon.desktop");
        assert_eq!(m["type"], "stdio");
        assert_eq!(m["path"], exe.to_string_lossy().as_ref());
        assert_eq!(m["allowed_origins"], serde_json::json!(["chrome-extension://necpohicddjeaeaaomaakehcbccapabg/", "chrome-extension://dnllfjakdgmgfiompaheickmbjjlgjdc/"]));
        assert_eq!(f.reg_lire("Software\\Google\\Chrome\\NativeMessagingHosts\\fr.aethryon.desktop", None).unwrap(), manifeste.to_string_lossy());
        assert!(f.reg_lire("Software\\Microsoft\\Edge\\NativeMessagingHosts\\fr.aethryon.desktop", None).is_some());
        assert!(f.reg_lire("Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts\\fr.aethryon.desktop", None).is_some());
        assert!(etat_nm(&f, &manifeste).iter().all(|e| e.enregistre));
        std::fs::remove_file(&manifeste).unwrap();
        assert!(etat_nm(&f, &manifeste).iter().all(|e| !e.enregistre), "manifeste absent : la clé ne suffit pas");
    }

    #[test]
    fn demarrage_et_explorateur() {
        let f = Factice::default();
        let exe = Path::new("C:\\Program Files\\AETHRYON\\aethryon-desktop.exe");
        demarrage_auto(&f, exe, true).unwrap();
        assert_eq!(f.reg_lire(CLE_RUN, Some(VALEUR_RUN)).unwrap(), "\"C:\\Program Files\\AETHRYON\\aethryon-desktop.exe\" --arriere-plan");
        assert!(demarrage_auto_actif(&f, exe));
        demarrage_auto(&f, exe, false).unwrap();
        assert!(!demarrage_auto_actif(&f, exe));
        assert_eq!(argument_explorateur(Path::new("C:\\M\\Été 🎬.mp4")), "/select,\"C:\\M\\Été 🎬.mp4\"");
    }
}
