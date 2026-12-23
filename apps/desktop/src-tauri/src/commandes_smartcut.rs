//! AETHRYON SmartCut depuis Applis (1.5.0) : état, annonce, installer / mettre à jour / réparer, annuler,
//! vérifier les fichiers, relancer l'essai du moteur, désinstaller. Tout le travail est dans le noyau
//! (`aethryon_noyau::smartcut`) ; ici, les fils de travail et l'événement `smartcut-progression` (au plus toutes les
//! 120 ms, et à chaque changement d'étape). L'adresse du site est figée dans le noyau : l'interface ne transmet ni
//! adresse ni chemin. NON TESTÉ SOUS WINDOWS.

use crate::appli::EtatApp;
use aethryon_noyau::smartcut::{self, Avance, Contexte, Demande, Echec, Essai, Etat, Fin, LanceurSysteme, Recherche, Retrait, Source};
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager, State};

/// Erreur rendue à l'interface : toujours un objet `{etape, code, message}` (src/lib/smartcut.ts).
fn interne(e: impl ToString) -> Echec {
    Echec { etape: smartcut::Etape::Annonce, code: smartcut::Code::Installation, message: e.to_string() }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EtatSmartCut {
    #[serde(flatten)]
    pub etat: Etat,
    /// Une opération est en cours (installation, vérification, désinstallation).
    pub occupe: bool,
}

fn service(app: &AppHandle) -> Result<aethryon_noyau::service::Service, Echec> {
    app.state::<EtatApp>().service().cloned().map_err(interne)
}

/// État local (rapide : présence et taille de chaque fichier). Aucun accès réseau.
#[tauri::command]
pub async fn smartcut_etat(app: AppHandle) -> Result<EtatSmartCut, Echec> {
    let s = service(&app)?;
    tauri::async_runtime::spawn_blocking(move || EtatSmartCut { occupe: smartcut::occupe(s.emplacements()), etat: smartcut::etat(s.emplacements(), s.plateforme(), false) }).await.map_err(interne)
}

/// Lit `downloads/smartcut/latest.json` (adresse figée) et le compare à la version installée.
#[tauri::command]
pub async fn smartcut_rechercher(app: AppHandle) -> Result<Recherche, Echec> {
    let s = service(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let src = Source::production();
        smartcut::rechercher(&Contexte { emp: s.emplacements(), plateforme: s.plateforme(), source: &src, lanceur: &LanceurSysteme })
    })
    .await
    .map_err(interne)?
}

/// `installer`, `mettre-a-jour` ou `reparer` : annonce relue, archive téléchargée et vérifiée, bascule, essai du moteur.
/// Avancement : événement `smartcut-progression` (`Avance`). Annulable pendant le téléchargement et la vérification.
#[tauri::command]
pub async fn smartcut_installer(app: AppHandle, action: Demande) -> Result<Fin, Echec> {
    let s = service(&app)?;
    let annule = app.state::<EtatApp>().smartcut_annule.clone();
    annule.store(false, Ordering::SeqCst);
    let a = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let src = Source::production();
        let ctx = Contexte { emp: s.emplacements(), plateforme: s.plateforme(), source: &src, lanceur: &LanceurSysteme };
        let mut dernier: Option<(smartcut::Etape, Instant)> = None;
        smartcut::installer(&ctx, action, &annule, &mut |x: &Avance| {
            let fin_etape = x.total > 0 && x.fait >= x.total && x.fichiers == x.fichiers_total;
            let envoyer = match dernier {
                Some((e, t)) => e != x.etape || fin_etape || t.elapsed().as_millis() >= 120,
                None => true,
            };
            if envoyer {
                dernier = Some((x.etape, Instant::now()));
                let _ = a.emit("smartcut-progression", x);
            }
        })
        .inspect_err(|e| aethryon_noyau::journal::avert("smartcut", &format!("Échec ({:?}, {:?}) : {}", e.etape, e.code, e.message)))
    })
    .await
    .map_err(interne)?
}

/// Annule l'installation en cours (pendant le téléchargement ou la vérification ; sans effet une fois la bascule
/// commencée). Vrai si une opération était en cours.
#[tauri::command]
pub fn smartcut_annuler(e: State<EtatApp>) -> bool {
    e.smartcut_annule.store(true, Ordering::SeqCst);
    e.service().map(|s| smartcut::occupe(s.emplacements())).unwrap_or(false)
}

/// Vérification complète : SHA-256 de chaque fichier posé (≈ 280 Mo lus), comparé au relevé de l'installation.
#[tauri::command]
pub async fn smartcut_verifier(app: AppHandle) -> Result<EtatSmartCut, Echec> {
    let s = service(&app)?;
    tauri::async_runtime::spawn_blocking(move || EtatSmartCut { occupe: smartcut::occupe(s.emplacements()), etat: smartcut::etat(s.emplacements(), s.plateforme(), true) }).await.map_err(interne)
}

/// Relance l'essai du moteur installé (comme installer.ps1).
#[tauri::command]
pub async fn smartcut_essayer(app: AppHandle) -> Result<Essai, Echec> {
    let s = service(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let src = Source::production();
        smartcut::essayer(&Contexte { emp: s.emplacements(), plateforme: s.plateforme(), source: &src, lanceur: &LanceurSysteme })
    })
    .await
    .map_err(interne)?
}

/// Retire le panneau et le moteur ; `supprimer_donnees` : aussi le cache, les exports, les rapports et les réglages.
#[tauri::command]
pub async fn smartcut_desinstaller(app: AppHandle, supprimer_donnees: bool) -> Result<Retrait, Echec> {
    let s = service(&app)?;
    tauri::async_runtime::spawn_blocking(move || smartcut::desinstaller(s.emplacements(), s.plateforme(), supprimer_donnees)).await.map_err(interne)?
}

/// Ouvre le dossier de travail de SmartCut (`travail`) ou son journal d'installation (`journal`) : chemins connus
/// seulement.
#[tauri::command]
pub fn smartcut_ouvrir(e: State<EtatApp>, quoi: String) -> Result<(), String> {
    let s = e.service()?;
    let d = s.emplacements().smartcut();
    let p = match quoi.as_str() {
        "travail" => d,
        "journal" => d.join("installation.log"),
        _ => return Err("Dossier inconnu.".into()),
    };
    if !p.exists() {
        return Err("Rien à ouvrir : SmartCut n'a encore rien écrit sur ce PC.".into());
    }
    s.plateforme().ouvrir(&p)
}
