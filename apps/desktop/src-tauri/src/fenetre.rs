//! Fenêtre principale : créée cachée, après la petite fenêtre de maj.rs, à la taille et à la place où elle a été laissée
//! (règles et essais : noyau/src/fenetre.rs). NON TESTÉ SOUS WINDOWS.

use aethryon_noyau::chemins::Emplacements;
use aethryon_noyau::fenetre::{self as regles, Ecran, Geometrie};
use aethryon_noyau::journal;
use std::sync::{Mutex, MutexGuard};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, WebviewWindowBuilder, Window};

/// Taille et position en cours, hors fenêtre agrandie ou réduite ; puis ce qui est déjà sur le disque.
static VUE: Mutex<(Option<Geometrie>, Option<Geometrie>)> = Mutex::new((None, None));

fn vue() -> MutexGuard<'static, (Option<Geometrie>, Option<Geometrie>)> {
    VUE.lock().unwrap_or_else(|e| e.into_inner())
}

fn ecran(m: &Monitor) -> Ecran {
    let z = m.work_area();
    Ecran { x: z.position.x, y: z.position.y, largeur: z.size.width, hauteur: z.size.height, echelle: m.scale_factor() }
}

/// Fenêtre décrite dans tauri.conf.json (`create: false`).
pub fn creer(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let config = app.config().app.windows.first().ok_or("fenêtre principale absente de la configuration")?.clone();
    let w = WebviewWindowBuilder::from_config(app, &config)?
        .on_page_load(|w, page| {
            if page.event() == PageLoadEvent::Finished {
                crate::maj::page_chargee(w.app_handle());
            }
        })
        .build()?;
    let ecrans: Vec<Ecran> = w.primary_monitor().ok().flatten().iter().chain(&w.available_monitors().unwrap_or_default()).map(ecran).collect();
    let retenue = Emplacements::depuis_environnement().and_then(|e| regles::lire(&e.fenetre_json()));
    let Some(g) = regles::placer(retenue, &ecrans) else { return Ok(()) };
    *vue() = (Some(g), retenue);
    // Position, taille, puis position encore : un écran d'un autre facteur d'échelle redimensionne la fenêtre.
    let coin = PhysicalPosition::new(g.x, g.y);
    let _ = w.set_position(coin);
    let _ = w.set_size(LogicalSize::new(g.largeur, g.hauteur));
    let _ = w.set_position(coin);
    if g.agrandie {
        let _ = w.maximize(); // Cachée, elle ne s'agrandit qu'à l'affichage (tao 0.37).
    }
    Ok(())
}

/// Fenêtre déplacée, redimensionnée, agrandie. À taille fixe, elle n'est pas à retenir.
pub fn noter(w: &Window) {
    if !w.is_resizable().unwrap_or(false) || w.is_minimized().unwrap_or(true) {
        return;
    }
    if w.is_maximized().unwrap_or(false) {
        if let Some(g) = &mut vue().0 {
            g.agrandie = true;
        }
        return;
    }
    let (Ok(p), Ok(t), Ok(echelle)) = (w.outer_position(), w.inner_size(), w.scale_factor()) else { return };
    let t = t.to_logical::<f64>(echelle);
    vue().0 = Some(Geometrie { x: p.x, y: p.y, largeur: t.width, hauteur: t.height, agrandie: false });
}

/// Sur le disque, si elle a changé : perte du focus, fermeture, sortie de l'application.
pub fn enregistrer() {
    let (g, ecrite) = *vue();
    let (Some(g), Some(emp)) = (g.filter(|_| g != ecrite), Emplacements::depuis_environnement()) else { return };
    match regles::ecrire(&emp.fenetre_json(), &g) {
        Ok(()) => vue().1 = Some(g),
        Err(e) => journal::avert("fenetre", &format!("Taille et position non retenues ({}).", e.kind())),
    }
}
