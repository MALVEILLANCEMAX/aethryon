//! AETHRYON SmartCut depuis AETHRYON Desktop (1.5.0) : installer, mettre à jour, réparer, désinstaller.
//!
//! SmartCut a deux parties : le panneau CEP signé (`%APPDATA%\Adobe\CEP\extensions\fr.aethryon.smartcut`) et le moteur
//! (`%LOCALAPPDATA%\AETHRYON\SmartCut\moteur` : Python embarqué, FFmpeg, modèles). Le paquet publié sur le site
//! (`AETHRYON-SmartCut-<version>-beta.zip`, 112 Mo) les contient avec des scripts Windows : AETHRYON Desktop n'exécute
//! AUCUN de ces scripts, il refait l'installation en Rust, sans droits d'administrateur ni registre.
//!
//! 1. Annonce : `latest.json` à l'adresse FIGÉE `URL_ANNONCE` (HTTPS, aucune redirection, 64 Kio, schéma exact).
//! 2. Téléchargement de l'archive annoncée (même dossier du site), en flux vers `R\SmartCut\telechargement-<pid>`,
//!    progression réelle (octets reçus / taille annoncée), annulable, bornée (`Bornes::archive`, 256 Mio).
//! 3. Vérification : taille et SHA-256 contre l'annonce ; examen de l'archive (`paquet`) ; extraction de chaque fichier
//!    contre le `SHA256SUMS` interne dans deux dossiers de préparation ; relecture.
//! 4. Installation : bascule des deux parties (`bascule`), avec retour arrière et reprise après coupure. Refusée si
//!    Premiere Pro est ouvert (le panneau se charge à son démarrage).
//! 5. Essai du moteur (`essai`), comme `installer.ps1`.
//!
//! Désinstaller retire le panneau et le moteur ; le cache, les exports, les rapports et les réglages restent, sauf
//! demande. NON DÉMONTRÉ sous Windows : renommages tenus par un antivirus, SmartScreen, vrai Premiere Pro.

pub mod annonce;
pub mod bascule;
pub mod essai;
pub mod etat;
pub mod paquet;
#[cfg(test)]
mod essais;

use crate::chemins::Emplacements;
use crate::plateforme::{Plateforme, PREMIERE_EXE};
use crate::reseau::{self, Racines};
pub use annonce::Annonce;
pub use bascule::{Panne, Point};
pub use essai::{Lanceur, LanceurSysteme};
pub use etat::{Etat, Statut};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering as Ordre;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

/// Adresse de l'annonce, figée (production).
pub const URL_ANNONCE: &str = "https://aethryon.fr/downloads/smartcut/latest.json";
const BASE: &str = "https://aethryon.fr/downloads/smartcut/";
/// Identifiant du panneau (ExtensionBundleId du manifeste CEP).
pub const ID_PANNEAU: &str = "fr.aethryon.smartcut";
/// Marge d'espace libre demandée en plus des fichiers (Mio).
const MARGE: u64 = 64 * 1024 * 1024;

/// Bornes du paquet (le 0.2.0 : 112,6 Mo, 1 387 entrées, 279 Mo dépliés, plus gros fichier 91,6 Mo).
#[derive(Clone, Debug, PartialEq)]
pub struct Bornes {
    pub annonce: u64,
    pub archive: u64,
    pub entrees: usize,
    pub fichier: u64,
    pub deplie: u64,
    pub sommes: u64,
    pub manifeste: u64,
}

impl Bornes {
    pub const PRODUCTION: Bornes = Bornes {
        annonce: 64 * 1024,
        archive: 256 * 1024 * 1024,
        entrees: 20_000,
        fichier: 256 * 1024 * 1024,
        deplie: 1024 * 1024 * 1024,
        sommes: 4 * 1024 * 1024,
        manifeste: 256 * 1024,
    };
}

/// D'où viennent l'annonce et l'archive.
#[derive(Clone, Debug)]
pub struct Source {
    base: String,
    racines: Racines,
    bornes: Bornes,
}

