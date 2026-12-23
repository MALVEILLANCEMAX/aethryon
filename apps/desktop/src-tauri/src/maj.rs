//! Mise à jour d'AETHRYON Desktop, comme sur Discord. Une petite fenêtre `maj` (360 × 440, maj.html, src/maj/) :
//!  - s'ouvre la première au démarrage et cherche une mise à jour (2,5 s au plus) pendant que la fenêtre principale se
//!    charge derrière elle, cachée. Rien de nouveau, ou hors ligne : la principale prend sa place, sans un mot ;
//!  - version trouvée : elle télécharge, vérifie, puis AETHRYON Setup (`--mettre-a-jour`) remplace l'application et la
//!    rouvre (`--apres-maj`). Elle reste là jusqu'à ce que la fenêtre du setup la recouvre : jamais d'écran vide ;
//!  - application ouverte : recherche discrète toutes les 4 h ; l'interface propose, un clic (`maj_installer`) fait tout.
//!
//! Démarrage `--arriere-plan` (avec Windows) : aucune fenêtre, seulement la recherche discrète.
//! Règles, téléchargement et garde-fou : noyau/src/maj_desktop.rs. Chaque changement d'état est diffusé à toutes les
//! fenêtres (événement `maj`, `EtatMaj`). NON TESTÉ SOUS WINDOWS (Wine n'a pas WebView2) : fenêtres, premier plan,
//! passage de relais.

use crate::appli;
use aethryon_noyau::chemins::Emplacements;
use aethryon_noyau::maj_desktop::{self as regles, Annonce, EtatMaj, Phase, Recherche, Source};
use aethryon_noyau::{journal, VERSION};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent};

pub const ETIQUETTE: &str = "maj";
const TAILLE: LogicalSize<f64> = LogicalSize::new(360.0, 440.0); // La même que celle du setup (tauri.conf.json).
/// Application ouverte : une recherche toutes les 4 h, la suivante plus tôt si le site n'a pas répondu.
const TOUTES_LES: Duration = Duration::from_secs(4 * 3600);
const APRES_UN_ECHEC: Duration = Duration::from_secs(15 * 60);
/// Une fenêtre qui ne fait que passer ressemble à un défaut : une fois montrée, la petite reste au moins ce temps.
const VUE_AU_MOINS: Duration = Duration::from_millis(600);
/// Échec au démarrage : le message reste affiché, puis AETHRYON s'ouvre quand même.
const MESSAGE: Duration = Duration::from_secs(4);
/// Attente de la fenêtre du setup avant de fermer AETHRYON sans elle (le setup, lui, attend cette fermeture 30 s).
const RELAIS: Duration = Duration::from_secs(15);
/// Attente de la fin de l'ancien AETHRYON (`--apres-maj`).
const ANCIEN: Duration = Duration::from_secs(10);

/// Qui occupe l'écran.
#[derive(Clone, Copy, PartialEq)]
enum Place {
    /// La petite fenêtre : recherche du démarrage, mise à jour, message. La principale attend.
    Petite,
    /// La petite fenêtre a fini ; elle reste le temps que la principale soit dessinée.
    Attente,
    /// La principale (ou aucune : zone de notification).
    Principale,
}

struct Suivi {
    etat: EtatMaj,
    place: Place,
    /// Mise à jour (ou réparation) en cours ; levé : abandonnée.
    en_cours: Option<Arc<AtomicBool>>,
    /// « Réessayer » relance une réparation, pas une mise à jour.
    reparation: bool,
    creee: bool,
    montree: Option<Instant>,
    /// La fenêtre principale est dessinée.
    prete: bool,
}

static SUIVI: LazyLock<Mutex<Suivi>> = LazyLock::new(|| {
    Mutex::new(Suivi { etat: EtatMaj::repos(VERSION), place: Place::Principale, en_cours: None, reparation: false, creee: false, montree: None, prete: false })
});

/// Jamais gardé pendant un appel à une fenêtre : le fil principal peut l'attendre lui aussi.
fn suivi() -> MutexGuard<'static, Suivi> {
    SUIVI.lock().unwrap_or_else(|e| e.into_inner())
}

fn garde_fou() -> Option<PathBuf> {
    Emplacements::depuis_environnement().map(|e| e.mise_a_jour_json())
}

/// Le service, qui l'ouvre d'habitude, démarre après.
fn ouvrir_journal() {
    if let Some(e) = Emplacements::depuis_environnement() {
        journal::initialiser(&e.journaux(), "desktop");
    }
}

