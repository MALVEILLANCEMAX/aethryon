//! Bascule des DEUX parties de SmartCut (panneau sous `%APPDATA%`, moteur sous `%LOCALAPPDATA%`) : deux renommages
//! atomiques chacun sur son volume, réunis par un journal (`R\SmartCut\bascule-desktop.json`) écrit AVANT le premier
//! renommage, pour que l'ensemble se défasse ou se termine même après un arrêt brutal du PC.
//!
//! 1. journal « bascule » (chemins exacts : cible, préparation, sauvegarde, abandon) ;
//! 2. panneau en place → `%APPDATA%\Adobe\CEP\SmartCut-precedent-<pid>`, moteur → `R\SmartCut\moteur-precedent-<pid>` ;
//! 3. préparations → cibles ;
//! 4. validation sur place (manifeste, version, chaque fichier à sa taille), relevé écrit à côté (`.nouveau`) ;
//! 5. journal « validee » : le point de non-retour ; puis le relevé remplace l'ancien, les sauvegardes sont retirées,
//!    le journal aussi.
//!
//! Tout échec avant 5 défait la bascule (sauvegardes remises, préparations et parties posées retirées). Un journal
//! trouvé au passage suivant (`reprendre`) : « bascule » → défaite, « validee » → terminée. Les dossiers de préparation
//! sont HORS du dossier `extensions` lu par CEP : Premiere ne voit jamais une version à moitié posée.

use super::etat::valider_en_place;
use super::paquet::Plan;
use crate::atomique::{self, Lecture};
use crate::chemins::Emplacements;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Points de la bascule où une panne est injectée (essais ; production : aucune).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Point {
    JournalEcrit,
    PanneauMisDeCote,
    MoteurMisDeCote,
    PanneauPose,
    MoteurPose,
    Valide,
    ReleveEcrit,
}

impl Point {
    pub const TOUS: [Point; 7] = [Point::JournalEcrit, Point::PanneauMisDeCote, Point::MoteurMisDeCote, Point::PanneauPose, Point::MoteurPose, Point::Valide, Point::ReleveEcrit];
    pub fn nom(self) -> &'static str {
        match self {
            Point::JournalEcrit => "journal-ecrit",
            Point::PanneauMisDeCote => "panneau-mis-de-cote",
            Point::MoteurMisDeCote => "moteur-mis-de-cote",
            Point::PanneauPose => "panneau-pose",
            Point::MoteurPose => "moteur-pose",
            Point::Valide => "valide",
            Point::ReleveEcrit => "releve-ecrit",
        }
    }
    pub fn depuis_nom(n: &str) -> Option<Point> {
        Point::TOUS.into_iter().find(|p| p.nom() == n)
    }
}

/// Panne simulée : `Erreur` → la bascule échoue et se défait aussitôt ; `Arret` → le processus « s'arrête » là, sans
/// rien défaire (coupure de courant) : `reprendre` remet de l'ordre au passage suivant.
#[derive(Clone, Debug, PartialEq)]
pub enum Panne {
    Erreur(String),
    Arret,
}

