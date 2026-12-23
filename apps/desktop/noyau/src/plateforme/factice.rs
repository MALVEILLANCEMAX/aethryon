//! Plateforme factice pour les essais : registre en mémoire, fichiers déclarés, journal de chaque appel
//! (pour vérifier les commandes exactes).

use super::*;
use std::collections::HashMap;
use std::sync::Mutex;

#[derive(Default)]
pub struct Factice {
    registre: Mutex<HashMap<(String, String), String>>,
    fichiers: Mutex<HashMap<String, Option<String>>>,
    premieres: Mutex<Vec<String>>,
    appels: Mutex<Vec<String>>,
    pub processus: Mutex<Vec<String>>,
    pub refuser_registre: Mutex<bool>,
    /// Espace libre rendu par `espace_libre` (`None` : 182 Go).
    pub espace: Mutex<Option<u64>>,
    /// Dossiers de secours (vide : aucun, jamais ceux de la machine d'essai).
    pub secours: Mutex<Vec<PathBuf>>,
    /// Téléchargements, Vidéos, Bureau.
    pub connus: Mutex<[Option<PathBuf>; 3]>,
}

impl Factice {
    pub fn ajouter_premiere(&self, exe: &str, version: Option<&str>) {
        self.premieres.lock().unwrap().push(exe.to_string());
        self.fichiers.lock().unwrap().insert(exe.to_lowercase(), version.map(String::from));
    }
    pub fn appels(&self) -> Vec<String> {
        self.appels.lock().unwrap().clone()
    }
    fn noter(&self, s: String) {
        self.appels.lock().unwrap().push(s);
    }
}

fn cle(c: &str, v: Option<&str>) -> (String, String) {
    (c.to_lowercase(), v.unwrap_or("").to_lowercase())
}

impl Plateforme for Factice {
    fn nom(&self) -> &'static str {
        "factice"
    }
    fn candidats_premiere(&self) -> (Vec<(PathBuf, String)>, Vec<String>) {
        (
            self.premieres.lock().unwrap().iter().map(|p| (PathBuf::from(p), "dossier".to_string())).collect(),
            vec!["C:\\Program Files\\Adobe\\Adobe Premiere Pro *".into()],
        )
    }
    fn version_fichier(&self, exe: &Path) -> Option<String> {
        self.fichiers.lock().unwrap().get(&exe.to_string_lossy().to_lowercase()).cloned().flatten()
    }
    fn existe(&self, chemin: &Path) -> bool {
        self.fichiers.lock().unwrap().contains_key(&chemin.to_string_lossy().to_lowercase()) || chemin.exists()
    }
    fn processus_present(&self, nom_exe: &str) -> Option<bool> {
        Some(self.processus.lock().unwrap().iter().any(|p| p.eq_ignore_ascii_case(nom_exe)))
    }
    fn ouvrir(&self, chemin: &Path) -> Result<(), String> {
        self.noter(format!("OUVRIR {}", chemin.display()));
        Ok(())
    }
    fn afficher_dans_explorateur(&self, chemin: &Path) -> Result<(), String> {
        self.noter(format!("EXPLORATEUR {}", argument_explorateur(chemin)));
        Ok(())
    }
    fn lancer(&self, exe: &Path, args: &[String]) -> Result<(), String> {
        self.noter(format!("LANCER {} {}", exe.display(), args.join(" ")));
        Ok(())
    }
    fn reg_lire(&self, c: &str, v: Option<&str>) -> Option<String> {
        self.registre.lock().unwrap().get(&cle(c, v)).cloned()
    }
    fn reg_ecrire(&self, c: &str, v: Option<&str>, d: &str) -> Result<(), String> {
        if *self.refuser_registre.lock().unwrap() {
            return Err("Accès refusé (essai).".into());
        }
        self.noter(format!("REG+ HKCU\\{c} [{}] = {d}", v.unwrap_or("(défaut)")));
        self.registre.lock().unwrap().insert(cle(c, v), d.to_string());
        Ok(())
    }
    fn reg_supprimer_valeur(&self, c: &str, v: &str) -> Result<(), String> {
        self.noter(format!("REG- HKCU\\{c} [{v}]"));
        self.registre.lock().unwrap().remove(&cle(c, Some(v)));
        Ok(())
    }
    fn espace_libre(&self, _chemin: &Path) -> Option<u64> {
        Some(self.espace.lock().unwrap().unwrap_or(182_000_000_000))
    }
    fn dossier_telechargements(&self) -> Option<PathBuf> {
        self.connus.lock().unwrap()[0].clone()
    }
    fn dossier_videos(&self) -> Option<PathBuf> {
        self.connus.lock().unwrap()[1].clone()
    }
    fn dossier_bureau(&self) -> Option<PathBuf> {
        self.connus.lock().unwrap()[2].clone()
    }
    fn presse_papiers(&self) -> Result<String, String> {
        Ok(String::new())
    }
    fn dossiers_secours(&self) -> Vec<PathBuf> {
        self.secours.lock().unwrap().clone()
    }
}
