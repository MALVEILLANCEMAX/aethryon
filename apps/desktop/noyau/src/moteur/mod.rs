//! Moteur PC (3.0, contrat §2.1) : télécharger et convertir une vidéo par l'ordinateur de l'utilisateur, sans serveur,
//! sans compte, sans quota.
//!
//! - `outils`    : FFmpeg, FFprobe et QuickJS livrés avec l'application ;
//! - `ytdlp`     : yt-dlp officiel, vérifié, installé et tenu à jour, version précédente gardée ;
//! - `lien`      : ce qui est accepté (page web publique) et les plateformes refusées ;
//! - `processus` : programmes lancés sans shell ni fenêtre, arrêtés avec tous leurs descendants ;
//! - `travail`   : une conversion, de la page au fichier posé ;
//! - `erreurs`   : codes stables et messages.
//!
//! [`MoteurPc`] tient l'état montré à l'interface et la file : deux conversions à la fois, les autres attendent leur
//! tour, et toutes attendent la fin de l'installation. Il s'installe seul au premier démarrage, cherche une version plus
//! récente une fois par jour au calme, et tout de suite quand une vidéo échoue (stable, puis canal quotidien).

pub mod erreurs;
pub mod lien;
pub mod outils;
pub mod processus;
pub mod travail;
pub mod ytdlp;

#[cfg(all(test, unix))]
pub(crate) mod essais;

pub use erreurs::Echec;
pub use travail::{Avancee, Fini};
pub use ytdlp::Source;

use crate::chemins::Emplacements;
use crate::conversion::Pilote;
use crate::dossier::Reception;
use crate::horloge;
use crate::journal;
use crate::smartcut::bascule;
use erreurs::echec;
use outils::Outils;
use serde::Serialize;
use std::cmp::Ordering as Ordre;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use travail::{Contexte, Issue};
use ytdlp::{Actif, Canal, Depot, Pas};

/// Conversions en même temps.
const EN_MEME_TEMPS: usize = 2;
const JOUR_S: f64 = 24.0 * 3600.0;
/// Après un échec : version stable cherchée au plus une fois par heure, canal quotidien toutes les six heures.
const STABLE_S: f64 = 3600.0;
const NIGHTLY_S: f64 = 6.0 * 3600.0;
/// Au calme : jamais dans la première minute.
const CALME: Duration = Duration::from_secs(60);
const PAS: Duration = Duration::from_millis(100);
/// Avis de progression à l'interface, au plus tous les 120 ms.
const AVIS: Duration = Duration::from_millis(120);

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum Statut {
    Absent,
    Installation,
    Pret,
    Erreur,
    Incompatible,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum Etape {
    Recherche,
    Telechargement,
    Verification,
    Essai,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Versions {
    pub ytdlp: String,
    pub ffmpeg: Option<String>,
    pub quickjs: Option<String>,
}

/// État montré à l'interface (commande `moteur_etat`, événement `moteur`). Une mise à jour d'un moteur déjà prêt laisse
/// `etat` à `pret` et remplit `etape`.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EtatMoteur {
    pub etat: Statut,
    pub etape: Option<Etape>,
    pub fait: u64,
    pub total: u64,
    pub versions: Option<Versions>,
    pub message: Option<String>,
    pub verifie_le: Option<String>,
}

struct Interne {
    etat: EtatMoteur,
    outils: Option<Outils>,
    /// Installation, réparation ou mise à jour demandée, pas encore commencée.
    demande: bool,
    file: VecDeque<u64>,
    ticket: u64,
    actives: usize,
}

struct Partage {
    emp: Emplacements,
    dossier_outils: PathBuf,
    source: Source,
    depot: Depot,
    espace: Box<dyn Fn(&Path) -> Option<u64> + Send + Sync>,
    avis: Box<dyn Fn(&EtatMoteur) + Send + Sync>,
    arret: AtomicBool,
    interne: Mutex<Interne>,
    reveil: Condvar,
    /// Une seule installation ou mise à jour à la fois.
    operation: Mutex<()>,
}

#[derive(Clone)]
pub struct MoteurPc {
    p: Arc<Partage>,
}

/// Une conversion demandée au PC.
pub struct Demande<'a> {
    pub id: &'a str,
    /// Lien passé par [`lien::valider`].
    pub url: &'a str,
    pub format: &'a str,
}

