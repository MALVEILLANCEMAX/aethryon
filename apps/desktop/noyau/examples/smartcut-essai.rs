//! Essai de SmartCut sous Wine (AETHRYON Desktop 1.5.0) : le VRAI module `aethryon_noyau::smartcut`, compilé pour
//! Windows, avec la VRAIE plateforme Windows (processus « Adobe Premiere Pro.exe », espace libre) et le vrai lanceur
//! (le `python.exe` du paquet), sur le profil de l'utilisateur (%APPDATA%, %LOCALAPPDATA%). Seule différence avec
//! AETHRYON Desktop : l'adresse du site, lue dans `AETHRYON_ESSAI_SMARTCUT_BASE` et `AETHRYON_ESSAI_SMARTCUT_CA`
//! (serveur HTTPS local de l'essai) grâce à la fonctionnalité `essais`. Jamais livré.
//!   smartcut-essai etat [--complet]
//!   smartcut-essai rechercher
//!   smartcut-essai installer | mettre-a-jour | reparer [--couper <point>]   (point : journal-ecrit … releve-ecrit)
//!   smartcut-essai essayer
//!   smartcut-essai desinstaller [--tout]
//!   smartcut-essai reprendre
//! Sortie : une ligne JSON par avancement (`avance`), puis le résultat (`fin`, `etat`, `essai`, `retrait` ou `echec`).
//! Code de sortie : 0 réussi, 2 échec, 3 coupure simulée.
use aethryon_noyau::chemins::Emplacements;
use aethryon_noyau::plateforme;
use aethryon_noyau::smartcut::{self, Avance, Contexte, Demande, LanceurSysteme, Panne, Point, Source};
use serde_json::json;
use std::sync::atomic::AtomicBool;

fn sortie(v: serde_json::Value) {
    println!("{v}");
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let commande = a.get(1).map(String::as_str).unwrap_or("etat");
    let option = |n: &str| a.iter().position(|x| x == n).and_then(|i| a.get(i + 1)).cloned();
    let drapeau = |n: &str| a.iter().any(|x| x == n);
    let emp = Emplacements::depuis_environnement().expect("APPDATA et LOCALAPPDATA");
    let pl = plateforme::systeme();
    let src = Source::depuis_environnement();
    let lanceur = LanceurSysteme;
    let ctx = Contexte { emp: &emp, plateforme: pl.as_ref(), source: &src, lanceur: &lanceur };
    let code = match commande {
        "etat" => {
            sortie(json!({ "etat": smartcut::etat(&emp, pl.as_ref(), drapeau("--complet")) }));
            0
        }
        "rechercher" => match smartcut::rechercher(&ctx) {
            Ok(r) => {
                sortie(json!({ "recherche": r }));
                0
            }
            Err(e) => {
                sortie(json!({ "echec": e }));
                2
            }
        },
        "installer" | "mettre-a-jour" | "reparer" => {
            let demande = match commande {
                "installer" => Demande::Installer,
                "mettre-a-jour" => Demande::MettreAJour,
                _ => Demande::Reparer,
            };
            let couper = option("--couper").map(|n| Point::depuis_nom(&n).expect("point de coupure inconnu"));
            let mut derniere: Option<(smartcut::Etape, u64, bool)> = None;
            let mut avance = |x: &Avance| {
                // Une ligne à chaque étape, puis tous les dixièmes, et le dernier fichier vérifié.
                let dixieme = if x.total > 0 { x.fait * 10 / x.total } else { 0 };
                let cle = (x.etape, dixieme, x.fichiers.is_some() && x.fichiers == x.fichiers_total);
                if derniere != Some(cle) {
                    derniere = Some(cle);
                    sortie(json!({ "avance": x }));
                }
            };
            let annule = AtomicBool::new(false);
            let r = match couper {
                Some(point) => smartcut::installer_avec(&ctx, demande, &annule, &mut avance, &mut |p| if p == point { Err(Panne::Arret) } else { Ok(()) }),
                None => smartcut::installer(&ctx, demande, &annule, &mut avance),
            };
            match r {
                Ok(f) => {
                    sortie(json!({ "fin": f }));
                    0
                }
                Err(e) => {
                    sortie(json!({ "echec": e }));
                    if couper.is_some() {
                        3
                    } else {
                        2
                    }
                }
            }
        }
        "essayer" => match smartcut::essayer(&ctx) {
            Ok(e) => {
                sortie(json!({ "essai": e }));
                0
            }
            Err(e) => {
                sortie(json!({ "echec": e }));
                2
            }
        },
        "desinstaller" => match smartcut::desinstaller(&emp, pl.as_ref(), drapeau("--tout")) {
            Ok(r) => {
                sortie(json!({ "retrait": r }));
                0
            }
            Err(e) => {
                sortie(json!({ "echec": e }));
                2
            }
        },
        "reprendre" => {
            smartcut::reprendre_au_demarrage(&emp, pl.as_ref());
            sortie(json!({ "etat": smartcut::etat(&emp, pl.as_ref(), false) }));
            0
        }
        _ => {
            eprintln!("usage : smartcut-essai etat|rechercher|installer|mettre-a-jour|reparer|essayer|desinstaller|reprendre");
            1
        }
    };
    std::process::exit(code);
}
