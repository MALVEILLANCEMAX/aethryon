//! Fenêtre du setup (Tauri 2, WebView2) : 360 × 440 pour tous les modes, sans cadre, fond obsidienne dès le premier
//! pixel, montrée seulement après le premier rendu de l'interface. Instance unique. Les opérations longues tournent
//! hors du fil de l'interface (pilote.rs) et envoient leur avancement réel (événement « avancement »).
//! NON TESTÉ SOUS WINDOWS.

use crate::{charger, dwm, environnement, Arguments};
use aethryon_setup_moteur::automatique::{self, Suite};
use aethryon_setup_moteur::charge::Charge;
use aethryon_setup_moteur::desinstallation;
use aethryon_setup_moteur::detection::{self, Detection};
use aethryon_setup_moteur::journal::Journal;
use aethryon_setup_moteur::operations::{Avancement, Operation};
use aethryon_setup_moteur::plateforme::Environnement;
use aethryon_setup_moteur::session::{self, EtatInitial};
use aethryon_setup_moteur::Options;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::webview::{PageLoadEvent, PageLoadPayload};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::DialogExt;

#[derive(Clone)]
pub struct Etat {
    pub env: Environnement,
    charge: Arc<Result<Charge, String>>,
    pub amorce: Option<PathBuf>,
    pub demande: String,
    /// Processus d'AETHRYON Desktop qui se ferme (`--attendre`).
    pub attendre: Option<u32>,
    pub journal: Journal,
    pub annuler: Arc<AtomicBool>,
    pub occupe: Arc<AtomicBool>,
    manuel: Arc<Mutex<Option<PathBuf>>>,
    montree: Arc<AtomicBool>,
    /// L'application, une fois démarrée (les opérations peuvent commencer avant elle).
    pub app: Arc<OnceLock<AppHandle>>,
    /// La page a fait son premier rendu : elle montre l'avancement et les échecs.
    pub page: Arc<AtomicBool>,
    pub avancement: Arc<Mutex<Option<Avancement>>>,
    /// AETHRYON Desktop était ouvert : à rouvrir avant de se fermer.
    pub rouvrir: Arc<AtomicBool>,
    /// Le setup est déjà en train de se fermer.
    pub depart: Arc<AtomicBool>,
}

impl Etat {
    pub fn charge(&self) -> Result<&Charge, String> {
        self.charge.as_ref().as_ref().map_err(|e| e.clone())
    }
}

fn montrer(w: &WebviewWindow, e: &Etat) {
    if e.montree.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Ok(h) = w.hwnd() {
        for l in dwm::appliquer(h.0 as isize, dwm::FOND) {
            e.journal.info(&l);
        }
    }
    let _ = w.show();
    let _ = w.set_focus();
}

/// Montre la fenêtre dans `delai`, si la page ne l'a pas fait elle-même (`pret`).
fn filet(w: &WebviewWindow, e: &Etat, delai: Duration) {
    let (w, e) = (w.clone(), e.clone());
    std::thread::spawn(move || {
        std::thread::sleep(delai);
        if !e.montree.load(Ordering::SeqCst) {
            e.journal.avert("Premier rendu de la page non signalé : fenêtre montrée quand même");
            let w2 = w.clone();
            let _ = w.run_on_main_thread(move || montrer(&w2, &e));
        }
    });
}

#[tauri::command]
fn etat_initial(e: State<'_, Etat>) -> Result<EtatInitial, String> {
    let c = e.charge()?;
    let manuel = e.manuel.lock().map(|m| m.clone()).unwrap_or(None);
    let mut etat = session::etat_initial(&e.env, c, &e.demande, manuel.as_deref(), e.journal.chemin().map(|p| p.display().to_string()));
    etat.avancement = e.avancement.lock().ok().and_then(|a| a.clone());
    Ok(etat)
}

#[tauri::command]
fn detecter(e: State<'_, Etat>, exe_manuel: Option<String>) -> Result<Detection, String> {
    let c = e.charge()?;
    let m = exe_manuel.map(PathBuf::from);
    if let Ok(mut x) = e.manuel.lock() {
        *x = m.clone();
    }
    Ok(detection::detecter(&e.env, &c.manifeste.extension.hote_ppro, m.as_deref()))
}

