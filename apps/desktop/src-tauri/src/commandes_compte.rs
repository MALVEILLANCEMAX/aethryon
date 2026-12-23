//! Commandes du compte relié (profil). L'interface ne reçoit JAMAIS la clé « desktop » : seulement l'état du compte
//! (événement `compte`, même forme que `compte_etat`). NON TESTÉ SOUS WINDOWS.

use crate::appli::EtatApp;
use aethryon_noyau::compte::{EtatCompte, GestionCompte};
use aethryon_noyau::conversion::Echec;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};

type R<T> = Result<T, Echec>;

fn compte(e: &EtatApp) -> R<Arc<GestionCompte>> {
    e.compte.get().cloned().ok_or_else(|| Echec { code: "demarrage".into(), message: "AETHRYON démarre : réessaie dans un instant.".into() })
}

async fn bloquant<T: Send + 'static>(f: impl FnOnce() -> R<T> + Send + 'static) -> R<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| Echec { code: "interne".into(), message: e.to_string() })?
}

#[tauri::command]
pub fn compte_etat(e: State<EtatApp>) -> R<EtatCompte> {
    Ok(compte(&e)?.etat())
}

/// « Relier mon compte » : code affiché, page d'accord ouverte dans le navigateur, interrogation en arrière-plan.
#[tauri::command]
pub async fn compte_relier(app: AppHandle) -> R<EtatCompte> {
    let c = compte(&app.state::<EtatApp>())?;
    bloquant(move || c.demarrer_appairage().map_err(|message| Echec { code: "appairage".into(), message })).await
}

#[tauri::command]
pub fn compte_annuler(e: State<EtatApp>) -> R<EtatCompte> {
    Ok(compte(&e)?.annuler_appairage())
}

/// « Se déconnecter » : clé révoquée sur le site, effacée ici.
#[tauri::command]
pub async fn compte_deconnecter(app: AppHandle) -> R<EtatCompte> {
    let c = compte(&app.state::<EtatApp>())?;
    bloquant(move || Ok(c.deconnecter())).await
}
