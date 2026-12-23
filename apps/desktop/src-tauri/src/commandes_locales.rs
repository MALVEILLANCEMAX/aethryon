//! Commandes propres à ce PC (3.0) : profil local, dossiers proposés, presse-papiers, pages du site. L'interface n'envoie
//! jamais une adresse ni un chemin à ouvrir.

use crate::appli::EtatApp;
use aethryon_noyau::compte::BASE_PRODUCTION;
use aethryon_noyau::dossier::{self, Propose};
use aethryon_noyau::profil::{self, Profil};
use std::path::Path;
use tauri::{AppHandle, Manager, State};

type R<T> = Result<T, String>;

#[tauri::command]
pub fn profil_etat(e: State<EtatApp>) -> R<Profil> {
    Ok(profil::lire(e.service()?.emplacements()))
}

/// `null` : inchangé ; nom vide : retiré.
#[tauri::command]
pub async fn profil_enregistrer(app: AppHandle, nom: Option<String>, image: Option<String>) -> R<Profil> {
    let s = app.state::<EtatApp>().service()?.clone();
    tauri::async_runtime::spawn_blocking(move || profil::enregistrer(s.emplacements(), nom.as_deref(), image.as_deref())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn profil_image_retirer(e: State<EtatApp>) -> R<Profil> {
    profil::retirer_image(e.service()?.emplacements())
}

/// Écriture réellement essayée dans chacun : sur un fil à part (un lecteur réseau peut répondre lentement).
#[tauri::command]
pub async fn dossiers_proposes(app: AppHandle) -> R<Vec<Propose>> {
    let s = app.state::<EtatApp>().service()?.clone();
    tauri::async_runtime::spawn_blocking(move || dossier::proposer(s.plateforme(), &s.config().dossier_medias)).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn presse_papiers(e: State<EtatApp>) -> R<String> {
    e.service()?.plateforme().presse_papiers()
}

/// Pages du site que l'interface peut ouvrir, dans le navigateur.
#[tauri::command]
pub fn ouvrir_site(e: State<EtatApp>, page: String) -> R<()> {
    let chemin = match page.as_str() {
        "extension" => "installer",
        "aide" => "aide",
        "compte" => "dashboard/compte",
        _ => return Err("page inconnue".into()),
    };
    e.service()?.plateforme().ouvrir(Path::new(&format!("{BASE_PRODUCTION}/{chemin}")))
}