/// Change l'état et le diffuse, sauf si la mise à jour qui le demande a été abandonnée entre-temps.
fn poser(app: &AppHandle, annule: Option<&AtomicBool>, etat: EtatMaj) {
    {
        let mut s = suivi();
        if annule.is_some_and(|a| a.load(Ordering::SeqCst)) {
            return;
        }
        s.etat = etat.clone();
    }
    let _ = app.emit("maj", etat);
}

// ---- Démarrage ------------------------------------------------------------------------------------------------------

/// Au tout début du démarrage, avant le service et la fenêtre principale. `chercher` : la petite fenêtre s'ouvre et
/// cherche ; sinon (arrière-plan, retour d'une mise à jour), recherche discrète une minute après.
pub fn demarrer(app: &AppHandle, chercher: bool) {
    ouvrir_journal();
    if let Some(f) = garde_fou() {
        regles::oublier_essai(&f, VERSION);
    }
    veiller(app.clone(), if chercher { TOUTES_LES } else { Duration::ZERO });
    if !chercher {
        return;
    }
    {
        let mut s = suivi();
        s.place = Place::Petite;
        s.etat.phase = Phase::Recherche;
    }
    let a = app.clone();
    std::thread::spawn(move || {
        let r = regles::rechercher_vite(Source::production(), VERSION, regles::RECHERCHE_AU_DEMARRAGE);
        suite_du_demarrage(&a, r);
    });
    ouvrir_petite(app);
}

fn suite_du_demarrage(app: &AppHandle, r: Result<Recherche, String>) {
    let r = match r {
        Ok(r) => r,
        Err(e) => {
            journal::info("maj", &format!("Recherche au démarrage sans réponse : {e}"));
            poser(app, None, EtatMaj::repos(VERSION));
            return liberer(app);
        }
    };
    let mut etat = EtatMaj::trouve(&r);
    let echouee = r.disponible && garde_fou().is_none_or(|f| regles::deja_essayee(&f, &r.annonce.version));
    if echouee {
        journal::avert("maj", &format!("La version {} n'a pas pu être installée : elle n'est plus lancée toute seule.", r.annonce.version));
        etat.message = Some("La dernière installation de cette version n'a pas abouti.".into());
    }
    let maintenant = r.disponible && !echouee && suivi().place == Place::Petite;
    poser(app, None, etat);
    if maintenant {
        installer(app, false, Some(r.annonce));
    } else {
        liberer(app);
    }
}

/// La fenêtre principale est dessinée (`fenetre_prete`). `montrer` : pas en arrière-plan ; elle paraît dès que la petite
/// a fini.
pub fn principale_prete(app: &AppHandle, montrer: bool) {
    let maintenant = {
        let mut s = suivi();
        !std::mem::replace(&mut s.prete, true) && s.place != Place::Petite
    };
    if montrer && maintenant {
        echanger(app);
    }
}

/// Filet de sécurité : si l'interface principale ne s'est pas signalée (erreur JavaScript), elle compte comme prête.
pub fn filet(app: &AppHandle) {
    prete_dans(app, Duration::from_secs(5));
}

/// Page principale chargée (fenetre.rs). L'interface se signale à sa première image d'animation, or un moteur web peut
/// n'en donner aucune à une fenêtre cachée (constaté avec WebKitGTK) : sans signal, on n'attend pas plus.
pub fn page_chargee(app: &AppHandle) {
    prete_dans(app, Duration::from_millis(500));
}

fn prete_dans(app: &AppHandle, delai: Duration) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(delai);
        let montrer = app.try_state::<appli::EtatApp>().is_some_and(|e| !e.arriere_plan);
        if montrer && !suivi().prete {
            journal::avert("appli", "Premier rendu de l'interface non signalé : fenêtre montrée quand même.");
            principale_prete(&app, true);
        }
    });
}

/// La petite fenêtre a fini : la principale prend sa place, dès qu'elle est dessinée.
fn liberer(app: &AppHandle) {
    let maintenant = {
        let mut s = suivi();
        s.place == Place::Petite && {
            s.place = Place::Attente;
            s.prete
        }
    };
    if maintenant {
        echanger(app);
    }
}