impl Source {
    /// Production : adresse figée, racines de Mozilla.
    pub fn production() -> Source {
        Source { base: BASE.into(), racines: Racines::Mozilla, bornes: Bornes::PRODUCTION }
    }
    /// Essais seulement : serveur HTTPS local et son autorité.
    #[cfg(any(test, feature = "essais"))]
    pub fn essai(base: &str, autorite_der: Vec<u8>) -> Source {
        Source { base: base.into(), racines: Racines::Essai(autorite_der), bornes: Bornes::PRODUCTION }
    }
    #[cfg(any(test, feature = "essais"))]
    pub fn avec_bornes(mut self, b: Bornes) -> Source {
        self.bornes = b;
        self
    }
    /// Essais Wine (fonctionnalité `essais`, jamais pour aethryon-desktop.exe) : `AETHRYON_ESSAI_SMARTCUT_BASE`
    /// (https://…/) et `AETHRYON_ESSAI_SMARTCUT_CA` (PEM de l'autorité locale). Sans elles : production.
    #[cfg(feature = "essais")]
    pub fn depuis_environnement() -> Source {
        let (Some(base), Some(ca)) = (std::env::var("AETHRYON_ESSAI_SMARTCUT_BASE").ok(), std::env::var("AETHRYON_ESSAI_SMARTCUT_CA").ok()) else {
            return Source::production();
        };
        let pem = std::fs::read(ca).unwrap_or_default();
        let der = ureq::tls::Certificate::from_pem(&pem).map(|c| c.der().to_vec()).unwrap_or_default();
        Source::essai(&base, der)
    }
    pub fn url_annonce(&self) -> String {
        format!("{}latest.json", self.base)
    }
    fn url_archive(&self, fichier: &str) -> String {
        format!("{}{}", self.base, fichier)
    }
    pub fn bornes(&self) -> &Bornes {
        &self.bornes
    }
}

/// Étapes montrées par Applis.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Etape {
    Annonce,
    Telechargement,
    Verification,
    Installation,
    Essai,
    Desinstallation,
}

/// Avancement RÉEL : octets reçus (téléchargement), octets dépliés et fichiers vérifiés (vérification), pas de la
/// bascule (installation). `total = 0` : rien à mesurer (essai du moteur).
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Avance {
    pub etape: Etape,
    pub fait: u64,
    pub total: u64,
    pub fichiers: Option<u64>,
    pub fichiers_total: Option<u64>,
}

/// Nature d'un échec, pour que l'interface dise quoi faire.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Code {
    Annule,
    PremiereOuvert,
    Occupe,
    Reseau,
    Annonce,
    Empreinte,
    Archive,
    Espace,
    Verrouille,
    Installation,
    PlusRecente,
    Absent,
}

/// Échec d'une opération : étape, nature, message lisible (ce qui s'est passé et quoi faire).
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Echec {
    pub etape: Etape,
    pub code: Code,
    pub message: String,
}

impl std::fmt::Display for Echec {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

fn echec(etape: Etape, code: Code, message: impl Into<String>) -> Echec {
    Echec { etape, code, message: message.into() }
}

/// Résultat d'un essai du moteur.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Essai {
    pub ok: bool,
    pub paroles: u32,
    pub secondes: f64,
    pub code: Option<i32>,
    pub python: Option<String>,
    pub ffmpeg: Option<String>,
    pub message: String,
    pub le: String,
}

/// Ce qu'on demande.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Demande {
    Installer,
    MettreAJour,
    Reparer,
}

/// Fin d'une installation, mise à jour ou réparation.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Fin {
    pub version: String,
    pub precedente: Option<String>,
    /// Rien n'a été téléchargé : cette version (ou une plus récente) était déjà en place et complète.
    pub deja: bool,
    pub essai: Option<Essai>,
    pub etat: Etat,
}

/// Annonce lue et comparée à ce qui est installé.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Recherche {
    pub annonce: Annonce,
    pub etat: Etat,
    /// Une version plus récente que celle installée est publiée.
    pub mise_a_jour: bool,
}