/// Windows trop ancien pour yt-dlp (Windows 10 au moins), ou 32 bits.
fn incompatible() -> Option<String> {
    #[cfg(windows)]
    {
        use winreg::enums::HKEY_LOCAL_MACHINE;
        let k = winreg::RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion").ok()?;
        // Cette valeur n'existe que depuis Windows 10 ; avant, « CurrentVersion » valait 6.x.
        let ancien = k.get_value::<u32, _>("CurrentMajorVersionNumber").map_or_else(|_| k.get_value::<String, _>("CurrentVersion").is_ok_and(|v| v.starts_with("6.")), |v| v < 10);
        if ancien {
            return Some("La conversion sur ce PC demande Windows 10 ou plus récent.".into());
        }
    }
    cfg!(target_pointer_width = "32").then(|| "La conversion sur ce PC demande Windows en 64 bits.".into())
}

fn age(le: &Option<String>) -> f64 {
    le.as_deref().and_then(|l| horloge::age_secondes(l, horloge::maintenant())).filter(|a| *a >= 0.0).unwrap_or(f64::INFINITY)
}

fn maintenant() -> Option<String> {
    Some(horloge::iso(horloge::maintenant()))
}

impl MoteurPc {
    /// Lit ce qui est déjà installé, sans rien lancer ni télécharger. `avis` reçoit chaque changement d'état.
    pub fn nouveau(emp: &Emplacements, dossier_outils: PathBuf, source: Source, espace: Box<dyn Fn(&Path) -> Option<u64> + Send + Sync>, avis: Box<dyn Fn(&EtatMoteur) + Send + Sync>) -> MoteurPc {
        let depot = Depot(emp.moteur().join("yt-dlp"));
        let mut etat = EtatMoteur { etat: Statut::Absent, etape: None, fait: 0, total: 0, versions: None, message: None, verifie_le: None };
        let mut connus = None;
        if let Some(m) = incompatible() {
            (etat.etat, etat.message) = (Statut::Incompatible, Some(m));
        } else {
            match (outils::reperer(&dossier_outils), depot.utilisable()) {
                (Err(m), _) => (etat.etat, etat.message) = (Statut::Erreur, Some(m)),
                (Ok(o), Some(a)) => {
                    (etat.etat, etat.verifie_le) = (Statut::Pret, a.verifie_le);
                    etat.versions = Some(Versions { ytdlp: a.version, ..Versions::default() });
                    connus = Some(o);
                }
                (Ok(_), None) => {}
            }
        }
        let interne = Mutex::new(Interne { etat, outils: connus, demande: false, file: VecDeque::new(), ticket: 0, actives: 0 });
        MoteurPc { p: Arc::new(Partage { emp: emp.clone(), dossier_outils, source, depot, espace, avis, arret: AtomicBool::new(false), interne, reveil: Condvar::new(), operation: Mutex::new(()) }) }
    }

    fn verrou(&self) -> MutexGuard<'_, Interne> {
        self.p.interne.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn etat(&self) -> EtatMoteur {
        self.verrou().etat.clone()
    }

    /// Les serveurs locaux du banc sont acceptés comme liens (essais seulement).
    pub fn est_essai(&self) -> bool {
        self.p.source.est_essai()
    }

    /// Fil d'arrière-plan : installe ce qui manque, puis veille.
    pub fn demarrer(&self) {
        let m = self.clone();
        let _ = std::thread::Builder::new().name("aethryon-moteur".into()).spawn(move || m.boucle());
    }

