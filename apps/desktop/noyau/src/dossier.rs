//! Dossier de réception (1.5.0-beta.5) : où écrire un fichier que le Desktop reçoit.
//!
//! Le dossier des médias choisi peut devenir inutilisable : disque externe débranché, lecteur réseau absent, ou
//! « Accès contrôlé aux dossiers » de Microsoft Defender, qui répond « fichier introuvable » (et pas « accès refusé »)
//! aux applications qu'il bloque. Un fichier déjà converti n'est alors plus perdu : il va dans le premier dossier de
//! secours où l'écriture est PROUVÉE (fichier témoin), et l'utilisateur est prévenu. Le réglage n'est jamais changé :
//! dès que le dossier choisi répond de nouveau, il est repris.

use crate::flux;
use crate::noms;
use crate::plateforme::Plateforme;
use serde::Serialize;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Clone, Debug, PartialEq)]
pub struct Reception {
    pub dossier: PathBuf,
    /// Présent quand le dossier choisi est inutilisable : pourquoi, et où va le fichier.
    pub avis: Option<String>,
}

/// Crée le dossier au besoin, puis y écrit vraiment un fichier témoin (retiré aussitôt).
pub fn eprouver(dossier: &Path) -> io::Result<()> {
    static N: AtomicU64 = AtomicU64::new(0);
    std::fs::create_dir_all(dossier)?;
    let temoin = dossier.join(format!(".aethryon-temoin-{}-{}.tmp", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
    let r = std::fs::write(&temoin, b"AETHRYON");
    let _ = std::fs::remove_file(&temoin);
    r
}

/// Disque (`D:`) ou partage réseau du chemin, s'il ne répond pas. Toujours `None` hors de Windows.
fn volume_absent(dossier: &Path) -> Option<String> {
    let Some(Component::Prefix(p)) = dossier.components().next() else { return None };
    let volume = p.as_os_str().to_string_lossy().into_owned();
    (!Path::new(&format!("{volume}\\")).exists()).then_some(volume)
}

/// La cause, en clair, suivie de ce qu'il faut faire.
pub fn expliquer(dossier: &Path, e: &io::Error) -> String {
    if let Some(v) = volume_absent(dossier) {
        return format!("Le disque « {v} » de ton dossier des médias ne répond pas. Branche-le, ou choisis un autre dossier.");
    }
    match e.kind() {
        // Le disque répond et les dossiers manquants viennent d'être demandés : « introuvable » est un blocage.
        io::ErrorKind::NotFound | io::ErrorKind::PermissionDenied => format!(
            "Windows bloque l'écriture dans « {} ». Choisis un autre dossier.",
            dossier.display()
        ),
        _ => format!("Impossible d'écrire dans « {} » ({}). Choisis un autre dossier.", dossier.display(), flux::raison_io(e)),
    }
}

/// Le dossier choisi s'il est utilisable, sinon le premier secours qui l'est. Erreur : aucun ne l'est.
pub fn choisir(prefere: &Path, secours: &[PathBuf]) -> Result<Reception, String> {
    let e = match eprouver(prefere) {
        Ok(()) => return Ok(Reception { dossier: prefere.to_path_buf(), avis: None }),
        Err(e) => e,
    };
    let cause = expliquer(prefere, &e);
    match secours.iter().filter(|s| s.as_path() != prefere).find(|s| eprouver(s).is_ok()) {
        Some(s) => Ok(Reception { avis: Some(format!("Enregistré dans « {} ». {cause}", s.display())), dossier: s.clone() }),
        None => Err(cause),
    }
}

/// Dossier proposé dans la fenêtre « Où ranger tes fichiers ? » (3.0).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Propose {
    pub id: &'static str,
    pub nom: &'static str,
    pub chemin: String,
    /// Faux : Windows y bloque l'écriture (écriture réellement essayée).
    pub inscriptible: bool,
    pub actuel: bool,
}

/// Écriture essayée dans le dossier s'il existe, sinon dans celui qui le contiendra : rien n'est créé pour une question.
fn essayer_sans_creer(dossier: &Path) -> bool {
    [Some(dossier), dossier.parent()].into_iter().flatten().find(|d| d.is_dir()).is_some_and(|d| eprouver(d).is_ok())
}

/// Téléchargements, Vidéos et Bureau de CET utilisateur (emplacements donnés par Windows, même déplacés).
pub fn proposer(p: &dyn Plateforme, actuel: &str) -> Vec<Propose> {
    [("telechargements", "Téléchargements", p.dossier_telechargements()), ("videos", "Vidéos", p.dossier_videos()), ("bureau", "Bureau", p.dossier_bureau())]
        .into_iter()
        .filter_map(|(id, nom, base)| {
            let d = base.filter(|b| b.is_absolute())?.join("AETHRYON");
            let chemin = d.to_string_lossy().into_owned();
            Some(Propose { id, nom, inscriptible: essayer_sans_creer(&d), actuel: noms::normaliser_pour_id(&chemin) == noms::normaliser_pour_id(actuel), chemin })
        })
        .collect()
}

/// Chemin où toute création échoue par « introuvable » alors que le parent existe : ce que rend Windows pour un disque
/// absent, ou pour une application bloquée par l'accès contrôlé aux dossiers.
#[cfg(test)]
pub(crate) fn introuvable_essai() -> PathBuf {
    PathBuf::from(if cfg!(windows) { "Q:\\Absent\\AETHRYON" } else { "/proc/aethryon-essai/AETHRYON" })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dossier_choisi_garde_quand_il_marche() {
        let d = tempfile::tempdir().unwrap();
        let (a, b) = (d.path().join("a").join("AETHRYON"), d.path().join("b"));
        assert_eq!(choisir(&a, &[b.clone()]).unwrap(), Reception { dossier: a.clone(), avis: None });
        assert!(!b.exists(), "le secours n'est pas créé pour rien");
        assert_eq!(std::fs::read_dir(&a).unwrap().count(), 0, "le témoin est retiré");
    }

    #[test]
    fn dossiers_proposes_sans_rien_creer() {
        let d = tempfile::tempdir().unwrap();
        let f = crate::plateforme::factice::Factice::default();
        let (dl, videos) = (d.path().join("Downloads"), d.path().join("Videos"));
        std::fs::create_dir_all(&dl).unwrap();
        std::fs::create_dir_all(videos.join("AETHRYON")).unwrap();
        *f.connus.lock().unwrap() = [Some(dl.clone()), Some(videos.clone()), Some(introuvable_essai())];
        let v = proposer(&f, &videos.join("AETHRYON").to_string_lossy());
        assert_eq!(v.iter().map(|x| (x.id, x.inscriptible, x.actuel)).collect::<Vec<_>>(), [("telechargements", true, false), ("videos", true, true), ("bureau", false, false)]);
        assert!(!dl.join("AETHRYON").exists(), "aucun dossier créé pour une question");
        assert_eq!(std::fs::read_dir(&dl).unwrap().count() + std::fs::read_dir(videos.join("AETHRYON")).unwrap().count(), 0, "témoins retirés");
        *f.connus.lock().unwrap() = [None, None, None];
        assert!(proposer(&f, "x").is_empty());
    }

    #[test]
    fn introuvable_passe_au_secours() {
        let d = tempfile::tempdir().unwrap();
        let mort = introuvable_essai();
        assert_eq!(eprouver(&mort).unwrap_err().kind(), io::ErrorKind::NotFound, "l'erreur vue chez l'utilisateur");
        // Premier secours inutilisable lui aussi (un fichier porte son nom) : on passe au suivant.
        let fichier = d.path().join("fichier");
        std::fs::write(&fichier, b"x").unwrap();
        let bon = d.path().join("Téléchargements").join("AETHRYON");
        let r = choisir(&mort, &[mort.clone(), fichier.clone(), bon.clone()]).unwrap();
        assert_eq!(r.dossier, bon);
        let avis = r.avis.unwrap();
        assert!(avis.starts_with("Enregistré dans « ") && avis.contains("hoisis un autre dossier"), "{avis}");
        assert_eq!(avis.contains("Le disque « Q: »"), cfg!(windows), "{avis}");
        assert_eq!(std::fs::read(&fichier).unwrap(), b"x");
        let e = choisir(&mort, &[fichier]).unwrap_err();
        assert!(!e.contains("introuvable") && e.contains("hoisis un autre dossier"), "{e}");
    }
}