/// Bilan d'une désinstallation.
#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Retrait {
    pub retires: Vec<String>,
    pub gardes: Vec<String>,
    pub restes: Vec<String>,
}

/// Tout ce dont une opération a besoin.
pub struct Contexte<'a> {
    pub emp: &'a Emplacements,
    pub plateforme: &'a dyn Plateforme,
    pub source: &'a Source,
    pub lanceur: &'a dyn Lanceur,
}

// ---- Une seule opération à la fois par profil (AETHRYON Desktop est à instance unique) ---------------------------

static OCCUPES: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

struct Garde(PathBuf);

impl Drop for Garde {
    fn drop(&mut self) {
        OCCUPES.lock().unwrap_or_else(|e| e.into_inner()).retain(|p| *p != self.0);
    }
}

fn occuper(emp: &Emplacements, etape: Etape) -> Result<Garde, Echec> {
    let mut o = OCCUPES.lock().unwrap_or_else(|e| e.into_inner());
    if o.contains(&emp.racine) {
        return Err(echec(etape, Code::Occupe, "Une opération sur SmartCut est déjà en cours : attends sa fin."));
    }
    o.push(emp.racine.clone());
    Ok(Garde(emp.racine.clone()))
}

/// Une opération est en cours pour ce profil.
pub fn occupe(emp: &Emplacements) -> bool {
    OCCUPES.lock().unwrap_or_else(|e| e.into_inner()).contains(&emp.racine)
}

fn premiere_ferme(p: &dyn Plateforme, etape: Etape) -> Result<(), Echec> {
    if p.processus_present(PREMIERE_EXE) == Some(true) {
        return Err(echec(etape, Code::PremiereOuvert, "Premiere Pro est ouvert : ferme-le, puis réessaie. Le panneau SmartCut se charge au démarrage de Premiere ; rien n'a été modifié."));
    }
    Ok(())
}

fn reprise(emp: &Emplacements, etape: Etape) -> Result<(), Echec> {
    match bascule::reprendre(emp) {
        Ok(faits) => {
            for f in faits {
                crate::journal::info("smartcut", &format!("Reprise : {f}"));
            }
            Ok(())
        }
        Err(m) => Err(echec(etape, Code::Verrouille, m)),
    }
}

/// Au démarrage d'AETHRYON Desktop : reprend une bascule interrompue et retire les dossiers de travail orphelins
/// (téléchargement coupé…), si Premiere Pro est fermé (sinon à la prochaine opération).
pub fn reprendre_au_demarrage(emp: &Emplacements, p: &dyn Plateforme) {
    if p.processus_present(PREMIERE_EXE) == Some(true) || !(emp.smartcut().exists() || emp.cep().exists()) {
        return;
    }
    if let Ok(_g) = occuper(emp, Etape::Installation) {
        if let Err(e) = reprise(emp, Etape::Installation) {
            crate::journal::avert("smartcut", &format!("Reprise au démarrage impossible : {e}"));
        }
    }
}

/// État local (aucun accès réseau). `complet` : SHA-256 de chaque fichier installé.
pub fn etat(emp: &Emplacements, p: &dyn Plateforme, complet: bool) -> Etat {
    etat::lire(emp, p, complet)
}

/// Lit l'annonce publiée et la compare à la version installée. Rien n'est téléchargé d'autre que latest.json.
pub fn rechercher(ctx: &Contexte) -> Result<Recherche, Echec> {
    let a = lire_annonce(ctx.source)?;
    let e = etat::lire(ctx.emp, ctx.plateforme, false);
    let mise_a_jour = e.statut != Statut::Absent && e.version.as_deref().and_then(|v| annonce::comparer(&a.version, v)) == Some(Ordre::Greater);
    Ok(Recherche { annonce: a, etat: e, mise_a_jour })
}