/// Montre la principale, puis ferme la petite, cachée derrière elle.
fn echanger(app: &AppHandle) {
    let vue = {
        let mut s = suivi();
        s.place = Place::Principale;
        s.montree
    };
    let app = app.clone();
    std::thread::spawn(move || {
        if let Some(t) = vue {
            std::thread::sleep(VUE_AU_MOINS.saturating_sub(t.elapsed()));
        }
        appli::montrer(&app);
        if suivi().place != Place::Principale {
            return; // Une mise à jour vient d'être demandée.
        }
        if let Some(w) = app.get_webview_window(ETIQUETTE) {
            std::thread::sleep(Duration::from_millis(120)); // La principale est peinte.
            let _ = w.destroy();
        }
        let mut s = suivi();
        s.creee = false;
        s.montree = None;
    });
}

// ---- Petite fenêtre -------------------------------------------------------------------------------------------------

/// Crée la petite fenêtre (montrée dès que sa page est chargée), ou la montre si elle existe déjà. Hors du démarrage,
/// jamais depuis le fil principal : la création d'une fenêtre WebView2 y bloque.
fn ouvrir_petite(app: &AppHandle) {
    if std::mem::replace(&mut suivi().creee, true) {
        return montrer_petite(app);
    }
    if let Err(e) = creer(app) {
        journal::avert("maj", &format!("Petite fenêtre non créée ({e}) : la fenêtre principale suit l'avancement."));
        suivi().creee = false;
    }
}

fn creer(app: &AppHandle) -> tauri::Result<()> {
    let mut b = WebviewWindowBuilder::new(app, ETIQUETTE, WebviewUrl::App("maj.html".into()))
        .title("AETHRYON")
        .inner_size(TAILLE.width, TAILLE.height)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .center()
        .visible(false)
        .disable_drag_drop_handler()
        .on_page_load(|w, page| {
            if page.event() == PageLoadEvent::Finished {
                montrer_petite(w.app_handle());
            }
        });
    // Même fond que la fenêtre principale (tauri.conf.json) : aucun éclair blanc avant la page.
    if let Some(fond) = app.config().app.windows.first().and_then(|c| c.background_color) {
        b = b.background_color(fond);
    }
    let w = b.build()?;
    // Demandée depuis l'application : au milieu de la fenêtre principale, sur le même écran.
    if let Some((x, y)) = app.get_webview_window("main").filter(|p| p.is_visible().unwrap_or(false)).and_then(|p| au_milieu(&p)) {
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
    #[cfg(windows)]
    if let Ok(h) = w.hwnd() {
        let h = h.0 as isize;
        app.run_on_main_thread(move || {
            crate::dwm::appliquer(h, crate::dwm::SANS_BORDURE);
        })?;
    }
    // Page muette : la fenêtre se montre quand même, tant qu'elle sert.
    let a = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(4));
        if suivi().montree.is_none() {
            montrer_petite(&a);
        }
    });
    Ok(())
}

fn au_milieu(grande: &WebviewWindow) -> Option<(i32, i32)> {
    let (p, g) = (grande.outer_position().ok()?, grande.outer_size().ok()?);
    let t = TAILLE.to_physical::<i32>(grande.scale_factor().ok()?);
    Some((p.x + (g.width as i32 - t.width) / 2, p.y + (g.height as i32 - t.height) / 2))
}

fn montrer_petite(app: &AppHandle) {
    let Some(w) = app.get_webview_window(ETIQUETTE) else { return };
    {
        let mut s = suivi();
        if s.place == Place::Principale {
            return;
        }
        s.montree.get_or_insert_with(Instant::now);
    }
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
    if let Some(p) = app.get_webview_window("main") {
        let _ = p.hide(); // Demandée depuis l'application : la petite fenêtre prend sa place.
    }
}

/// Vrai (et la petite fenêtre passe devant) tant qu'elle tient la place de la principale : icône de la zone de
/// notification, second lancement d'AETHRYON.
pub fn devant(app: &AppHandle) -> bool {
    let (place, montree) = {
        let s = suivi();
        (s.place, s.montree.is_some())
    };
    if place != Place::Principale && montree {
        montrer_petite(app);
    }
    place != Place::Principale
}

/// Alt+F4 sur la petite fenêtre : comme « Ouvrir AETHRYON ».
pub fn evenement(fenetre: &Window, ev: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = ev {
        api.prevent_close();
        maj_fermer(fenetre.app_handle().clone());
    }
}

// ---- Recherche discrète ---------------------------------------------------------------------------------------------

