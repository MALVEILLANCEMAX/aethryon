//! Conduite des opérations par Rust, avec ou sans page. `--mettre-a-jour` part tout seul ; toute opération réussie finit
//! de la même façon : AETHRYON Desktop s'ouvre, et le setup se ferme quand sa fenêtre est là (aucun trou à l'écran).
//! En échec, l'ancienne version est déjà remise en place : la page propose « Réessayer » (`lancer`) et « Ouvrir
//! AETHRYON » ; sans page, elle est rouverte aussitôt. L'utilisateur ne reste jamais sans application ouverte.

use crate::appli::Etat;
use aethryon_setup_moteur::automatique::ouvrir_desktop;
use aethryon_setup_moteur::detection::DESKTOP_EXE;
use aethryon_setup_moteur::operations::{executer, Avancement, Demande, Operation};
use aethryon_setup_moteur::{session, Options};
use std::sync::atomic::Ordering::SeqCst;
use std::time::{Duration, Instant};
use tauri::Emitter;

/// Attente de la page : ensuite, la mise à jour commence sans elle.
const PAGE: Duration = Duration::from_secs(3);
/// Après un échec sans page : dernière chance de la voir arriver.
const PAGE_EN_RETARD: Duration = Duration::from_secs(5);
/// Attente de la fenêtre d'AETHRYON Desktop avant de fermer celle du setup (et de la fin de l'ancienne instance).
const DESKTOP: Duration = Duration::from_secs(10);

/// Attend `condition`, au plus `max`.
fn attendre(max: Duration, condition: impl Fn() -> bool) -> bool {
    let debut = Instant::now();
    while !condition() {
        if debut.elapsed() >= max {
            return false;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    true
}

impl Etat {
    /// Mène une opération (une seule à la fois) ; l'avancement est diffusé à la page, et gardé pour une page en retard.
    pub fn mener(&self, operation: Operation, options: Options) -> Result<Avancement, String> {
        if self.occupe.swap(true, SeqCst) {
            return Err("Une opération est déjà en cours.".into());
        }
        self.annuler.store(false, SeqCst);
        let r = self.charge().map(|c| {
            let d = Demande { operation, options, amorce: self.amorce.clone(), attendre: self.attendre, annuler: self.annuler.clone() };
            executer(&self.env, c, &d, &self.journal, &mut |a| {
                if let Ok(mut dernier) = self.avancement.lock() {
                    *dernier = Some(a.clone());
                }
                if let Some(app) = self.app.get() {
                    let _ = app.emit("avancement", a);
                }
            })
        });
        self.occupe.store(false, SeqCst);
        let fait = r.as_ref().ok().filter(|a| a.succes).and_then(|a| a.resultat.as_ref());
        if let Some(fait) = fait.filter(|x| x.exe_desktop.is_some()) {
            let nouvelle = fait.version_desktop.clone().filter(|_| operation != Operation::Installer);
            if self.ouvrir_aethryon(nouvelle.as_deref()).is_err() && !self.page.load(SeqCst) {
                self.partir(1);
            }
        }
        r
    }

    /// `--mettre-a-jour` : l'opération part dès que la page est prête, ou sans elle au bout de trois secondes.
    pub fn mener_automatiquement(&self, operation: Operation) {
        let e = self.clone();
        std::thread::spawn(move || {
            if !attendre(PAGE, || e.page.load(SeqCst)) {
                e.journal.avert("Page absente : la mise à jour commence sans elle");
            }
            let r = e.charge().and_then(|c| e.mener(operation, session::etat_initial(&e.env, c, &e.demande, None, None).options));
            if !r.is_ok_and(|a| a.succes) && !attendre(PAGE_EN_RETARD, || e.page.load(SeqCst)) {
                e.journal.avert("Échec sans page : la version d'avant est rouverte");
                e.partir(1);
            }
        });
    }

    /// Ouvre AETHRYON Desktop, puis ferme le setup quand sa fenêtre est là. En cas d'erreur, le setup reste ouvert.
    pub fn ouvrir_aethryon(&self, nouvelle: Option<&str>) -> Result<(), String> {
        ouvrir_desktop(&self.env, nouvelle, &self.journal)?;
        self.rouvrir.store(false, SeqCst);
        if !self.depart.swap(true, SeqCst) {
            let e = self.clone();
            std::thread::spawn(move || {
                attendre(DESKTOP, || e.env.systeme.fenetre_visible(DESKTOP_EXE));
                e.quitter(0);
            });
        }
        Ok(())
    }

    /// Fermeture demandée (croix, Alt+F4). Sans effet pendant une opération : la page propose de l'arrêter.
    pub fn fermer(&self) {
        if !self.occupe.load(SeqCst) && !self.depart.swap(true, SeqCst) {
            let e = self.clone();
            std::thread::spawn(move || e.partir(0));
        }
    }

    /// Ferme le setup ; AETHRYON Desktop, ouvert avant lui, est rouvert d'abord s'il s'est fermé.
    pub fn partir(&self, code: i32) {
        self.depart.store(true, SeqCst);
        if self.rouvrir.swap(false, SeqCst) {
            if let Some(pid) = self.attendre {
                self.env.systeme.attendre_fin(DESKTOP_EXE, pid, DESKTOP);
            }
            if self.env.systeme.desktop_ouvert().is_none() && ouvrir_desktop(&self.env, None, &self.journal).is_ok() {
                attendre(DESKTOP, || self.env.systeme.fenetre_visible(DESKTOP_EXE));
            }
        }
        self.quitter(code);
    }

    /// Jamais depuis le fil de l'interface : si elle est bloquée, le processus s'arrête quand même.
    fn quitter(&self, code: i32) {
        self.journal.info("Fermeture du setup");
        if let Some(app) = self.app.get() {
            app.exit(code);
            std::thread::sleep(Duration::from_secs(3));
        }
        std::process::exit(code);
    }
}
