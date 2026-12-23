//! Moteur PC et historique des conversions (3.0) : état et installation du moteur (événement `moteur`, même forme que
//! `moteur_etat`), « Coller un lien » par ce PC ou par le serveur, transferts relus seuls pendant une conversion, fichier
//! d'une conversion ouvert, historique. Tout le travail est dans le noyau (`aethryon_noyau::moteur`, `service`) :
//! l'interface désigne une conversion par son identifiant, jamais par un chemin. NON TESTÉ SOUS WINDOWS.

use crate::appli::EtatApp;
use aethryon_noyau::conversion::{self, Demande, Echec};
use aethryon_noyau::moteur::{outils, EtatMoteur, MoteurPc, Source};
use aethryon_noyau::service::{EtatTransferts, Par, Service};
use aethryon_noyau::transferts::Transfert;
use tauri::{AppHandle, Emitter, State};

/// Pose le moteur PC : outils dans `outils\` à côté de l'exécutable ; yt-dlp s'installe seul, en arrière-plan.
pub fn demarrer(app: &AppHandle, s: &Service) {
    let app = app.clone();
    s.installer_moteur(outils::dossier(s.exe()), Source::production(), Box::new(move |e| {
        let _ = app.emit("moteur", e);
    }));
}

fn moteur<'a>(e: &'a State<EtatApp>) -> Result<&'a MoteurPc, String> {
    e.service()?.moteur().ok_or_else(|| "Service AETHRYON pas encore démarré.".into())
}

#[tauri::command]
pub fn moteur_etat(e: State<EtatApp>) -> Result<EtatMoteur, String> {
    Ok(moteur(&e)?.etat())
}

/// Installe, répare ou met à jour, en arrière-plan (événement `moteur`). Sans effet si c'est déjà en cours.
#[tauri::command]
pub fn moteur_installer(e: State<EtatApp>) -> Result<(), String> {
    moteur(&e)?.installer();
    Ok(())
}

/// « Coller un lien » : le transfert initial est rendu tout de suite, l'avancement réel arrive par les avis
/// « transferts ». `par` : `auto` (défaut) ou `pc`, ce PC, sans compte ni quota ; `serveur`, le compte relié. Jamais l'un à
/// la place de l'autre.
#[tauri::command]
pub fn convertir_lien(e: State<EtatApp>, url: String, format: String, par: Option<String>) -> Result<Transfert, Echec> {
    let ko = |code: &str, message: &str| Echec { code: code.into(), message: message.into() };
    if format != "mp4" && format != "mp3" {
        return Err(ko("format", "Format refusé : MP4 ou MP3."));
    }
    let par = match par.as_deref().unwrap_or("auto") {
        "auto" | "pc" => Par::Pc,
        "serveur" => Par::Serveur,
        _ => return Err(ko("interne", "Moteur inconnu.")),
    };
    let url = url.chars().take(conversion::URL_MAX + 1).collect();
    let d = Demande { id: conversion::id_desktop(), url, format, extrait: None, titre: None, origine: "desktop".into(), premiere: false };
    e.service().map_err(|m| ko("demarrage", &m))?.convertir(d, par)
}

#[tauri::command]
pub fn transferts_etat(e: State<EtatApp>) -> Result<EtatTransferts, String> {
    Ok(e.service()?.etat_transferts())
}

/// Fichier d'une conversion terminée : `ouvrir` ou `explorateur`.
#[tauri::command]
pub fn transfert_ouvrir(e: State<EtatApp>, id: String, action: String) -> Result<(), String> {
    e.service()?.ouvrir_transfert(&id, &action)
}

/// Oublie une conversion (son lien et sa miniature) ; jamais le fichier converti.
#[tauri::command]
pub fn historique_retirer(e: State<EtatApp>, id: String) -> Result<(), String> {
    e.service()?.historique_retirer(&id)
}

/// Oublie toutes les conversions terminées. Rend leur nombre.
#[tauri::command(async)]
pub fn historique_effacer(e: State<'_, EtatApp>) -> Result<usize, String> {
    Ok(e.service()?.historique_effacer())
}