/// Fin d'une bascule.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Issue {
    Faite,
    /// Essais seulement : arrêt simulé, journal laissé tel quel.
    Arretee,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Cible {
    /// `panneau` ou `moteur`.
    pub nom: String,
    pub cible: PathBuf,
    pub preparation: PathBuf,
    /// Version en place mise de côté (`None` : il n'y en avait pas).
    pub sauvegarde: Option<PathBuf>,
    /// Où une partie refusée est écartée avant d'être retirée.
    pub abandon: PathBuf,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Journal {
    pub schema: u32,
    /// `bascule` (à défaire si elle est interrompue) ou `validee` (à terminer).
    pub etat: String,
    pub version: String,
    pub pid: u32,
    pub le: String,
    pub cibles: Vec<Cible>,
}

pub fn chemin_journal(emp: &Emplacements) -> PathBuf {
    emp.smartcut().join("bascule-desktop.json")
}
pub fn chemin_releve(emp: &Emplacements) -> PathBuf {
    emp.smartcut().join("installation-desktop.json")
}
pub fn chemin_releve_nouveau(emp: &Emplacements) -> PathBuf {
    emp.smartcut().join("installation-desktop.json.nouveau")
}

/// Préfixes des dossiers de travail d'AETHRYON Desktop, à côté du panneau (`%APPDATA%\Adobe\CEP`) et du moteur.
pub const PREFIXES_CEP: [&str; 4] = ["SmartCut-preparation-", "SmartCut-precedent-", "SmartCut-abandon-", "SmartCut-retrait-"];
pub const PREFIXES_TRAVAIL: [&str; 5] = ["moteur-preparation-", "moteur-precedent-", "moteur-abandon-", "moteur-retrait-", "telechargement-"];

pub fn preparation_panneau(emp: &Emplacements, pid: u32) -> PathBuf {
    emp.cep().join(format!("SmartCut-preparation-{pid}"))
}
pub fn preparation_moteur(emp: &Emplacements, pid: u32) -> PathBuf {
    emp.smartcut().join(format!("moteur-preparation-{pid}"))
}

/// Renommage avec quelques essais espacés : sous Windows, un antivirus ou l'indexation tiennent parfois un fichier.
pub fn renommer(de: &Path, vers: &Path) -> io::Result<()> {
    let mut derniere = None;
    for i in 0..10u64 {
        match fs::rename(de, vers) {
            Ok(()) => return Ok(()),
            Err(e) => {
                derniere = Some(e);
                std::thread::sleep(Duration::from_millis(40 * (i + 1)));
            }
        }
    }
    Err(derniere.unwrap_or_else(|| io::Error::other("renommage impossible")))
}

/// Retire un dossier (ou un lien, sans jamais suivre sa cible : `remove_dir_all` ne suit pas les liens, CVE-2022-21658).
pub fn retirer(p: &Path) -> io::Result<()> {
    match fs::symlink_metadata(p) {
        Ok(m) if m.file_type().is_symlink() => fs::remove_file(p).or_else(|_| fs::remove_dir(p)),
        Ok(m) if m.is_dir() => fs::remove_dir_all(p),
        Ok(_) => fs::remove_file(p),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e),
    }
}

fn existe(p: &Path) -> bool {
    fs::symlink_metadata(p).is_ok()
}

pub fn lire_journal(emp: &Emplacements) -> Lecture<Journal> {
    atomique::lire_json(&chemin_journal(emp))
}

fn ecrire_journal(emp: &Emplacements, j: &Journal) -> Result<(), String> {
    atomique::ecrire_json(&chemin_journal(emp), j, true).map_err(|e| format!("Journal de bascule non écrit ({}).", e.kind()))
}

/// Défait une bascule (ordre inverse) : chaque sauvegarde reprend sa place, ce qui avait été posé est écarté puis
/// retiré. Le journal n'est retiré que si tout a pu être remis.
pub fn defaire(emp: &Emplacements, j: &Journal) -> Result<(), String> {
    let mut erreurs = Vec::new();
    for c in j.cibles.iter().rev() {
        match &c.sauvegarde {
            Some(s) if existe(s) => {
                if existe(&c.cible) {
                    let _ = retirer(&c.abandon);
                    if let Err(e) = renommer(&c.cible, &c.abandon) {
                        erreurs.push(format!("{} en place verrouillé ({})", c.nom, e.kind()));
                        continue;
                    }
                }
                if let Err(e) = renommer(s, &c.cible) {
                    erreurs.push(format!("{} précédent non remis ({})", c.nom, e.kind()));
                }
            }
            // Sauvegarde annoncée mais absente : la partie en place n'a jamais été déplacée (ou est déjà remise).
            Some(_) => {}
            // Rien avant : la partie en place, si la préparation a disparu, est celle que la bascule a posée.
            None => {
                if existe(&c.cible) && !existe(&c.preparation) {
                    let _ = retirer(&c.abandon);
                    if let Err(e) = renommer(&c.cible, &c.abandon) {
                        erreurs.push(format!("{} posé non retiré ({})", c.nom, e.kind()));
                    }
                }
            }
        }
        let _ = retirer(&c.preparation);
        let _ = retirer(&c.abandon);
    }
    let _ = retirer(&chemin_releve_nouveau(emp));
    if erreurs.is_empty() {
        retirer(&chemin_journal(emp)).map_err(|e| format!("Journal de bascule non retiré ({}).", e.kind()))
    } else {
        Err(format!("Retour arrière incomplet : {}. Il sera repris au prochain passage (ferme Premiere Pro).", erreurs.join(" ; ")))
    }
}

