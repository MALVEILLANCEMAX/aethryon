// AETHRYON Desktop — point d'entrée. Un seul exécutable, deux modes :
//  - hôte Native Messaging (`--nm`, ou lancé par Chrome / Edge / Brave avec l'origine de l'extension en argument) :
//    court, sans fenêtre, n'écrit que dans `R\transferts\` (contrat §6) ;
//  - application (fenêtre Tauri) : `--reparer` (réglages remis en place en silence), `--arriere-plan` (démarrage de
//    Windows, réduit dans la zone de notification).
//    `--apres-maj <version>` : rouverte par AETHRYON Setup, qui vient de poser cette version (maj.rs).
// NON TESTÉ SOUS WINDOWS : compilé pour x86_64-pc-windows-gnu depuis Linux.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod appli;
mod commandes;
mod commandes_compte;
mod commandes_index;
mod commandes_locales;
mod commandes_smartcut;
mod dwm;
mod fenetre;
mod glisser;
mod maj;
mod moteur;
mod zone;

use aethryon_noyau::moteur::{outils, MoteurPc, Source};
use aethryon_noyau::{chemins::Emplacements, nm, plateforme};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if nm::est_mode_nm(&args) {
        std::process::exit(mode_nm(&args));
    }
    if args.iter().any(|a| a == "--diagnostic") {
        std::process::exit(mode_diagnostic());
    }
    appli::lancer(args);
}

/// Hôte Native Messaging : messages préfixés de leur longueur sur l'entrée et la sortie standard (code dans le noyau,
/// partagé avec le banc d'intégration).
fn mode_nm(args: &[String]) -> i32 {
    nm::principal(args)
}

/// Diagnostic sans fenêtre (`aethryon-desktop.exe --diagnostic > diagnostic.json`) : détection de Premiere Pro (version
/// lue dans l'exe), Native Messaging, démarrage automatique, panneau AETHRYON (extension CEP posée par
/// AETHRYON Setup, version lue dans CSXS/manifest.xml), état d'AETHRYON SmartCut (1.5.0) et du moteur PC (3.0 : outils
/// présents, version d'yt-dlp). Ne modifie rien.
fn mode_diagnostic() -> i32 {
    let p = plateforme::systeme();
    let exe = std::env::current_exe().unwrap_or_default();
    let emp = Emplacements::depuis_environnement();
    let v = serde_json::json!({
        "version": aethryon_noyau::VERSION,
        "plateforme": p.nom(),
        "premiere": plateforme::detecter_premiere(p.as_ref(), None),
        "panneau": emp.as_ref().and_then(aethryon_noyau::panneau::detecter_panneau_cep),
        "smartcut": emp.as_ref().map(|e| aethryon_noyau::smartcut::etat(e, p.as_ref(), false)),
        "moteur": emp.as_ref().map(|e| MoteurPc::nouveau(e, outils::dossier(&exe), Source::production(), Box::new(|_| None), Box::new(|_| {})).etat()),
        "nativeMessaging": emp.as_ref().map(|e| plateforme::etat_nm(p.as_ref(), &e.manifeste_nm())),
        "demarrageAuto": plateforme::demarrage_auto_actif(p.as_ref(), &exe),
        "telechargements": p.dossier_telechargements(),
    });
    println!("{}", serde_json::to_string_pretty(&v).unwrap_or_default());
    0
}