/// Pas d'une minute plutôt qu'un seul long sommeil : juste aussi après une mise en veille de Windows.
fn veiller(app: AppHandle, premiere: Duration) {
    std::thread::spawn(move || {
        let (mut depuis, mut attente) = (Instant::now(), premiere);
        for minute in 1u64.. {
            std::thread::sleep(Duration::from_secs(60));
            // Le setup d'une mise à jour réussie, fermé depuis, et les téléchargements coupés.
            if minute == 1 && suivi().en_cours.is_none() {
                regles::nettoyer(&regles::dossier_temporaire(), VERSION);
            }
            if depuis.elapsed() >= attente {
                attente = if rechercher_discretement(&app) { TOUTES_LES } else { APRES_UN_ECHEC };
                depuis = Instant::now();
            }
        }
    });
}

/// Rien ne bouge à l'écran tant qu'il n'y a rien de nouveau. Faux si le site n'a pas répondu.
fn rechercher_discretement(app: &AppHandle) -> bool {
    match regles::rechercher(&Source::production(), VERSION, regles::RECHERCHE) {
        Ok(r) => {
            let etat = EtatMaj::trouve(&r);
            let change = {
                let s = suivi();
                s.place == Place::Principale && s.en_cours.is_none() && s.etat.phase != Phase::Recherche && (s.etat.phase, &s.etat.version) != (etat.phase, &etat.version)
            };
            if change {
                poser(app, None, etat);
            }
            true
        }
        Err(e) => {
            journal::info("maj", &format!("Recherche sans réponse : {e}"));
            false
        }
    }
}

// ---- Mise à jour ----------------------------------------------------------------------------------------------------

/// Télécharge, vérifie, passe le relais au setup, sur un fil à part. Une seule à la fois. `reparation` : même si AETHRYON
/// est à jour. `connue` : annonce lue à l'instant, par la recherche du démarrage.
fn installer(app: &AppHandle, reparation: bool, connue: Option<Annonce>) {
    let annule = Arc::new(AtomicBool::new(false));
    let etat = {
        let mut s = suivi();
        if s.en_cours.is_some() {
            return;
        }
        s.en_cours = Some(annule.clone());
        s.reparation = reparation;
        s.place = Place::Petite;
        EtatMaj { phase: Phase::Telechargement, fait: 0, total: 0, message: None, ..s.etat.clone() }
    };
    let app = app.clone();
    std::thread::spawn(move || {
        poser(&app, Some(&*annule), etat);
        ouvrir_petite(&app);
        let au_demarrage = connue.is_some();
        if let Err(e) = mener(&app, reparation, connue, &annule) {
            echec(&app, &annule, e, au_demarrage);
        }
    });
}

fn mener(app: &AppHandle, reparation: bool, connue: Option<Annonce>, annule: &AtomicBool) -> Result<(), String> {
    let src = Source::production();
    let (a, nouvelle) = match connue {
        Some(a) => (a, true),
        None => regles::rechercher(&src, VERSION, regles::RECHERCHE).map(|r| (r.annonce, r.disponible))?,
    };
    if !nouvelle && !reparation {
        return Err("AETHRYON est déjà à jour.".into());
    }
    if !nouvelle && a.version != VERSION {
        return Err("Le setup du site est plus ancien que cet AETHRYON : il ne peut pas le réparer.".into());
    }
    journal::info("maj", &format!("{} avec le setup {}", if nouvelle { "Mise à jour" } else { "Réparation" }, a.fichier));
    // Réparation à version égale : aucune version n'est annoncée, ni notée par le garde-fou (passer_le_relais).
    let mut etat = EtatMaj {
        phase: Phase::Telechargement,
        version: nouvelle.then(|| a.version.clone()),
        notes: if nouvelle { a.notes.clone() } else { vec![] },
        total: a.taille,
        ..EtatMaj::repos(VERSION)
    };
    let copie = std::env::current_exe().ok().map(|e| e.with_file_name("AETHRYON-Setup.exe"));
    let mut dernier: Option<Instant> = None;
    let exe = regles::telecharger(&src, &a, copie.as_deref(), &regles::dossier_temporaire(), annule, &mut |phase, fait| {
        if phase == etat.phase && fait < a.taille && dernier.is_some_and(|d| d.elapsed() < Duration::from_millis(100)) {
            return;
        }
        dernier = Some(Instant::now());
        etat.phase = phase;
        etat.fait = fait;
        poser(app, Some(annule), etat.clone());
    })?;
    passer_le_relais(app, &exe, EtatMaj { phase: Phase::Installation, fait: 0, total: 0, ..etat }, annule)
}