/// Termine une bascule validée : le nouveau relevé remplace l'ancien, sauvegardes et journal sont retirés.
pub fn terminer(emp: &Emplacements, j: &Journal) -> Result<(), String> {
    let nouveau = chemin_releve_nouveau(emp);
    if existe(&nouveau) {
        renommer(&nouveau, &chemin_releve(emp)).map_err(|e| format!("Relevé de l'installation non remplacé ({}).", e.kind()))?;
    }
    let mut restes = Vec::new();
    for c in &j.cibles {
        for p in c.sauvegarde.iter().chain([&c.preparation, &c.abandon]) {
            if retirer(p).is_err() {
                restes.push(p.display().to_string());
            }
        }
    }
    if !restes.is_empty() {
        crate::journal::avert("smartcut", &format!("Version précédente non retirée (fichiers tenus ?) : {}", restes.join(", ")));
    }
    retirer(&chemin_journal(emp)).map_err(|e| format!("Journal de bascule non retiré ({}).", e.kind()))
}

/// Bascule le panneau et le moteur préparés (et relus) à leur place, valide, écrit `releve`. `panne` : essais.
pub fn basculer(emp: &Emplacements, plan: &Plan, prep_panneau: &Path, prep_moteur: &Path, releve: &[u8], panne: &mut dyn FnMut(Point) -> Result<(), Panne>) -> Result<Issue, String> {
    let pid = std::process::id();
    let (p, m) = (emp.smartcut_panneau(), emp.smartcut_moteur());
    for (c, quoi) in [(&p, "Le dossier du panneau SmartCut"), (&m, "Le dossier du moteur SmartCut")] {
        if fs::symlink_metadata(c).is_ok_and(|x| x.file_type().is_symlink() || !x.is_dir()) {
            return Err(format!("{quoi} n'est pas un dossier ordinaire (lien ou fichier) : rien n'est remplacé. {}", c.display()));
        }
    }
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(|e| format!("Dossier des extensions CEP inaccessible ({}).", e.kind()))?;
    }
    let cibles = vec![
        Cible { nom: "panneau".into(), cible: p.clone(), preparation: prep_panneau.to_path_buf(), sauvegarde: existe(&p).then(|| emp.cep().join(format!("SmartCut-precedent-{pid}"))), abandon: emp.cep().join(format!("SmartCut-abandon-{pid}")) },
        Cible { nom: "moteur".into(), cible: m.clone(), preparation: prep_moteur.to_path_buf(), sauvegarde: existe(&m).then(|| emp.smartcut().join(format!("moteur-precedent-{pid}"))), abandon: emp.smartcut().join(format!("moteur-abandon-{pid}")) },
    ];
    for c in &cibles {
        for x in c.sauvegarde.iter().chain([&c.abandon]) {
            retirer(x).map_err(|e| format!("Ancien dossier de travail non retiré : {} ({}).", x.display(), e.kind()))?;
        }
    }
    let _ = retirer(&chemin_releve_nouveau(emp));
    let mut j = Journal { schema: 1, etat: "bascule".into(), version: plan.version.clone(), pid, le: crate::horloge::iso(crate::horloge::maintenant()), cibles };
    ecrire_journal(emp, &j)?;

    // Une étape : action réelle, puis point de panne. Erreur → bascule défaite ; arrêt simulé → rien n'est défait.
    enum Coupure {
        Erreur(String),
        Arret,
    }
    let mut pas = |point: Point, action: &mut dyn FnMut() -> Result<(), String>| -> Result<(), Coupure> {
        action().map_err(Coupure::Erreur)?;
        match panne(point) {
            Ok(()) => Ok(()),
            Err(Panne::Arret) => Err(Coupure::Arret),
            Err(Panne::Erreur(m)) => Err(Coupure::Erreur(m)),
        }
    };
    let (cp, cm) = (j.cibles[0].clone(), j.cibles[1].clone());
    let deplacer = |de: &Path, vers: &Path, refus: &str| renommer(de, vers).map_err(|e| format!("{refus} ({}).", e.kind()));
    let deroule = (|| -> Result<(), Coupure> {
        pas(Point::JournalEcrit, &mut || Ok(()))?;
        pas(Point::PanneauMisDeCote, &mut || match &cp.sauvegarde {
            Some(s) => deplacer(&p, s, "Le panneau SmartCut en place est utilisé par un autre programme : ferme Premiere Pro et les fenêtres de l'Explorateur ouvertes sur ce dossier, puis réessaie"),
            None => Ok(()),
        })?;
        pas(Point::MoteurMisDeCote, &mut || match &cm.sauvegarde {
            Some(s) => deplacer(&m, s, "Le moteur SmartCut en place est utilisé (une analyse est peut-être en cours) : ferme Premiere Pro et les fenêtres de l'Explorateur ouvertes sur ce dossier, puis réessaie"),
            None => Ok(()),
        })?;
        pas(Point::PanneauPose, &mut || deplacer(prep_panneau, &p, "Mise en place du panneau impossible"))?;
        pas(Point::MoteurPose, &mut || deplacer(prep_moteur, &m, "Mise en place du moteur impossible"))?;
        pas(Point::Valide, &mut || valider_en_place(emp, plan))?;
        pas(Point::ReleveEcrit, &mut || atomique::ecrire(&chemin_releve_nouveau(emp), releve).map_err(|e| format!("Relevé de l'installation non écrit ({}).", e.kind())))?;
        Ok(())
    })();
    match deroule {
        Ok(()) => {}
        Err(Coupure::Arret) => return Ok(Issue::Arretee),
        Err(Coupure::Erreur(m)) => {
            return Err(match defaire(emp, &j) {
                Ok(()) => format!("{m} Rien n'a changé : la version précédente est en place."),
                Err(r) => format!("{m} {r}"),
            });
        }
    }
    // Point de non-retour.
    j.etat = "validee".into();
    if let Err(e) = ecrire_journal(emp, &j) {
        j.etat = "bascule".into();
        return Err(match defaire(emp, &j) {
            Ok(()) => format!("{e} Rien n'a changé : la version précédente est en place."),
            Err(r) => format!("{e} {r}"),
        });
    }
    terminer(emp, &j)?;
    Ok(Issue::Faite)
}