fn lire_annonce(src: &Source) -> Result<Annonce, Echec> {
    let corps = reseau::obtenir(&src.racines, &src.url_annonce(), src.bornes.annonce, Duration::from_secs(20), &mut |_, _| {}).map_err(|m| echec(Etape::Annonce, Code::Reseau, m))?;
    annonce::lire(&corps, src.bornes.archive).map_err(|m| echec(Etape::Annonce, Code::Annonce, format!("{m} Réessaie plus tard : l'annonce du site est en cours de publication.")))
}

/// Espace libre du volume qui contient `p` (ou son plus proche parent existant) ; `None` : inconnu.
fn espace(pl: &dyn Plateforme, p: &Path) -> Option<u64> {
    p.ancestors().find(|x| x.exists()).and_then(|x| pl.espace_libre(x))
}

fn verifier_espace(pl: &dyn Plateforme, p: &Path, besoin: u64, etape: Etape) -> Result<(), Echec> {
    match espace(pl, p) {
        Some(libre) if libre < besoin + MARGE => {
            let mo = |o: u64| (o as f64 / 1_000_000.0).ceil() as u64;
            Err(echec(etape, Code::Espace, format!("Espace disque insuffisant : {} Mo libres, {} Mo nécessaires ({}). Libère de la place, puis réessaie.", mo(libre), mo(besoin + MARGE), p.display())))
        }
        _ => Ok(()),
    }
}

/// Retire un dossier de travail quand on le quitte (téléchargement, préparations), sauf s'il a été « posé ».
struct Nettoyage(Vec<PathBuf>);

impl Drop for Nettoyage {
    fn drop(&mut self) {
        for p in &self.0 {
            let _ = bascule::retirer(p);
        }
    }
}

/// Installe, met à jour ou répare (production : aucune panne injectée).
pub fn installer(ctx: &Contexte, demande: Demande, annule: &AtomicBool, avance: &mut dyn FnMut(&Avance)) -> Result<Fin, Echec> {
    installer_avec(ctx, demande, annule, avance, &mut |_| Ok(()))
}