#[tauri::command]
async fn choisir_dossier(app: AppHandle) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Dossier des médias AETHRYON").blocking_pick_folder().and_then(|f| f.into_path().ok()).map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
async fn choisir_premiere(app: AppHandle) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Dossier qui contient Adobe Premiere Pro.exe").blocking_pick_folder().and_then(|f| f.into_path().ok()).map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
fn espace_libre(e: State<'_, Etat>, chemin: String) -> Option<u64> {
    // Le dossier n'existe peut-être pas encore : on mesure le premier parent existant.
    let mut p = PathBuf::from(chemin);
    loop {
        if p.exists() {
            return e.env.systeme.espace_libre(&p);
        }
        if !p.pop() {
            return None;
        }
    }
}

#[tauri::command]
async fn lancer(e: State<'_, Etat>, operation: String, options: Options) -> Result<Avancement, String> {
    let e = e.inner().clone();
    let op = match operation.as_str() {
        "reparer" => Operation::Reparer,
        "mettreAJour" => Operation::MettreAJour,
        _ => Operation::Installer,
    };
    tauri::async_runtime::spawn_blocking(move || e.mener(op, options)).await.map_err(|x| x.to_string())?
}

#[tauri::command]
fn annuler(e: State<'_, Etat>) {
    e.journal.avert("Annulation demandée par l'utilisateur");
    e.annuler.store(true, Ordering::SeqCst);
}

#[tauri::command]
fn inventaire_medias(e: State<'_, Etat>, chemin: String) -> (u64, u64) {
    desinstallation::inventaire_medias(e.env.fs.as_ref(), Path::new(&chemin))
}

#[tauri::command]
async fn desinstaller(app: AppHandle, e: State<'_, Etat>, garder_medias: bool, garder_navigateur: bool) -> Result<Avancement, String> {
    let e = e.inner().clone();
    if e.occupe.swap(true, Ordering::SeqCst) {
        return Err("Une opération est déjà en cours.".into());
    }
    e.rouvrir.store(false, Ordering::SeqCst); // Même s'il en reste quelque chose, on ne rouvre pas ce qui est retiré.
    tauri::async_runtime::spawn_blocking(move || {
        let av = desinstallation::desinstaller(&e.env, garder_medias, garder_navigateur, &e.journal, &mut |a| {
            let _ = app.emit("avancement", a);
        });
        e.occupe.store(false, Ordering::SeqCst);
        av
    })
    .await
    .map_err(|x| x.to_string())
}

#[tauri::command]
async fn ouvrir(e: State<'_, Etat>, quoi: String) -> Result<(), String> {
    let explorer = |p: &Path| e.env.systeme.lancer(Path::new("explorer.exe"), &[p.display().to_string()]);
    match quoi.as_str() {
        "premiere" => {
            let c = e.charge()?;
            let d = detection::detecter(&e.env, &c.manifeste.extension.hote_ppro, None);
            let p = d.principale.ok_or("Premiere Pro n'a pas été trouvé.")?;
            e.env.systeme.lancer(Path::new(&p.exe), &[])
        }
        // Le setup se ferme ensuite, quand la fenêtre d'AETHRYON est là.
        "aethryon" => e.ouvrir_aethryon(None),
        "journal" => {
            let j = e.journal.chemin().cloned().unwrap_or_else(|| e.env.emplacements.journaux());
            e.env.systeme.lancer(Path::new("notepad.exe"), &[j.display().to_string()])
        }
        "navigateur" => {
            let d = aethryon_setup_moteur::navigateur::dossier(&e.env);
            if !e.env.fs.est_dossier(&d) {
                return Err("L'extension navigateur n'est pas dans son dossier.".into());
            }
            explorer(&d)
        }
        "medias" => {
            let c = e.env.emplacements.dossier_medias_par_defaut();
            let d = aethryon_setup_moteur::config_desktop::dossier_medias_actuel(&e.env).map(PathBuf::from).unwrap_or(c);
            explorer(&d)
        }
        _ => Err("Ouverture inconnue.".into()),
    }
}

#[tauri::command]
fn fenetre(w: WebviewWindow, e: State<'_, Etat>, action: String) {
    match action.as_str() {
        "reduire" => {
            let _ = w.minimize();
        }
        "fermer" => e.fermer(),
        _ => {}
    }
}

#[tauri::command]
fn pret(w: WebviewWindow, e: State<'_, Etat>) {
    montrer(&w, e.inner());
    e.page.store(true, Ordering::SeqCst);
}

