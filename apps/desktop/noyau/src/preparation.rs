//! Préparation silencieuse (3.0) : ce que l'assistant d'installation demandait se règle tout seul. AETHRYON Setup écrit
//! déjà tout cela ; ce passage ne sert que si l'application s'ouvre sans lui (réglages effacés) ou avec `--reparer`.
//! Il peut être rejoué sans risque : rien de ce que l'utilisateur a choisi n'est changé.

use crate::chemins::Emplacements;
use crate::plateforme::{self, Plateforme};
use crate::{config, dossier, horloge};
use std::path::Path;

/// Renvoie ce qui n'a pas pu être fait (pour le journal). `defaut` : dossier des médias par défaut.
pub fn preparer(p: &dyn Plateforme, emp: &Emplacements, exe: &Path, defaut: &str) -> Vec<String> {
    let mut soucis = Vec::new();
    if let Err(e) = emp.creer_arborescence() {
        soucis.push(format!("Dossiers d'échange non créés ({}).", e.kind()));
    }
    let ch = config::charger(emp, defaut);
    let mut c = ch.config;
    // Premier lancement seulement : un dossier par défaut bloqué par Windows est remplacé par le premier qui marche. Un
    // dossier choisi, lui, ne change jamais (les fichiers vont au secours en attendant, `dossier::choisir`).
    if !ch.existait {
        match dossier::choisir(Path::new(&c.dossier_medias), &p.dossiers_secours()) {
            Ok(r) if r.avis.is_some() => {
                c = config::Config::defaut(&r.dossier.to_string_lossy());
            }
            Ok(_) => {}
            Err(m) => soucis.push(m),
        }
    }
    if let Err(e) = config::enregistrer(emp, &c) {
        soucis.push(format!("config.json non écrit ({}).", e.kind()));
    }
    for n in plateforme::enregistrer_nm(p, exe, &emp.manifeste_nm()).into_iter().filter(|n| !n.enregistre) {
        soucis.push(format!("Liaison avec {} : {}", n.navigateur, n.message.unwrap_or_default()));
    }
    if let Err(m) = plateforme::demarrage_auto(p, exe, c.demarrage_auto) {
        soucis.push(format!("Démarrage avec Windows : {m}"));
    }
    let mut prive = config::charger_prive(emp);
    prive.assistant_termine = true;
    prive.assistant_termine_le.get_or_insert_with(|| horloge::iso(horloge::maintenant()));
    if let Err(e) = config::enregistrer_prive(emp, &prive) {
        soucis.push(format!("desktop.json non écrit ({}).", e.kind()));
    }
    soucis
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plateforme::factice::Factice;

    #[test]
    fn premier_lancement_puis_rejeu() {
        let d = tempfile::tempdir().unwrap();
        let emp = Emplacements::sous(d.path());
        let (exe, medias) = (d.path().join("aethryon-desktop.exe"), d.path().join("Téléchargements").join("AETHRYON"));
        let f = Factice::default();
        assert_eq!(preparer(&f, &emp, &exe, &medias.to_string_lossy()), Vec::<String>::new());
        let c = config::charger(&emp, "x").config;
        assert_eq!(c.dossier_medias, medias.to_string_lossy());
        assert!(config::charger_prive(&emp).assistant_termine);
        assert!(plateforme::etat_nm(&f, &emp.manifeste_nm()).iter().all(|n| n.enregistre));
        assert_eq!(plateforme::demarrage_auto_actif(&f, &exe), c.demarrage_auto, "le réglage est respecté");
        // Rejoué (« Réparer ») : les choix de l'utilisateur restent.
        let ailleurs = d.path().join("Rushes");
        let mut c2 = c.clone();
        c2.appliquer(&serde_json::json!({ "dossierMedias": ailleurs.to_string_lossy(), "demarrageAuto": true, "theme": "clair" })).unwrap();
        config::enregistrer(&emp, &c2).unwrap();
        assert!(preparer(&f, &emp, &exe, &medias.to_string_lossy()).is_empty());
        assert_eq!(config::charger(&emp, "x").config, c2);
        assert!(plateforme::demarrage_auto_actif(&f, &exe));
    }

    #[test]
    fn dossier_par_defaut_bloque() {
        let d = tempfile::tempdir().unwrap();
        let emp = Emplacements::sous(d.path());
        let f = Factice::default();
        let secours = d.path().join("Profil").join("AETHRYON");
        *f.secours.lock().unwrap() = vec![secours.clone()];
        let mort = dossier::introuvable_essai();
        assert!(preparer(&f, &emp, &d.path().join("a.exe"), &mort.to_string_lossy()).is_empty());
        assert_eq!(config::charger(&emp, "x").config.dossier_medias, secours.to_string_lossy());
        // Registre refusé : dit, mais l'application s'ouvre quand même.
        let e2 = Emplacements::sous(&d.path().join("b"));
        *f.refuser_registre.lock().unwrap() = true;
        let s = preparer(&f, &e2, &d.path().join("a.exe"), &secours.to_string_lossy());
        assert_eq!(s.len(), 3, "{s:?}");
        assert!(config::charger_prive(&e2).assistant_termine);
    }
}
