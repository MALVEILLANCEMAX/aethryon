//! Commandes appelées par l'interface React (`invoke`). Les médias sont désignés par leur identifiant d'index ;
//! l'interface ne fournit jamais un chemin à ouvrir ou à afficher. NON TESTÉ SOUS WINDOWS.

use crate::appli::{self, EtatApp};
use aethryon_noyau::bibliotheque::{AAnalyser, AnalyseWeb};
use aethryon_noyau::config::Config;
use aethryon_noyau::flux::{self, Bilan, Classement, Origine};
use aethryon_noyau::service::{Envoi, Instantane};
use aethryon_noyau::noms;
use base64::Engine;
use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

type R<T> = Result<T, String>;

#[tauri::command]
pub fn etat(e: State<EtatApp>) -> R<Instantane> {
    Ok(e.service()?.instantane())
}

/// L'interface est dessinée, ou l'écran de démarrage est montré (src/lib/demarrage.ts) : on montre la fenêtre, dès que
/// la petite fenêtre de mise à jour a fini (sauf lancement en arrière-plan au démarrage de Windows).
#[tauri::command]
pub fn fenetre_prete(app: AppHandle, e: State<EtatApp>) {
    crate::maj::principale_prete(&app, !e.arriere_plan);
    // Menu dessiné de la zone de notification : créé une fois, plus tard, sur un fil à part (zone.rs).
    crate::zone::prechauffer(&app);
}

/// Égide : fond natif de la fenêtre principale = fond (« canvas ») du thème appliqué, pour qu'un agrandissement ou un
/// redimensionnement ne montre jamais une bande d'une autre couleur avant que WebView2 repeigne. Seulement une couleur
/// `#RRGGBB` (la préférence elle-même reste dans le stockage local de WebView2, lue par theme-boot.js).
#[tauri::command]
pub fn fenetre_fond(app: AppHandle, couleur: String) -> R<()> {
    let c = aethryon_noyau::config::couleur_hex(&couleur).ok_or("couleur refusée")?;
    let w = app.get_webview_window("main").ok_or("fenêtre absente")?;
    w.set_background_color(Some(tauri::window::Color(c[0], c[1], c[2], 255))).map_err(|e| e.to_string())
}

/// Boutons de légende dessinés : `reduire`, `agrandir` (bascule), `fermer` (réduit dans la zone de notification).
#[tauri::command]
pub fn fenetre(app: AppHandle, action: String) -> R<()> {
    let w = app.get_webview_window("main").ok_or("fenêtre absente")?;
    match action.as_str() {
        "reduire" => w.minimize().map_err(|e| e.to_string()),
        "agrandir" => {
            if w.is_maximized().unwrap_or(false) {
                w.unmaximize().map_err(|e| e.to_string())
            } else {
                w.maximize().map_err(|e| e.to_string())
            }
        }
        "fermer" => w.close().map_err(|e| e.to_string()),
        _ => Err("action inconnue".into()),
    }
}

#[tauri::command]
pub fn config_modifier(e: State<EtatApp>, modif: Value) -> R<Config> {
    e.service()?.modifier_config(&modif)
}

#[tauri::command]
pub async fn choisir_dossier(app: AppHandle, titre: String) -> Option<String> {
    app.dialog().file().set_title(titre).blocking_pick_folder().and_then(|f| f.into_path().ok()).map(|p| p.to_string_lossy().into_owned())
}

/// Sélecteur de fichiers de Windows. Les chemins choisis sont notés comme « remis par le système » : `importer_fichiers`
/// les accepte ensuite (comme ceux d'un dépôt sur la fenêtre).
#[tauri::command]
pub async fn choisir_fichiers(app: AppHandle) -> Vec<String> {
    let v: Vec<String> = app
        .dialog()
        .file()
        .set_title("Ajouter des médias à AETHRYON")
        .add_filter("Médias", &["mp4", "mov", "m4v", "webm", "mkv", "mp3", "wav", "m4a", "aac", "png", "jpg", "jpeg", "gif"])
        .blocking_pick_files()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    app.state::<EtatApp>().accorder(Origine::Selecteur, &v);
    v
}

#[tauri::command]
pub fn media_action(e: State<EtatApp>, id: String, action: String) -> R<()> {
    if !noms::est_id_valide(&id) {
        return Err("Identifiant invalide.".into());
    }
    e.service()?.action_media(&id, &action)
}

#[tauri::command]
pub fn importer(e: State<EtatApp>, ids: Vec<String>, chutier: Option<String>) -> R<String> {
    e.service()?.importer(&ids, chutier.as_deref())
}

#[tauri::command]
pub fn a_analyser(e: State<EtatApp>, max: usize) -> R<Vec<AAnalyser>> {
    Ok(e.service()?.a_analyser(max.min(16)))
}