/// Comme [`installer`], avec une panne injectée à un point de la bascule (essais). `Panne::Arret` simule un arrêt
/// brutal : l'opération rend `Installation` en échec SANS rien défaire (la reprise suivante s'en charge).
pub fn installer_avec(ctx: &Contexte, demande: Demande, annule: &AtomicBool, avance: &mut dyn FnMut(&Avance), panne: &mut dyn FnMut(Point) -> Result<(), Panne>) -> Result<Fin, Echec> {
    let _g = occuper(ctx.emp, Etape::Annonce)?;
    let emp = ctx.emp;
    let b = &ctx.source.bornes;
    let nom = match demande {
        Demande::Installer => "installation",
        Demande::MettreAJour => "mise à jour",
        Demande::Reparer => "réparation",
    };
    premiere_ferme(ctx.plateforme, Etape::Annonce)?;
    reprise(emp, Etape::Annonce)?;
    // 1. Annonce et ce qui est en place.
    avance(&Avance { etape: Etape::Annonce, fait: 0, total: 1, fichiers: None, fichiers_total: None });
    let a = lire_annonce(ctx.source)?;
    let avant = etat::lire(emp, ctx.plateforme, false);
    let en_place = avant.version.clone().filter(|_| avant.statut != Statut::Absent);
    let ordre = en_place.as_deref().and_then(|v| annonce::comparer(v, &a.version));
    if avant.statut == Statut::Installe && demande != Demande::Reparer && ordre.is_some_and(|o| o != Ordre::Less) {
        return Ok(Fin { version: avant.version.clone().unwrap_or_default(), precedente: None, deja: true, essai: None, etat: avant });
    }
    if ordre == Some(Ordre::Greater) && avant.statut == Statut::Installe {
        return Err(echec(Etape::Annonce, Code::PlusRecente, format!("La version {} installée est plus récente que la version {} publiée : rien n'est remplacé.", en_place.unwrap_or_default(), a.version)));
    }
    crate::journal::info("smartcut", &format!("SmartCut {} : {nom} depuis {} ({} octets)", a.version, a.fichier, a.taille));
    essai::noter(emp, &format!("AETHRYON SmartCut {} : {nom} par AETHRYON Desktop {} depuis {}", a.version, crate::VERSION, a.fichier));
    // 2. Espace : l'archive, puis (connu après l'examen) le contenu déplié.
    verifier_espace(ctx.plateforme, &emp.smartcut(), a.taille.saturating_mul(3), Etape::Telechargement)?;
    let pid = std::process::id();
    let dossier = emp.smartcut().join(format!("telechargement-{pid}"));
    let (prep_p, prep_m) = (bascule::preparation_panneau(emp, pid), bascule::preparation_moteur(emp, pid));
    let mut nettoyage = Nettoyage(vec![dossier.clone(), prep_p.clone(), prep_m.clone()]);
    for d in &nettoyage.0 {
        bascule::retirer(d).map_err(|e| echec(Etape::Telechargement, Code::Verrouille, format!("Dossier de travail inaccessible : {} ({}).", d.display(), e.kind())))?;
    }
    std::fs::create_dir_all(&dossier).map_err(|e| echec(Etape::Telechargement, Code::Installation, format!("Dossier de téléchargement impossible : {} ({}).", dossier.display(), e.kind())))?;
    // 3. Téléchargement en flux.
    let zip = dossier.join(&a.fichier);
    avance(&Avance { etape: Etape::Telechargement, fait: 0, total: a.taille, fichiers: None, fichiers_total: None });
    let sha = reseau::telecharger_vers(&ctx.source.racines, &ctx.source.url_archive(&a.fichier), a.taille, Duration::from_secs(3600), &zip, annule, &mut |n| {
        avance(&Avance { etape: Etape::Telechargement, fait: n, total: a.taille, fichiers: None, fichiers_total: None })
    })
    .map_err(|m| {
        if annule.load(Ordering::SeqCst) {
            echec(Etape::Telechargement, Code::Annule, "Téléchargement annulé : rien n'a été modifié.")
        } else {
            echec(Etape::Telechargement, Code::Reseau, m)
        }
    })?;
    // 4. Vérification : empreinte, examen, extraction contre SHA256SUMS, relecture.
    avance(&Avance { etape: Etape::Verification, fait: 0, total: 0, fichiers: Some(0), fichiers_total: None });
    if sha != a.sha256 {
        return Err(echec(Etape::Verification, Code::Empreinte, "Empreinte SHA-256 de l'archive différente de celle annoncée : archive altérée, rien n'est installé. Réessaie plus tard."));
    }
    let f = std::fs::File::open(&zip).map_err(|e| echec(Etape::Verification, Code::Archive, format!("Archive illisible ({}).", e.kind())))?;
    let mut z = zip::ZipArchive::new(std::io::BufReader::new(f)).map_err(|e| echec(Etape::Verification, Code::Archive, format!("Archive illisible ({e}).")))?;
    let plan = paquet::examiner(&mut z, a.racine(), a.version_panneau(), b).map_err(|m| echec(Etape::Verification, Code::Archive, m))?;
    verifier_espace(ctx.plateforme, &emp.smartcut(), plan.moteur.values().map(|x| x.1).sum(), Etape::Verification)?;
    verifier_espace(ctx.plateforme, &emp.cep(), plan.panneau.values().map(|x| x.1).sum(), Etape::Verification)?;
    paquet::extraire(&mut z, &plan, &prep_p, &prep_m, annule, &mut |o, ot, n, nt| {
        avance(&Avance { etape: Etape::Verification, fait: o, total: ot, fichiers: Some(n), fichiers_total: Some(nt) })
    })
    .map_err(|m| {
        if annule.load(Ordering::SeqCst) {
            echec(Etape::Verification, Code::Annule, "Installation annulée : rien n'a été modifié.")
        } else if m.contains("Disque plein") {
            echec(Etape::Verification, Code::Espace, m)
        } else {
            echec(Etape::Verification, Code::Archive, m)
        }
    })?;
    drop(z);
    let _ = bascule::retirer(&dossier);
    essai::noter(emp, &format!("  {} fichiers conformes à SHA256SUMS ; panneau {} fichiers, moteur {} fichiers.", plan.fichiers, plan.panneau.len(), plan.moteur.len()));
    if annule.load(Ordering::SeqCst) {
        return Err(echec(Etape::Verification, Code::Annule, "Installation annulée : rien n'a été modifié."));
    }
    // 5. Installation : bascule (Premiere Pro vérifié de nouveau juste avant).
    premiere_ferme(ctx.plateforme, Etape::Installation)?;
    avance(&Avance { etape: Etape::Installation, fait: 0, total: 1, fichiers: None, fichiers_total: None });
    let releve = etat::Releve {
        schema: 1,
        version: plan.version.clone(),
        fichier: a.fichier.clone(),
        sha256: a.sha256.clone(),
        installe_le: crate::horloge::iso(crate::horloge::maintenant()),
        desktop: crate::VERSION.into(),
        panneau: plan.panneau.clone(),
        moteur: plan.moteur.clone(),
        essai: None,
    };
    let octets = serde_json::to_vec(&releve).map_err(|e| echec(Etape::Installation, Code::Installation, e.to_string()))?;
    let issue = bascule::basculer(emp, &plan, &prep_p, &prep_m, &octets, panne).map_err(|m| {
        let code = if m.contains("utilisé") || m.contains("verrouill") { Code::Verrouille } else { Code::Installation };
        echec(Etape::Installation, code, m)
    })?;
    if issue == bascule::Issue::Arretee {
        // Essais : arrêt simulé, rien n'est défait ni nettoyé (comme après une coupure de courant).
        std::mem::forget(nettoyage);
        return Err(echec(Etape::Installation, Code::Installation, "Arrêt simulé pendant la bascule."));
    }
    nettoyage.0.clear();
    essai::noter(emp, &format!("  panneau → {} ; moteur → {}", emp.smartcut_panneau().display(), emp.smartcut_moteur().display()));
    avance(&Avance { etape: Etape::Installation, fait: 1, total: 1, fichiers: None, fichiers_total: None });
    // 6. Essai du moteur (l'installation reste en place s'il échoue, comme avec installer.ps1).
    avance(&Avance { etape: Etape::Essai, fait: 0, total: 0, fichiers: None, fichiers_total: None });
    let e = essai::essayer(emp, ctx.lanceur);
    etat::noter_essai(emp, &e);
    crate::journal::info("smartcut", &format!("SmartCut {} installé ; essai du moteur : {}", plan.version, e.message));
    Ok(Fin { version: plan.version, precedente: en_place, deja: false, essai: Some(e), etat: etat::lire(emp, ctx.plateforme, false) })
}

