//! Essai du moteur PC avec les VRAIS outils (yt-dlp officiel, FFmpeg, QuickJS), sous Linux puis, compilé pour Windows,
//! sous Wine : le VRAI service d'AETHRYON Desktop (`Service`, vraie plateforme), sans fenêtre, piloté par
//! essais-moteur/essai-moteur.py. Ce qui diffère d'AETHRYON Desktop, par la fonctionnalité `essais` : l'adresse de GitHub
//! (`AETHRYON_ESSAI_MOTEUR_BASE` et `AETHRYON_ESSAI_MOTEUR_CA` ; sans elles, le vrai GitHub), le dossier des outils
//! (`AETHRYON_OUTILS`) et les liens `http://127.0.0.1:…`. Jamais livré.
//!   moteur-essai <dossier de réception>
//! Entrée : une commande JSON par ligne (`convertir`, `piloter`, `moteur`, `installer`, `transferts`, `retirer`, `effacer`,
//! `rapport`, `javascript`, `arret`). Sortie : une ligne JSON par événement (`moteur`, `transferts`), et une par commande (`retour`).
use aethryon_noyau::bibliotheque::Media;
use aethryon_noyau::chemins::Emplacements;
use aethryon_noyau::config::{self, Config};
use aethryon_noyau::conversion::Demande;
use aethryon_noyau::moteur::{outils, processus, Source};
use aethryon_noyau::plateforme;
use aethryon_noyau::service::{Notifieur, Par, ResultatEnvoi, Service};
use serde_json::{json, Value};
use std::io::Write;
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;

fn sortie(v: Value) {
    let mut o = std::io::stdout().lock();
    let _ = writeln!(o, "{v}");
    let _ = o.flush();
}

struct Avis(Mutex<Sender<String>>);
impl Notifieur for Avis {
    fn changement(&self, quoi: &str) {
        let _ = self.0.lock().unwrap().send(quoi.into());
    }
    fn media_pret(&self, _: &Media) {}
    fn resultat_commande(&self, _: &ResultatEnvoi) {}
    fn naviguer(&self, _: &str) {}
}

/// QuickJS lancé par le moteur : il lit `script` dans le dossier temporaire que reçoit yt-dlp, comme yt-dlp le lui demande.
fn javascript(emp: &Emplacements, exe: &std::path::Path, script: &str) -> String {
    let (d, o) = (emp.travail().join("javascript"), outils::reperer(&outils::dossier(exe)).expect("outils"));
    std::fs::create_dir_all(&d).and_then(|_| std::fs::write(d.join("s.js"), script)).expect("script écrit");
    let args = ["--std", "-e", "std.loadScript(std.getenv('TEMP') + '/s.js')"].map(Into::into);
    let r = processus::sortie(&o.quickjs.expect("QuickJS"), &args, &d, std::time::Duration::from_secs(60), &|| false);
    let _ = std::fs::remove_dir_all(&d);
    format!("{r:?}")
}

fn main() {
    let reception = std::env::args().nth(1).expect("dossier de réception");
    let emp = Emplacements::depuis_environnement().expect("profil de l'utilisateur");
    config::enregistrer(&emp, &Config::defaut(&reception)).expect("réglages");
    let exe = std::env::current_exe().expect("exécutable");
    let (tx, rx) = channel();
    let s = Service::demarrer(emp.clone(), plateforme::systeme(), Box::new(Avis(Mutex::new(tx))), exe.clone());
    let lecteur = s.clone();
    std::thread::spawn(move || rx.iter().filter(|q| q == "transferts").for_each(|_| sortie(json!({ "transferts": lecteur.etat_transferts() }))));
    s.installer_moteur(outils::dossier(&exe), Source::depuis_environnement(), Box::new(|e| sortie(json!({ "moteur": e }))));
    let moteur = s.moteur().expect("moteur posé");
    for l in std::io::stdin().lines().map_while(Result::ok) {
        let v: Value = serde_json::from_str(&l).expect("commande JSON");
        let t = |k: &str| v[k].as_str().unwrap_or_default().to_string();
        let r = match t("commande").as_str() {
            "convertir" => {
                let d = Demande { id: t("id"), url: t("url"), format: t("format"), extrait: None, titre: None, origine: "desktop".into(), premiere: false };
                s.convertir(d, Par::Pc).map_or_else(|e| json!({ "code": e.code, "message": e.message }), |t| json!(t))
            }
            "piloter" => json!(s.piloter_transfert(&t("id"), &t("action"))),
            "moteur" => json!(moteur.etat()),
            "installer" => json!(moteur.installer()),
            "transferts" => json!(s.etat_transferts()),
            "retirer" => json!(s.historique_retirer(&t("id"))),
            "effacer" => json!(s.historique_effacer()),
            "rapport" => json!(s.rapport()),
            "javascript" => json!(javascript(&emp, &exe, &t("script"))),
            "arret" => break,
            c => panic!("commande inconnue : {c}"),
        };
        sortie(json!({ "retour": r }));
    }
    s.arreter();
    // Les conversions en cours s'arrêtent et rangent leur dossier, comme à la fermeture d'AETHRYON Desktop.
    std::thread::sleep(std::time::Duration::from_secs(1));
}
