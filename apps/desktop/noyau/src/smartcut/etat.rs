//! État RÉEL de SmartCut sur ce PC, lu sur le disque (jamais supposé) :
//! - `absent` : ni panneau ni moteur ;
//! - `installe` : les deux parties, versions cohérentes, fichiers du relevé présents à leur taille (vérification
//!   rapide) ou identiques à leur SHA-256 (vérification complète, sur demande) ;
//! - `incomplet` : une seule des deux parties, un fichier manquant, abîmé ou d'une autre taille, des versions qui
//!   diffèrent, ou une bascule interrompue → « Réparer ».
//!
//! Le relevé (`R\SmartCut\installation-desktop.json`) est écrit par AETHRYON Desktop après chaque installation
//! validée : version, archive, empreinte et taille de chaque fichier posé, dernier essai du moteur. Sans relevé
//! (SmartCut posé par `Installer.cmd` du paquet ZIP), seuls les fichiers indispensables sont contrôlés.

use super::paquet::{self, Plan, ESSENTIELS_MOTEUR, ESSENTIELS_PANNEAU};
use super::{annonce, bascule, Essai, ID_PANNEAU};
use crate::atomique::{self, Lecture};
use crate::chemins::Emplacements;
use crate::plateforme::{Plateforme, PREMIERE_EXE};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Statut {
    Absent,
    Installe,
    Incomplet,
}

/// Une des deux parties.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Partie {
    pub present: bool,
    pub dossier: String,
    pub version: Option<String>,
    pub problemes: Vec<String>,
}

/// Ce que montre Applis › SmartCut.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Etat {
    pub statut: Statut,
    /// Version du panneau (`ExtensionBundleVersion`).
    pub version: Option<String>,
    pub panneau: Partie,
    pub moteur: Partie,
    /// Posé par AETHRYON Desktop (relevé présent, de la même version).
    pub releve: bool,
    pub installe_le: Option<String>,
    /// `rapide` (présence et taille) ou `complet` (SHA-256 de chaque fichier).
    pub verification: String,
    pub fichiers: u64,
    pub bascule_interrompue: bool,
    pub dernier_essai: Option<Essai>,
    /// Premiere Pro ouvert (processus « Adobe Premiere Pro.exe ») ; `None` : impossible à dire ici.
    pub premiere_ouvert: Option<bool>,
    pub dossier_travail: String,
    /// Les écarts trouvés, lisibles (8 au plus).
    pub problemes: Vec<String>,
}

/// Relevé d'une installation faite par AETHRYON Desktop.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Releve {
    pub schema: u32,
    pub version: String,
    pub fichier: String,
    pub sha256: String,
    pub installe_le: String,
    pub desktop: String,
    /// Chemin relatif → (SHA-256, taille).
    pub panneau: BTreeMap<String, (String, u64)>,
    pub moteur: BTreeMap<String, (String, u64)>,
    #[serde(default)]
    pub essai: Option<Essai>,
}

pub fn lire_releve(emp: &Emplacements) -> Option<Releve> {
    atomique::lire_json::<Releve>(&bascule::chemin_releve(emp)).ok().filter(|r| r.schema == 1)
}

/// Garde le résultat du dernier essai du moteur dans le relevé (s'il y en a un).
pub fn noter_essai(emp: &Emplacements, essai: &Essai) {
    if let Some(mut r) = lire_releve(emp) {
        r.essai = Some(essai.clone());
        let _ = atomique::ecrire_json(&bascule::chemin_releve(emp), &r, false);
    }
}

/// Identifiant et version lus dans `<panneau>/CSXS/manifest.xml`.
pub fn manifeste(panneau: &Path) -> Option<(Option<String>, Option<String>)> {
    let d = fs::read(panneau.join("CSXS").join("manifest.xml")).ok()?;
    let x = String::from_utf8_lossy(&d);
    Some((crate::panneau::attribut_manifeste_cep(&x, "ExtensionBundleId"), crate::panneau::version_manifeste_cep(&x)))
}