    /// Installe, répare ou met à jour, en arrière-plan. Sans effet si c'est déjà en cours.
    pub fn installer(&self) {
        let g = self.verrou();
        if g.etat.etat != Statut::Incompatible && g.etat.etape.is_none() {
            self.demander(g);
        }
    }

    fn demander(&self, mut g: MutexGuard<Interne>) {
        g.demande = true;
        if g.etat.etat != Statut::Pret {
            g.etat.etat = Statut::Installation;
        }
        (g.etat.etape, g.etat.message) = (Some(Etape::Recherche), None);
        let e = g.etat.clone();
        drop(g);
        self.p.reveil.notify_all();
        (self.p.avis)(&e);
    }

    pub fn arreter(&self) {
        self.p.arret.store(true, Ordering::SeqCst);
        self.p.reveil.notify_all();
    }

    fn arrete(&self) -> bool {
        self.p.arret.load(Ordering::SeqCst)
    }

    /// Change l'état, réveille ceux qui l'attendent et prévient l'interface.
    fn changer(&self, f: impl FnOnce(&mut EtatMoteur)) {
        let mut g = self.verrou();
        let avant = g.etat.clone();
        f(&mut g.etat);
        let apres = g.etat.clone();
        drop(g);
        self.p.reveil.notify_all();
        if apres != avant {
            (self.p.avis)(&apres);
        }
    }

    // ---- Installation et mise à jour -----------------------------------------------------------------------------------

    fn boucle(&self) {
        let depart = Instant::now();
        let mut prochain = Instant::now();
        while !self.arrete() {
            let (demande, repos) = {
                let mut g = self.verrou();
                let du = g.actives == 0 && Instant::now() >= prochain && (g.etat.etat != Statut::Pret || g.outils.as_ref().is_none_or(|o| o.version_ffmpeg.is_none()) || (depart.elapsed() > CALME && age(&g.etat.verifie_le) > JOUR_S));
                if g.etat.etat == Statut::Incompatible || !(g.demande || du) {
                    drop(self.p.reveil.wait_timeout(g, Duration::from_secs(5)));
                    continue;
                }
                (std::mem::take(&mut g.demande), g.etat.etat == Statut::Pret)
            };
            // Au premier passage d'un moteur prêt, seuls les outils sont lancés ; la version attend le calme.
            let verifier = demande || !repos || depart.elapsed() > CALME;
            let ok = self.passer(demande, verifier);
            prochain = Instant::now() + if ok { Duration::from_secs(5) } else { Duration::from_secs(if repos { 3600 } else { 15 * 60 }) };
        }
    }

    /// Un passage complet ; faux : à refaire plus tard. `reparer` : la version en place est essayée, et remplacée si elle
    /// ne démarre pas. `verifier` : une version plus récente est cherchée.
    fn passer(&self, reparer: bool, verifier: bool) -> bool {
        let _une_seule = self.p.operation.lock().unwrap_or_else(|e| e.into_inner());
        let r = self.passer_dans(reparer, verifier);
        if let Err(m) = &r {
            journal::avert("moteur", m);
        }
        let a = self.p.depot.utilisable();
        let mut g = self.verrou();
        let pret = a.is_some() && g.outils.is_some();
        // Demande arrivée pendant ce passage : satisfaite s'il a réussi, sinon reprise au tour suivant.
        g.demande &= !(pret && r.is_ok());
        let encore = g.demande;
        let avant = g.etat.clone();
        let o = g.outils.clone();
        g.etat = EtatMoteur {
            etat: if pret { Statut::Pret } else if encore { Statut::Installation } else { Statut::Erreur },
            etape: encore.then_some(Etape::Recherche),
            fait: 0,
            total: 0,
            versions: a.as_ref().map(|a| Versions { ytdlp: a.version.clone(), ffmpeg: o.as_ref().and_then(|o| o.version_ffmpeg.clone()), quickjs: o.as_ref().and_then(|o| o.version_quickjs.clone()) }),
            // Moteur prêt : une recherche ratée ne le montre pas en erreur, sauf si l'utilisateur vient de la demander.
            message: r.as_ref().err().filter(|_| !pret || reparer).cloned(),
            verifie_le: a.and_then(|a| a.verifie_le),
        };
        let apres = g.etat.clone();
        drop(g);
        self.p.reveil.notify_all();
        if apres != avant {
            (self.p.avis)(&apres);
        }
        r.is_ok()
    }