/// Lance le setup, garde la petite fenêtre jusqu'à l'arrivée de la sienne, puis ferme AETHRYON.
fn passer_le_relais(app: &AppHandle, exe: &Path, etat: EtatMaj, annule: &AtomicBool) -> Result<(), String> {
    if fenetre_du_setup(true) {
        return Err("AETHRYON Setup est déjà ouvert. Termine ou ferme-le, puis réessaie.".into());
    }
    let version = etat.version.clone();
    poser(app, Some(annule), etat); // À partir d'ici, plus d'abandon possible (maj_fermer).
    if annule.load(Ordering::SeqCst) {
        return Err("abandon demandé juste avant le lancement du setup".into());
    }
    if let Some(v) = version {
        regles::noter_essai(&garde_fou().ok_or("Profil Windows introuvable.")?, &v)?;
    }
    let position = app.get_webview_window(ETIQUETTE).and_then(|w| w.outer_position().ok()); // Même pas encore montrée.
    let arguments = regles::arguments_setup(std::process::id(), position.map(|p| (p.x, p.y)));
    ceder_le_premier_plan();
    let mut setup = regles::lancer_setup(exe, &arguments)?;
    journal::info("maj", &format!("AETHRYON Setup lancé : {}", arguments.join(" ")));
    let debut = Instant::now();
    while !fenetre_du_setup(false) {
        if let Ok(Some(fin)) = setup.try_wait() {
            return Err(format!("AETHRYON Setup s'est arrêté avant de commencer (code {}). Rien n'a changé.", fin.code().unwrap_or(-1)));
        }
        if debut.elapsed() > RELAIS {
            journal::avert("maj", "Fenêtre du setup toujours absente : AETHRYON se ferme, le setup continue seul.");
            break;
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    journal::info("maj", &format!("Relais passé au setup en {} ms", debut.elapsed().as_millis()));
    let a = app.clone();
    let _ = app.run_on_main_thread(move || appli::quitter_app(&a));
    Ok(())
}

/// La fenêtre d'AETHRYON Setup est à l'écran ; `devant` : la ramener au premier plan.
#[cfg(windows)]
fn fenetre_du_setup(devant: bool) -> bool {
    use windows::core::HSTRING;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, IsWindowVisible, SetForegroundWindow};
    // SAFETY : recherche par titre ; la poignée rendue ne sert qu'à ces appels.
    unsafe {
        let Ok(h) = FindWindowW(None, &HSTRING::from(regles::TITRE_DU_SETUP)) else { return false };
        let visible = IsWindowVisible(h).as_bool();
        if visible && devant {
            let _ = SetForegroundWindow(h);
        }
        visible
    }
}

/// Le setup pourra mettre sa fenêtre devant, si AETHRYON y est déjà (sinon Windows refuse, et c'est bien : l'utilisateur
/// travaille ailleurs).
#[cfg(windows)]
pub fn ceder_le_premier_plan() {
    use windows::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY};
    // SAFETY : aucun argument à garantir.
    let _ = unsafe { AllowSetForegroundWindow(ASFW_ANY) };
}

#[cfg(not(windows))]
fn fenetre_du_setup(_devant: bool) -> bool {
    false
}

#[cfg(not(windows))]
pub fn ceder_le_premier_plan() {}

/// Le message reste dans la petite fenêtre, avec « Réessayer » et « Ouvrir AETHRYON ». Au démarrage, AETHRYON s'ouvre de
/// lui-même quelques secondes après : personne n'attend une application pour lire une erreur.
fn echec(app: &AppHandle, annule: &AtomicBool, message: String, au_demarrage: bool) {
    journal::avert("maj", &format!("Mise à jour abandonnée : {message}"));
    let etat = {
        let mut s = suivi();
        if annule.load(Ordering::SeqCst) {
            return;
        }
        s.en_cours = None;
        EtatMaj { phase: Phase::Erreur, message: Some(message), ..s.etat.clone() }
    };
    poser(app, None, etat);
    if au_demarrage {
        std::thread::sleep(MESSAGE);
        if suivi().etat.phase == Phase::Erreur {
            rendre_la_main(app);
        }
    }
}

/// Retour à la fenêtre principale ; la version, si elle est connue, reste proposée.
fn rendre_la_main(app: &AppHandle) {
    let etat = {
        let s = suivi();
        EtatMaj { phase: if s.etat.version.is_some() { Phase::Disponible } else { Phase::Repos }, fait: 0, total: 0, ..s.etat.clone() }
    };
    poser(app, None, etat);
    liberer(app);
}