/// Reprise au passage suivant (l'appelant tient le verrou de SmartCut et a vérifié que Premiere Pro est fermé) :
/// une bascule interrompue est défaite, une bascule validée terminée ; puis les dossiers de travail orphelins
/// (préparations, abandons, retraits, téléchargements) sont retirés. Rend ce qui a été fait.
pub fn reprendre(emp: &Emplacements) -> Result<Vec<String>, String> {
    let mut faits = Vec::new();
    match lire_journal(emp) {
        Lecture::Absent => {}
        Lecture::Lu(j) if j.etat == "validee" => {
            terminer(emp, &j)?;
            faits.push(format!("bascule validée de la version {} terminée", j.version));
        }
        Lecture::Lu(j) => {
            defaire(emp, &j)?;
            faits.push(format!("bascule interrompue de la version {} défaite : la version précédente est en place", j.version));
        }
        Lecture::Illisible(m) => {
            // Jamais écrit à moitié (écriture atomique) ; s'il est abîmé, il est mis de côté et le relevé dira l'état.
            let _ = renommer(&chemin_journal(emp), &emp.smartcut().join("bascule-desktop.json.illisible"));
            faits.push(format!("journal de bascule illisible ({m}) mis de côté"));
        }
    }
    let _ = retirer(&chemin_releve_nouveau(emp));
    for (dossier, prefixes) in [(emp.cep(), &PREFIXES_CEP[..]), (emp.smartcut(), &PREFIXES_TRAVAIL[..])] {
        for e in fs::read_dir(&dossier).into_iter().flatten().flatten() {
            let n = e.file_name().to_string_lossy().into_owned();
            if prefixes.iter().any(|p| n.starts_with(p)) && retirer(&e.path()).is_ok() {
                faits.push(format!("{n} retiré"));
            }
        }
    }
    Ok(faits)
}