    fn passer_dans(&self, reparer: bool, verifier: bool) -> Result<(), String> {
        let connus = self.verrou().outils.clone().filter(|o| o.version_ffmpeg.is_some() && !reparer);
        let o = match connus {
            Some(o) => Ok(o),
            None => outils::reperer(&self.p.dossier_outils).and_then(outils::verifier),
        };
        self.verrou().outils = o.as_ref().ok().cloned();
        o?;
        let d = &self.p.depot;
        let en_place = d.utilisable();
        // L'active a disparu : la précédente est inscrite à sa place, et la suite cherche mieux.
        if let Some(a) = en_place.as_ref().filter(|a| d.lire().as_ref() != Some(*a)) {
            d.ecrire(a)?;
        }
        let Some(a) = en_place else {
            self.changer(|e| (e.etat, e.etape, e.message) = (Statut::Installation, Some(Etape::Recherche), None));
            let v = self.chercher(Canal::Stable)?;
            return self.mettre(Canal::Stable, &v, None);
        };
        if reparer {
            self.changer(|e| e.etape = Some(Etape::Essai));
            if let Err(m) = d.essayer(&a.version, &|| self.arrete()) {
                journal::avert("moteur", &format!("yt-dlp {} : {m}", a.version));
                let v = self.chercher(Canal::Stable)?;
                return self.mettre(Canal::Stable, &v, None);
            }
        }
        if verifier {
            let v = self.chercher(Canal::Stable)?;
            if ytdlp::comparer(&v, &a.version) == Ordre::Greater {
                return self.mettre(Canal::Stable, &v, Some(&a));
            }
            d.ecrire(&Actif { verifie_le: maintenant(), ..a })?;
        }
        Ok(())
    }

    fn chercher(&self, canal: Canal) -> Result<String, String> {
        self.changer(|e| e.etape = Some(Etape::Recherche));
        ytdlp::derniere(&self.p.source, canal)
    }

    /// Télécharge, vérifie, essaie, puis active `version`. Échec : la version en place reste.
    fn mettre(&self, canal: Canal, version: &str, avant: Option<&Actif>) -> Result<(), String> {
        let d = &self.p.depot;
        if (self.p.espace)(&d.0).is_some_and(|libre| libre < ytdlp::ESPACE) {
            return Err("Il manque de la place pour installer le moteur (300 Mo) : libère de l'espace, puis réessaie.".into());
        }
        let mut dernier: Option<Instant> = None;
        ytdlp::telecharger(&self.p.source, canal, version, d, &|| self.arrete(), &mut |pas| match pas {
            Pas::Recu(fait, total) => {
                if fait == total || dernier.is_none_or(|t| t.elapsed() >= AVIS) {
                    dernier = Some(Instant::now());
                    self.changer(|e| (e.etape, e.fait, e.total) = (Some(Etape::Telechargement), fait, total));
                }
            }
            Pas::Verification => self.changer(|e| (e.etape, e.fait, e.total) = (Some(Etape::Verification), 0, 0)),
        })?;
        self.changer(|e| (e.etape, e.fait, e.total) = (Some(Etape::Essai), 0, 0));
        d.essayer(version, &|| self.arrete()).inspect_err(|_| _ = bascule::retirer(&d.0.join(version)))?;
        let t = maintenant();
        d.ecrire(&Actif {
            schema: 1,
            version: version.into(),
            precedente: avant.map(|a| a.version.clone()),
            verifie_le: if canal == Canal::Stable { t.clone() } else { avant.and_then(|a| a.verifie_le.clone()) },
            nightly_le: if canal == Canal::Nightly { t } else { avant.and_then(|a| a.nightly_le.clone()) },
        })?;
        journal::info("moteur", &format!("yt-dlp {version} installé{}.", avant.map(|a| format!(" (avant : {})", a.version)).unwrap_or_default()));
        // Une conversion peut encore se servir d'une version plus ancienne : ménage quand il n'y en a aucune.
        if self.verrou().actives == 0 {
            d.elaguer();
        }
        Ok(())
    }