// ---- Commandes ------------------------------------------------------------------------------------------------------

#[tauri::command]
pub fn maj_etat() -> EtatMaj {
    suivi().etat.clone()
}

/// Recherche demandée (réglages). Pendant une mise à jour : l'état en cours, sans rien relancer. Site muet : `erreur`,
/// ou `disponible` avec un message si une version était déjà connue.
#[tauri::command]
pub async fn maj_rechercher(app: AppHandle) -> EtatMaj {
    let etat = {
        let s = suivi();
        if s.en_cours.is_some() || s.etat.phase == Phase::Recherche {
            return s.etat.clone();
        }
        EtatMaj { phase: Phase::Recherche, message: None, ..s.etat.clone() }
    };
    poser(&app, None, etat.clone());
    let r = tauri::async_runtime::spawn_blocking(|| regles::rechercher(&Source::production(), VERSION, regles::RECHERCHE)).await.unwrap_or_else(|e| Err(e.to_string()));
    let etat = match r {
        Ok(r) => EtatMaj::trouve(&r),
        Err(e) => EtatMaj { phase: if etat.version.is_some() { Phase::Disponible } else { Phase::Erreur }, message: Some(e), ..etat },
    };
    if suivi().en_cours.is_none() {
        poser(&app, None, etat);
    }
    maj_etat()
}

/// « Mettre à jour » (application) ou « Réessayer » (petite fenêtre) : la petite fenêtre s'ouvre et fait tout. Rien n'est
/// repris de l'interface : l'annonce est relue. Le résultat arrive par l'événement `maj`.
#[tauri::command]
pub fn maj_installer(app: AppHandle, fenetre: WebviewWindow) {
    let reparation = fenetre.label() == ETIQUETTE && suivi().reparation;
    installer(&app, reparation, None);
}

/// « Ouvrir AETHRYON » (petite fenêtre) : abandonne la recherche ou le téléchargement, et ouvre la fenêtre principale.
/// Sans effet une fois le setup lancé.
#[tauri::command]
pub fn maj_fermer(app: AppHandle) {
    {
        let mut s = suivi();
        if s.etat.phase == Phase::Installation || s.place != Place::Petite {
            return;
        }
        if let Some(a) = s.en_cours.take() {
            a.store(true, Ordering::SeqCst);
            journal::info("maj", "Mise à jour remise à plus tard.");
        }
    }
    rendre_la_main(&app);
}

/// « Installer le panneau » (Premiere Pro), « Réparer AETHRYON » (Réglages) : le chemin de « Mettre à jour », même à jour.
/// À version égale, le setup remet tout en place, panneau AETHRYON (extension CEP) compris, sans rien demander.
#[tauri::command]
pub fn reparer_avec_setup(app: AppHandle) {
    installer(&app, true, None);
}

// ---- Retour d'une mise à jour ---------------------------------------------------------------------------------------

/// `--apres-maj <version>` : le setup vient de poser cette version et l'ouvre. L'ancien AETHRYON finit peut-être de se
/// fermer ; tant qu'il est là, l'instance unique lui passerait la main et cette version-ci s'arrêterait aussitôt.
/// À appeler avant la création de l'application. Vrai si l'argument est là.
pub fn apres_maj(args: &[String]) -> bool {
    let Some(i) = args.iter().position(|a| a == "--apres-maj") else { return false };
    let debut = Instant::now();
    while ancien_ouvert() && debut.elapsed() < ANCIEN {
        std::thread::sleep(Duration::from_millis(50));
    }
    ouvrir_journal();
    let posee = args.get(i + 1).map_or("?", String::as_str);
    journal::info("maj", &format!("Version {posee} posée par AETHRYON Setup (en marche : {VERSION}) ; ancien processus attendu {} ms", debut.elapsed().as_millis()));
    true
}

/// Mutex de l'instance unique (tauri-plugin-single-instance : `<identifiant>-sim`).
#[cfg(windows)]
fn ancien_ouvert() -> bool {
    use windows::core::w;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenMutexW, SYNCHRONIZATION_SYNCHRONIZE};
    // SAFETY : ouverture d'un mutex par son nom ; la poignée est refermée aussitôt.
    unsafe { OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, false, w!("fr.aethryon.desktop-sim")).map(|h| CloseHandle(h)).is_ok() }
}

#[cfg(not(windows))]
fn ancien_ouvert() -> bool {
    false
}