/// Relance l'essai du moteur installé.
pub fn essayer(ctx: &Contexte) -> Result<Essai, Echec> {
    let _g = occuper(ctx.emp, Etape::Essai)?;
    let e = etat::lire(ctx.emp, ctx.plateforme, false);
    if !e.moteur.present || !e.panneau.present {
        return Err(echec(Etape::Essai, Code::Absent, "SmartCut n'est pas installé en entier : « Réparer » d'abord."));
    }
    let r = essai::essayer(ctx.emp, ctx.lanceur);
    etat::noter_essai(ctx.emp, &r);
    Ok(r)
}

/// Désinstalle le panneau et le moteur. `supprimer_donnees` : aussi le cache, les exports, les rapports et les
/// réglages (`R\SmartCut`, `%APPDATA%\AETHRYON\SmartCut`). Un dossier de travail choisi ailleurs dans les réglages
/// du panneau n'est jamais touché.
pub fn desinstaller(emp: &Emplacements, pl: &dyn Plateforme, supprimer_donnees: bool) -> Result<Retrait, Echec> {
    let _g = occuper(emp, Etape::Desinstallation)?;
    premiere_ferme(pl, Etape::Desinstallation)?;
    reprise(emp, Etape::Desinstallation)?;
    let pid = std::process::id();
    let mut r = Retrait::default();
    let (p, m) = (emp.smartcut_panneau(), emp.smartcut_moteur());
    let (rp, rm) = (emp.cep().join(format!("SmartCut-retrait-{pid}")), emp.smartcut().join(format!("moteur-retrait-{pid}")));
    let lien = |x: &Path| std::fs::symlink_metadata(x).is_ok_and(|t| t.file_type().is_symlink());
    // Panneau : seulement s'il est bien SmartCut (un lien de développement est retiré, jamais sa cible).
    let mut panneau_ecarte = false;
    if lien(&p) {
        bascule::retirer(&p).map_err(|e| echec(Etape::Desinstallation, Code::Verrouille, format!("Lien du panneau non retiré ({}).", e.kind())))?;
        r.retires.push(format!("lien du panneau {} (sa cible est intacte)", p.display()));
    } else if p.is_dir() {
        if etat::manifeste(&p).and_then(|x| x.0).as_deref() == Some(ID_PANNEAU) || !p.join("CSXS").exists() {
            bascule::renommer(&p, &rp).map_err(|e| echec(Etape::Desinstallation, Code::Verrouille, format!("Le panneau SmartCut est utilisé par un autre programme ({}) : ferme Premiere Pro et les fenêtres de l'Explorateur ouvertes sur ce dossier, puis réessaie.", e.kind())))?;
            panneau_ecarte = true;
        } else {
            r.gardes.push(format!("{} : ce n'est pas le panneau SmartCut, laissé intact", p.display()));
        }
    }
    // Moteur.
    let mut moteur_ecarte = false;
    if lien(&m) {
        let _ = bascule::retirer(&m);
        r.retires.push(format!("lien du moteur {} (sa cible est intacte)", m.display()));
    } else if m.is_dir() {
        if let Err(e) = bascule::renommer(&m, &rm) {
            if panneau_ecarte {
                let _ = bascule::renommer(&rp, &p);
            }
            return Err(echec(Etape::Desinstallation, Code::Verrouille, format!("Le moteur SmartCut est utilisé ({}) : une analyse est peut-être en cours. Ferme Premiere Pro et les fenêtres de l'Explorateur ouvertes sur ce dossier, puis réessaie ; rien n'a été retiré.", e.kind())));
        }
        moteur_ecarte = true;
    }
    for (ecarte, x, cible) in [(panneau_ecarte, &rp, &p), (moteur_ecarte, &rm, &m)] {
        if ecarte {
            match bascule::retirer(x) {
                Ok(()) => r.retires.push(cible.display().to_string()),
                Err(e) => r.restes.push(format!("{} ({})", x.display(), e.kind())),
            }
        }
    }
    let _ = bascule::retirer(&bascule::chemin_releve(emp));
    let _ = std::fs::remove_file(emp.smartcut().join("essai-installation.json"));
    if supprimer_donnees {
        for d in [emp.smartcut(), emp.smartcut_reglages()] {
            if d.exists() {
                match bascule::retirer(&d) {
                    Ok(()) => r.retires.push(d.display().to_string()),
                    Err(e) => r.restes.push(format!("{} ({})", d.display(), e.kind())),
                }
            }
        }
    } else {
        essai::noter(emp, &format!("AETHRYON SmartCut désinstallé par AETHRYON Desktop {} (cache, exports, rapports et réglages gardés).", crate::VERSION));
        for d in [emp.smartcut(), emp.smartcut_reglages()] {
            if d.exists() {
                r.gardes.push(d.display().to_string());
            }
        }
    }
    crate::journal::info("smartcut", &format!("SmartCut désinstallé : {} retiré(s), {} gardé(s), {} reste(s)", r.retires.len(), r.gardes.len(), r.restes.len()));
    Ok(r)
}