    /// Une vidéo échoue avec `version` : cherche mieux tout de suite (stable, puis canal quotidien). Vrai : l'essai suivant
    /// se fera avec une autre version.
    fn secourir(&self, version: &str) -> bool {
        let _une_seule = self.p.operation.lock().unwrap_or_else(|e| e.into_inner());
        let d = &self.p.depot;
        let Some(a) = d.utilisable() else {
            // L'antivirus a tout retiré : installation complète par le fil d'arrière-plan, que la conversion attendra.
            let mut g = self.verrou();
            g.etat.etat = Statut::Absent;
            self.demander(g);
            return true;
        };
        // Déjà remplacée (par une autre conversion, ou par la précédente si l'active a disparu).
        let r = if a.version != version { Ok(true) } else { self.chercher_mieux(&a) };
        self.changer(|e| {
            (e.etape, e.fait, e.total) = (None, 0, 0);
            if let Some(a) = d.utilisable() {
                (e.versions.get_or_insert_default().ytdlp, e.verifie_le) = (a.version, a.verifie_le);
            }
        });
        r.unwrap_or_else(|m| {
            journal::avert("moteur", &format!("Pas de version plus récente : {m}"));
            false
        })
    }

    fn chercher_mieux(&self, a: &Actif) -> Result<bool, String> {
        let mut a = a.clone();
        if age(&a.verifie_le) > STABLE_S {
            let v = self.chercher(Canal::Stable)?;
            if ytdlp::comparer(&v, &a.version) == Ordre::Greater {
                return self.mettre(Canal::Stable, &v, Some(&a)).map(|_| true);
            }
            a.verifie_le = maintenant();
            self.p.depot.ecrire(&a)?;
        }
        if age(&a.nightly_le) > NIGHTLY_S {
            let v = self.chercher(Canal::Nightly)?;
            if ytdlp::comparer(&v, &a.version) == Ordre::Greater {
                return self.mettre(Canal::Nightly, &v, Some(&a)).map(|_| true);
            }
            a.nightly_le = maintenant();
            self.p.depot.ecrire(&a)?;
        }
        Ok(false)
    }

    // ---- Conversions ----------------------------------------------------------------------------------------------------

    /// Convertit de bout en bout : attend le moteur et son tour, obéit au `pilote` (annuler, pause, reprise), met yt-dlp à
    /// jour et recommence UNE fois si l'échec peut venir de sa version. Le dossier de travail est toujours effacé.
    pub fn convertir(&self, d: &Demande, pilote: &Pilote, reception: &dyn Fn() -> Result<Reception, Echec>, avance: &mut dyn FnMut(Avancee)) -> Result<Fini, Echec> {
        let dossier = self.p.emp.travail().join(d.id);
        let r = self.convertir_dans(d, &dossier, pilote, reception, avance);
        let _ = bascule::retirer(&dossier);
        r
    }