#[tauri::command]
pub fn analyse_enregistrer(e: State<EtatApp>, id: String, analyse: AnalyseWeb, jpeg: Option<String>) -> R<()> {
    let octets = match jpeg {
        Some(b) => {
            let b = b.strip_prefix("data:image/jpeg;base64,").unwrap_or(&b);
            Some(base64::engine::general_purpose::STANDARD.decode(b).map_err(|_| "Miniature mal encodée.")?)
        }
        None => None,
    };
    e.service()?.enregistrer_analyse(&id, &analyse, octets.as_deref())
}

#[tauri::command]
pub fn ajouter_fichiers(e: State<EtatApp>, chemins: Vec<String>) -> R<Vec<String>> {
    e.service()?.ajouter_fichiers(&chemins)
}

#[tauri::command]
pub fn dossier_ajouter(app: AppHandle, e: State<EtatApp>, chemin: String) -> R<()> {
    e.service()?.ajouter_dossier(&chemin)?;
    appli::autoriser_dossiers(&app);
    Ok(())
}

#[tauri::command]
pub fn dossier_retirer(e: State<EtatApp>, chemin: String) -> R<()> {
    e.service()?.retirer_dossier(&chemin)
}

/// Nocturne : annuler, mettre en pause ou reprendre une conversion que CE Desktop reçoit (écran Transferts).
#[tauri::command]
pub fn transfert_piloter(e: State<EtatApp>, id: String, action: String) -> R<()> {
    e.service()?.piloter_transfert(&id, &action)
}

#[tauri::command]
pub fn redetecter(e: State<EtatApp>) -> R<()> {
    e.service()?.redetecter();
    Ok(())
}

/// « Ouvrir Premiere Pro » : lance l'exe détecté (côté Desktop, ce qui est permis ; le panneau, lui, ne lance rien).
#[tauri::command]
pub fn ouvrir_premiere(e: State<EtatApp>) -> R<()> {
    let s = e.service()?;
    let exe = s.instantane().premiere.principale.map(|i| i.exe).ok_or("Premiere Pro n'a pas été détecté sur ce PC.")?;
    s.plateforme().lancer(Path::new(&exe), &[])
}

/// `journaux`, `medias` ou `racine` : seulement ces dossiers connus.
#[tauri::command]
pub fn ouvrir_dossier(e: State<EtatApp>, quoi: String) -> R<()> {
    let s = e.service()?;
    let d = match quoi.as_str() {
        "journaux" => s.emplacements().journaux(),
        "medias" => s.dossier_reception()?.dossier,
        "racine" => s.emplacements().racine.clone(),
        _ => return Err("Dossier inconnu.".into()),
    };
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    s.plateforme().ouvrir(&d)
}

#[tauri::command]
pub async fn rapport_exporter(app: AppHandle) -> R<Option<String>> {
    let e = app.state::<EtatApp>();
    let s = e.service()?.clone();
    let Some(f) = app.dialog().file().set_title("Exporter un rapport AETHRYON").set_file_name("rapport-AETHRYON.txt").add_filter("Texte", &["txt"]).blocking_save_file() else {
        return Ok(None);
    };
    let p = f.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&p, s.rapport()).map_err(|e| format!("Rapport non écrit ({}).", e.kind()))?;
    Ok(Some(p.to_string_lossy().into_owned()))
}

/// « Désinstaller » : la copie d'AETHRYON Setup gardée à côté de l'application demande quoi garder, puis retire tout.
#[tauri::command]
pub fn lancer_desinstalleur(e: State<EtatApp>) -> R<()> {
    crate::maj::ceder_le_premier_plan();
    let s = e.service()?;
    let setup = s.exe().with_file_name("AETHRYON-Setup.exe");
    if !setup.is_file() {
        return Err("L'installateur n'est plus là. Passe par Windows : Paramètres, Applications installées, AETHRYON.".into());
    }
    s.plateforme().lancer(&setup, &["--desinstaller".into()])
}

// ---- Flux : glisser-déposer (« Flow ») -----------------------------------------------------------------------------

static JETONS: AtomicU64 = AtomicU64::new(1);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlisserDemarre {
    pub jeton: String,
    /// Chemins glissés, tels que résolus par le cœur (l'interface les reconnaît dans l'événement de survol).
    pub chemins: Vec<String>,
}