/// Version écrite dans `<moteur>/moteur.json`.
pub fn version_moteur(moteur: &Path) -> Option<String> {
    let v: serde_json::Value = atomique::lire_json(&moteur.join("moteur.json")).ok()?;
    v.get("version").and_then(|x| x.as_str()).filter(|x| x.len() <= 32 && annonce::comparer(x, x).is_some()).map(str::to_string)
}

fn est_fichier(p: &Path) -> Option<u64> {
    fs::symlink_metadata(p).ok().filter(|m| m.is_file()).map(|m| m.len())
}

/// Contrôle des fichiers d'une partie contre le relevé : présence et taille (`complet` : SHA-256 aussi).
fn controler(base: &Path, fichiers: &BTreeMap<String, (String, u64)>, complet: bool, problemes: &mut Vec<String>) {
    let mut manquants = 0;
    let mut differents = 0;
    let mut premier: Option<String> = None;
    for (c, (h, t)) in fichiers {
        let p = paquet::chemin_sous(base, c);
        let ok = match est_fichier(&p) {
            None => {
                manquants += 1;
                false
            }
            Some(n) if n != *t => {
                differents += 1;
                false
            }
            Some(_) if complet => {
                let same = paquet::sha256_fichier(&p).is_ok_and(|x| x == *h);
                if !same {
                    differents += 1;
                }
                same
            }
            Some(_) => true,
        };
        if !ok && premier.is_none() {
            premier = Some(c.clone());
        }
    }
    if manquants > 0 {
        problemes.push(format!("{manquants} fichier(s) manquant(s), dont « {} »", premier.clone().unwrap_or_default()));
    } else if differents > 0 {
        problemes.push(format!("{differents} fichier(s) abîmé(s) ou modifié(s), dont « {} »", premier.unwrap_or_default()));
    }
}

fn essentiels(base: &Path, liste: &[&str], problemes: &mut Vec<String>) {
    for x in liste {
        if est_fichier(&paquet::chemin_sous(base, x)).is_none() {
            problemes.push(format!("« {x} » manque"));
        }
    }
}