/// Crée la fenêtre (cachée) et la place : au même endroit que la petite fenêtre d'AETHRYON Desktop (`--position`),
/// sinon au centre.
fn creer_fenetre(app: &tauri::App, args: &Arguments, e: &Etat) -> Result<WebviewWindow, String> {
    tauri::webview_version().map_err(|e| format!("WebView2 absent ({e})"))?;
    let config = app.config().app.windows.first().ok_or("fenêtre absente de la configuration")?;
    // Page chargée : elle annonce son premier rendu, sauf si le moteur web suspend les images d'une fenêtre cachée.
    let etat = e.clone();
    let chargee = move |w: WebviewWindow, page: PageLoadPayload<'_>| {
        if page.event() == PageLoadEvent::Finished {
            filet(&w, &etat, Duration::from_millis(300));
        }
    };
    let w = WebviewWindowBuilder::from_config(app.handle(), config).and_then(|b| b.on_page_load(chargee).build()).map_err(|e| e.to_string())?;
    let ecrans: Vec<_> = w.available_monitors().unwrap_or_default().iter().map(|m| (m.position().x, m.position().y, m.size().width, m.size().height)).collect();
    if let Some((x, y)) = args.valeur("--position").and_then(|p| automatique::position(&p, &ecrans)) {
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
    if args.a("--animations-reduites") {
        let _ = w.eval("document.documentElement.dataset.motion='reduced'");
    }
    Ok(w)
}

pub fn demarrer(args: Arguments) {
    let env = environnement();
    let journal = Journal::fichier(env.fs.clone(), env.emplacements.journaux());
    let charge = charger(&args).map(|(c, _)| c);
    let demande = args.demande();
    journal.info(&format!(
        "=== AETHRYON Setup (interface) : demande « {demande} », charge {}",
        charge.as_ref().map(|c| c.manifeste.version.clone()).unwrap_or_else(|e| format!("ILLISIBLE ({e})"))
    ));
    {
        let j = journal.clone();
        std::panic::set_hook(Box::new(move |p| j.erreur(&format!("Arrêt inattendu : {p}"))));
    }
    let suite = charge.as_ref().map(|c| automatique::suite(&env, &c.manifeste.version)).unwrap_or(Suite::Accueil);
    let etat = Etat {
        rouvrir: Arc::new(AtomicBool::new(demande == "mettreAJour" || args.a("--relancer"))),
        env,
        charge: Arc::new(charge),
        amorce: args.valeur("--amorce").map(PathBuf::from),
        demande: demande.into(),
        attendre: args.attendre(),
        journal,
        annuler: Arc::default(),
        occupe: Arc::default(),
        manuel: Arc::default(),
        montree: Arc::default(),
        app: Arc::default(),
        page: Arc::default(),
        avancement: Arc::default(),
        depart: Arc::default(),
    };
    // `--mettre-a-jour` ne dépend pas de l'interface : l'opération est lancée d'ici, avant elle.
    let seul = demande == "mettreAJour" && suite != Suite::Accueil;
    match suite {
        Suite::Faire(operation) if seul => etat.mener_automatiquement(operation),
        Suite::Rouvrir if seul => {
            etat.journal.info("Version en place plus récente que ce setup : rien n'est remplacé.");
            etat.partir(0);
        }
        _ => {}
    }
    let e = etat.clone();
    let resultat = tauri::Builder::default()
        // Instance unique (premier greffon) : un second lancement ramène la fenêtre ouverte au premier plan.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(etat.clone())
        .setup(move |app| {
            let _ = e.app.set(app.handle().clone());
            let w = match creer_fenetre(app, &args, &e) {
                Ok(w) => w,
                Err(x) if seul => {
                    e.journal.avert(&format!("Mise à jour sans fenêtre : {x}"));
                    return Ok(());
                }
                Err(x) => {
                    e.journal.erreur(&format!("Interface impossible à ouvrir ({x})."));
                    std::process::exit(4);
                }
            };
            filet(&w, &e, Duration::from_secs(4)); // Page jamais chargée.
            Ok(())
        })
        // Alt+F4 : même chemin que la croix dessinée par la page.
        .on_window_event(|w, evenement| {
            if let WindowEvent::CloseRequested { api, .. } = evenement {
                api.prevent_close();
                w.state::<Etat>().fermer();
            }
        })
        .invoke_handler(tauri::generate_handler![
            etat_initial,
            detecter,
            choisir_dossier,
            choisir_premiere,
            espace_libre,
            lancer,
            annuler,
            inventaire_medias,
            desinstaller,
            ouvrir,
            fenetre,
            pret
        ])
        .run(tauri::generate_context!());
    if let Err(e) = resultat {
        etat.journal.erreur(&format!("Interface impossible à ouvrir ({e})."));
        while seul {
            std::thread::park(); // La mise à jour continue sans fenêtre ; elle ferme le processus elle-même.
        }
        std::process::exit(4);
    }
}