/// Glisser natif de médias de la bibliothèque vers une autre application (Premiere Pro, Explorateur) : l'interface
/// donne des IDENTIFIANTS ; le cœur résout et valide les chemins. Répond quand `DoDragDrop` a démarré ; la fin arrive
/// par l'événement `flux-glisser-fin` (jeton, déposé / annulé / erreur, effet, cible). Windows seulement.
#[tauri::command]
pub async fn glisser_medias(app: AppHandle, ids: Vec<String>) -> R<GlisserDemarre> {
    let e = app.state::<EtatApp>();
    let s = e.service()?.clone();
    // Médias d'index.json : règles du Flux ; médias de l'index (scan) : chemins relus dans l'index, fichiers présents.
    let medias = match s.chemins_pour_glisser(&ids) {
        Ok(m) => m,
        Err(refus) => {
            let Some(ix) = e.index.get() else { return Err(refus) };
            let connus: std::collections::HashSet<String> = s.medias().into_iter().map(|m| m.id).collect();
            let mut v = Vec::new();
            for id in &ids {
                if connus.contains(id) {
                    v.extend(s.chemins_pour_glisser(std::slice::from_ref(id))?);
                } else {
                    v.push((id.clone(), ix.chemin_media(id).map_err(|_| refus.clone())?));
                }
            }
            v
        }
    };
    let miniature = medias.first().map(|(id, _)| s.emplacements().miniature(id)).filter(|p| p.is_file());
    let jeton = format!("g{}-{}", std::process::id(), JETONS.fetch_add(1, Ordering::SeqCst));
    let chemins: Vec<PathBuf> = medias.into_iter().map(|(_, p)| p).collect();
    let textes: Vec<String> = chemins.iter().map(|p| p.to_string_lossy().into_owned()).collect();
    let rx = crate::glisser::demarrer(crate::glisser::Demande { jeton: jeton.clone(), chemins, miniature })?;
    let r = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(4))).await.map_err(|e| e.to_string())?;
    match r {
        Ok(Ok(())) => Ok(GlisserDemarre { jeton, chemins: textes }),
        Ok(Err(m)) => Err(m),
        Err(_) => {
            crate::glisser::abandonner();
            Err("Le glisser n'a pas pu démarrer : réessaie.".into())
        }
    }
}

/// Arrête le glisser natif en cours (comme Échap). Vrai si un glisser était en cours.
#[tauri::command]
pub fn glisser_annuler() -> bool {
    crate::glisser::annuler()
}

/// Classe ce qui survole la fenêtre ou y est déposé : médias de l'index (identifiants), fichiers externes
/// importables, dossiers, refus motivés. Seuls les chemins remis par le système (survol, dépôt, sélecteur) sont examinés.
#[tauri::command]
pub async fn flux_classer(app: AppHandle, chemins: Vec<String>) -> R<Classement> {
    let e = app.state::<EtatApp>();
    let s = e.service()?.clone();
    let autorises = e.chemins_accordes(&chemins, false);
    tauri::async_runtime::spawn_blocking(move || s.classer_chemins(&chemins, &|c| autorises.contains(&noms::normaliser_pour_id(c)))).await.map_err(|e| e.to_string())
}

/// Importe des fichiers externes DÉPOSÉS sur la fenêtre (ou choisis dans le sélecteur) : copie atomique dans le
/// dossier des médias, sans doublon. `lot` (choisi par l'interface) corrèle les avis `flux-import` ; le bilan arrive
/// en réponse et par l'événement `flux-import-fin`.
#[tauri::command]
pub async fn importer_fichiers(app: AppHandle, lot: String, chemins: Vec<String>) -> R<Bilan> {
    if !flux::lot_valide(&lot) {
        return Err("Identifiant de lot refusé.".into());
    }
    let e = app.state::<EtatApp>();
    let s = e.service()?.clone();
    let autorises = e.chemins_accordes(&chemins, true);
    let annule = Arc::new(AtomicBool::new(false));
    {
        let mut l = e.imports.lock().map_err(|_| "verrou")?;
        if l.contains_key(&lot) {
            return Err("Ce lot est déjà en cours.".into());
        }
        l.insert(lot.clone(), annule.clone());
    }
    let (a, l2) = (app.clone(), lot.clone());
    let r = tauri::async_runtime::spawn_blocking(move || {
        s.importer_fichiers(&l2, &chemins, &|c| autorises.contains(&noms::normaliser_pour_id(c)), &annule, &mut |p| {
            let _ = a.emit("flux-import", p);
        })
    })
    .await;
    if let Ok(mut l) = e.imports.lock() {
        l.remove(&lot);
    }
    let b = r.map_err(|e| e.to_string())?;
    let _ = app.emit("flux-import-fin", &b);
    Ok(b)
}

/// Annule un import de fichiers en cours (le fichier en copie est abandonné, son `.part` retiré).
#[tauri::command]
pub fn importer_annuler(e: State<EtatApp>, lot: String) -> bool {
    e.imports.lock().ok().and_then(|l| l.get(&lot).map(|a| a.store(true, Ordering::SeqCst))).is_some()
}

/// « Envoyer vers Premiere » : commande `importer` déposée pour le panneau (contrat §5) SEULEMENT si le panneau bat
/// (moins de 15 s) ; sinon rien n'est envoyé et la réponse le dit (`non-connecte`). Le résultat réel du panneau arrive
/// par `resultat-commande` (`ok`, `message`, `expire`).
#[tauri::command]
pub fn envoyer_vers_premiere(e: State<EtatApp>, ids: Vec<String>, chutier: Option<String>) -> R<Envoi> {
    e.service()?.envoyer_vers_premiere(&ids, chutier.as_deref())
}
