//! Mise à jour automatique (`--mettre-a-jour`, lancé par AETHRYON Desktop) : ce qu'il y a à faire selon la version en
//! place, et la réouverture d'AETHRYON Desktop à la fin. Le setup ne laisse jamais l'utilisateur sans application
//! ouverte : nouvelle version après un succès, ancienne version (remise en place) après un échec.

use crate::detection::DESKTOP_EXE;
use crate::journal::Journal;
use crate::operations::Operation;
use crate::plateforme::Environnement;
use crate::{dossier_installation, installation_existante, version};
use std::cmp::Ordering;
use std::time::Duration;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Suite {
    /// Rien n'est installé : écran d'installation ordinaire.
    Accueil,
    Faire(Operation),
    /// Version en place plus récente que ce setup : rien n'est remplacé.
    Rouvrir,
}

pub fn suite(env: &Environnement, version_setup: &str) -> Suite {
    let Some(i) = installation_existante(env) else { return Suite::Accueil };
    match version::comparer(version_setup, &i.version) {
        Some(Ordering::Less) => Suite::Rouvrir,
        // Déjà cette version (fichiers abîmés, second clic) : tout est revérifié et remis en état.
        Some(Ordering::Equal) => Suite::Faire(Operation::Reparer),
        Some(Ordering::Greater) | None => Suite::Faire(Operation::MettreAJour),
    }
}

/// `--position x,y` : coin de la petite fenêtre du Desktop, en pixels. `None` si le texte est illisible ou si la fenêtre
/// (360 × 440) serait hors des écrans (`(x, y, largeur, hauteur)`) : le setup reste alors centré.
pub fn position(texte: &str, ecrans: &[(i32, i32, u32, u32)]) -> Option<(i32, i32)> {
    let (x, y) = texte.split_once(',')?;
    let (x, y) = (x.trim().parse::<i32>().ok()?, y.trim().parse::<i32>().ok()?);
    let (cx, cy) = (x.checked_add(180)?, y.checked_add(220)?);
    ecrans.iter().any(|&(ex, ey, l, h)| (ex..ex.saturating_add_unsigned(l)).contains(&cx) && (ey..ey.saturating_add_unsigned(h)).contains(&cy)).then_some((x, y))
}

/// Ouvre AETHRYON Desktop. `nouvelle` : version qui vient d'être posée par une mise à jour ou une réparation
/// (`--apres-maj` : elle attend la fin de l'ancienne instance et ne cherche pas aussitôt une autre mise à jour) ;
/// `None` : ouverture ordinaire.
pub fn ouvrir_desktop(env: &Environnement, nouvelle: Option<&str>, journal: &Journal) -> Result<(), String> {
    let exe = dossier_installation(env).join(DESKTOP_EXE);
    if !env.fs.est_fichier(&exe) {
        return Err("AETHRYON Desktop n'est pas installé.".into());
    }
    let arguments = nouvelle.map(|v| vec!["--apres-maj".to_string(), v.to_string()]).unwrap_or_default();
    // Un exe que l'on vient d'écrire peut être tenu un instant par l'antivirus : trois essais.
    let mut r = env.systeme.lancer(&exe, &arguments);
    for _ in 0..2 {
        if r.is_ok() {
            break;
        }
        std::thread::sleep(Duration::from_millis(700));
        r = env.systeme.lancer(&exe, &arguments);
    }
    match &r {
        Ok(()) => journal.info(&format!("AETHRYON Desktop ouvert : {} {}", exe.display(), arguments.join(" "))),
        Err(e) => journal.erreur(e),
    }
    r
}

#[cfg(test)]
mod essais {
    use super::*;
    use crate::factice::Banc;
    use crate::plateforme::{Racine, Valeur};
    use crate::CLE_DESINSTALLATION;

    #[test]
    fn suite_selon_la_version_en_place() {
        let b = Banc::nouveau();
        assert_eq!(suite(&b.env, "3.0.0-beta.1"), Suite::Accueil);
        for (en_place, attendu) in [
            ("2.0.0-beta.15", Suite::Faire(Operation::MettreAJour)),
            ("3.0.0-beta.1", Suite::Faire(Operation::Reparer)),
            ("3.0.0-beta.2", Suite::Rouvrir),
            ("illisible", Suite::Faire(Operation::MettreAJour)),
        ] {
            b.registre.poser(Racine::Hkcu, CLE_DESINSTALLATION, "DisplayVersion", Valeur::Chaine(en_place.into()));
            assert_eq!(suite(&b.env, "3.0.0-beta.1"), attendu, "{en_place}");
        }
    }

    #[test]
    fn position_reprise_seulement_a_l_ecran() {
        // Écran principal, et un second à sa gauche (coordonnées négatives).
        let ecrans = [(0, 0, 1920, 1080), (-2560, 0, 2560, 1440)];
        assert_eq!(position("780,320", &ecrans), Some((780, 320)));
        assert_eq!(position("-1400, 500", &ecrans), Some((-1400, 500)));
        for hors in ["1900,300", "780,1000", "-9000,0", "2147483647,0", "abc", "12", "1,2,3", ""] {
            assert_eq!(position(hors, &ecrans), None, "{hors}");
        }
        assert_eq!(position("780,320", &[]), None);
    }

    #[test]
    fn reouverture_du_desktop() {
        let b = Banc::nouveau();
        let j = Journal::memoire();
        assert!(ouvrir_desktop(&b.env, None, &j).is_err(), "rien d'installé");
        let exe = b.env.emplacements.dossier_installation().join(DESKTOP_EXE);
        b.fs.poser(&exe, b"MZ");
        ouvrir_desktop(&b.env, Some("3.0.0-beta.1"), &j).unwrap();
        ouvrir_desktop(&b.env, None, &j).unwrap();
        let lances = b.systeme.lances.lock().unwrap();
        assert_eq!(lances[0], (exe.display().to_string(), vec!["--apres-maj".into(), "3.0.0-beta.1".into()]));
        assert_eq!(lances[1], (exe.display().to_string(), vec![]));
    }
}