    fn convertir_dans(&self, d: &Demande, dossier: &Path, pilote: &Pilote, reception: &dyn Fn() -> Result<Reception, Echec>, avance: &mut dyn FnMut(Avancee)) -> Result<Fini, Echec> {
        let arret = || pilote.annule() || self.arrete();
        // Dossier de réception éprouvé avant de travailler pour rien.
        reception()?;
        let (mut reprise, mut secouru) = (false, false);
        loop {
            avance(Avancee::Attente);
            let (version, outils) = self.attendre_pret(&arret)?;
            let place = self.attendre_place(reprise, &arret)?;
            let c = Contexte {
                ytdlp: self.p.depot.exe(&version), outils, cache: self.p.emp.moteur().join("cache"), dossier: dossier.into(), miniature: self.p.emp.miniature_transfert(d.id), url: d.url, format: d.format,
                reception, espace: &*self.p.espace, arret: &arret, pause: &|| pilote.en_pause(),
            };
            let r = travail::executer(&c, avance);
            drop(place);
            match r {
                Ok(f) => return Ok(f),
                Err(Issue::Pause) => {
                    avance(Avancee::Pause);
                    while pilote.en_pause() && !arret() {
                        std::thread::sleep(PAS);
                    }
                    if arret() {
                        return Err(erreurs::annule());
                    }
                    reprise = true;
                }
                Err(Issue::Echec(e)) if e.maj && !secouru && !arret() => {
                    secouru = true;
                    avance(Avancee::Attente);
                    if !self.secourir(&version) {
                        return Err(e);
                    }
                    journal::info("moteur", "Nouvel essai avec une autre version d'yt-dlp.");
                }
                Err(Issue::Echec(e)) => return Err(e),
            }
        }
    }

    /// Attend que le moteur soit prêt. Absent ou en erreur : une installation est demandée, et son échec est rendu.
    fn attendre_pret(&self, arret: &dyn Fn() -> bool) -> Result<(String, Outils), Echec> {
        let mut g = self.verrou();
        let mut attendu = false;
        loop {
            if arret() {
                return Err(erreurs::annule());
            }
            match (g.etat.etat, &g.outils) {
                (Statut::Pret, Some(o)) => return Ok((g.etat.versions.clone().unwrap_or_default().ytdlp, o.clone())),
                (Statut::Installation, _) => attendu = true,
                (s, _) if attendu || s == Statut::Incompatible => {
                    return Err(echec("moteur_absent", g.etat.message.clone().unwrap_or_else(|| "Le moteur n'est pas installé : dans Réglages › Avancé, clique sur « Vérifier ».".into())));
                }
                _ => {
                    attendu = true;
                    self.demander(g);
                    g = self.verrou();
                }
            }
            g = self.p.reveil.wait_timeout(g, PAS).unwrap_or_else(|e| e.into_inner()).0;
        }
    }

    /// Attend une des deux places, dans l'ordre des demandes ; une reprise passe devant.
    fn attendre_place(&self, devant: bool, arret: &dyn Fn() -> bool) -> Result<Place<'_>, Echec> {
        let mut g = self.verrou();
        g.ticket += 1;
        let ticket = g.ticket;
        if devant {
            g.file.push_front(ticket);
        } else {
            g.file.push_back(ticket);
        }
        loop {
            if arret() {
                g.file.retain(|t| *t != ticket);
                return Err(erreurs::annule());
            }
            if g.actives < EN_MEME_TEMPS && g.file.front() == Some(&ticket) {
                g.file.pop_front();
                g.actives += 1;
                drop(g);
                self.p.reveil.notify_all();
                return Ok(Place(self));
            }
            g = self.p.reveil.wait_timeout(g, PAS).unwrap_or_else(|e| e.into_inner()).0;
        }
    }

    /// Une ligne pour le rapport de diagnostic.
    pub fn resume(&self) -> String {
        let e = self.etat();
        let v = e.versions.unwrap_or_default();
        format!("{:?} ; yt-dlp {} ; FFmpeg {} ; QuickJS {} ; vérifié {} ; {}", e.etat, v.ytdlp, v.ffmpeg.as_deref().unwrap_or("-"), v.quickjs.as_deref().unwrap_or("-"), e.verifie_le.as_deref().unwrap_or("jamais"), e.message.as_deref().unwrap_or("-"))
    }
}

/// Place occupée par une conversion ; rendue à la fin, quelle qu'elle soit.
struct Place<'a>(&'a MoteurPc);

impl Drop for Place<'_> {
    fn drop(&mut self) {
        self.0.verrou().actives -= 1;
        self.0.p.reveil.notify_all();
    }
}