/// État de SmartCut. `complet` : SHA-256 de chaque fichier du relevé (≈ 280 Mo lus) au lieu de la taille seule.
pub fn lire(emp: &Emplacements, plateforme: &dyn Plateforme, complet: bool) -> Etat {
    let (dp, dm) = (emp.smartcut_panneau(), emp.smartcut_moteur());
    let releve = lire_releve(emp);
    let bascule_interrompue = matches!(bascule::lire_journal(emp), Lecture::Lu(_) | Lecture::Illisible(_));
    // Panneau.
    let mut panneau = Partie { present: false, dossier: dp.display().to_string(), version: None, problemes: vec![] };
    match fs::symlink_metadata(&dp) {
        Err(_) => {}
        Ok(m) if m.file_type().is_symlink() => {
            panneau.present = true;
            panneau.problemes.push("le dossier du panneau est un lien (installation de développement)".into());
            panneau.version = manifeste(&dp).and_then(|x| x.1);
        }
        Ok(m) if !m.is_dir() => {
            panneau.present = true;
            panneau.problemes.push("le panneau n'est pas un dossier".into());
        }
        Ok(_) => {
            panneau.present = true;
            match manifeste(&dp) {
                None => panneau.problemes.push("manifeste du panneau absent".into()),
                Some((id, v)) => {
                    if id.as_deref() != Some(ID_PANNEAU) {
                        panneau.problemes.push("manifeste du panneau d'un autre identifiant".into());
                    }
                    if v.is_none() {
                        panneau.problemes.push("version du panneau illisible".into());
                    }
                    panneau.version = v;
                }
            }
        }
    }
    // Moteur.
    let mut moteur = Partie { present: false, dossier: dm.display().to_string(), version: None, problemes: vec![] };
    match fs::symlink_metadata(&dm) {
        Err(_) => {}
        Ok(m) if m.file_type().is_symlink() || !m.is_dir() => {
            moteur.present = true;
            moteur.problemes.push("le dossier du moteur n'est pas un dossier ordinaire".into());
        }
        Ok(_) => {
            moteur.present = true;
            moteur.version = version_moteur(&dm);
            if moteur.version.is_none() {
                moteur.problemes.push("moteur.json absent ou illisible".into());
            }
        }
    }
    // Relevé de la même version que le panneau : contrôle de chaque fichier ; sinon, les fichiers indispensables.
    let releve_ok = releve.as_ref().filter(|r| panneau.version.as_deref() == Some(r.version.as_str()));
    let mut fichiers = 0;
    if panneau.present && panneau.problemes.is_empty() {
        match releve_ok {
            Some(r) => {
                controler(&dp, &r.panneau, complet, &mut panneau.problemes);
                fichiers += r.panneau.len() as u64;
            }
            None => essentiels(&dp, &ESSENTIELS_PANNEAU, &mut panneau.problemes),
        }
    }
    if moteur.present && moteur.problemes.is_empty() {
        match releve_ok {
            Some(r) => {
                controler(&dm, &r.moteur, complet, &mut moteur.problemes);
                fichiers += r.moteur.len() as u64;
            }
            None => essentiels(&dm, &ESSENTIELS_MOTEUR, &mut moteur.problemes),
        }
    }
    let mut problemes: Vec<String> = Vec::new();
    if bascule_interrompue {
        problemes.push("une installation a été interrompue : ferme Premiere Pro, puis « Réparer »".into());
    }
    match (panneau.present, moteur.present) {
        (true, false) => problemes.push("le moteur manque".into()),
        (false, true) => problemes.push("le panneau manque".into()),
        _ => {}
    }
    if let (Some(a), Some(b)) = (&panneau.version, &moteur.version) {
        if annonce::comparer(a, b) != Some(std::cmp::Ordering::Equal) {
            problemes.push(format!("versions différentes (panneau {a}, moteur {b})"));
        }
    }
    problemes.extend(panneau.problemes.iter().map(|p| format!("panneau : {p}")));
    problemes.extend(moteur.problemes.iter().map(|p| format!("moteur : {p}")));
    problemes.truncate(8);
    let statut = if !panneau.present && !moteur.present && !bascule_interrompue {
        Statut::Absent
    } else if problemes.is_empty() {
        Statut::Installe
    } else {
        Statut::Incomplet
    };
    Etat {
        statut,
        version: panneau.version.clone(),
        releve: releve_ok.is_some(),
        installe_le: releve_ok.map(|r| r.installe_le.clone()),
        verification: if complet && releve_ok.is_some() { "complet".into() } else { "rapide".into() },
        fichiers,
        bascule_interrompue,
        dernier_essai: releve_ok.and_then(|r| r.essai.clone()),
        premiere_ouvert: plateforme.processus_present(PREMIERE_EXE),
        dossier_travail: emp.smartcut().display().to_string(),
        panneau,
        moteur,
        problemes,
    }
}

/// Validation sur place, pendant la bascule : manifeste (identifiant, version), chaque fichier à sa taille, moteur.json.
pub fn valider_en_place(emp: &Emplacements, plan: &Plan) -> Result<(), String> {
    let (dp, dm) = (emp.smartcut_panneau(), emp.smartcut_moteur());
    match manifeste(&dp) {
        Some((Some(id), Some(v))) if id == ID_PANNEAU && v == plan.version => {}
        _ => return Err("manifeste du panneau illisible ou d'une autre version après la mise en place".into()),
    }
    if version_moteur(&dm).is_none() {
        return Err("moteur.json illisible après la mise en place".into());
    }
    for (base, fichiers) in [(&dp, &plan.panneau), (&dm, &plan.moteur)] {
        for (c, (_, t)) in fichiers {
            if est_fichier(&paquet::chemin_sous(base, c)) != Some(*t) {
                return Err(format!("« {c} » absent ou d'une autre taille après la mise en place"));
            }
        }
    }
    Ok(())
}
