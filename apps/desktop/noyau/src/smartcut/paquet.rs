//! Le paquet SmartCut (archive ZIP téléchargée, sur le disque) : examen, puis extraction sûre.
//!
//! Examen (`examiner`, sans rien écrire, sans décompresser d'autre fichier que SHA256SUMS et le manifeste) :
//! - nombre d'entrées, taille de chaque fichier et taille dépliée totale bornés (`Bornes`) ;
//! - chaque nom passe `aethryon_archive_extension::chemin_sur` : ni chemin absolu, ni lecteur, ni `..`, ni barre
//!   oblique inverse, ni nom réservé de Windows ; aucun lien symbolique ni fichier spécial ; aucun chiffrement ;
//!   compression « stockée » ou « deflate » seulement ; aucun doublon (à la casse près), aucun fichier qui porte le nom
//!   d'un dossier ;
//! - un seul dossier racine, celui du nom du fichier (`AETHRYON-SmartCut-0.2.0-beta/`) ;
//! - `SHA256SUMS` à la racine : une ligne « empreinte, deux espaces, chemin » par fichier ; il doit nommer CHAQUE
//!   fichier de l'archive (sauf lui-même), sans fichier en trop ni manquant ;
//! - manifeste du panneau : `ExtensionBundleId` = `fr.aethryon.smartcut`, `ExtensionBundleVersion` = la version
//!   annoncée ; fichiers indispensables présents (signature du panneau, média d'essai, Python, FFmpeg, moteur.json).
//!
//! Extraction (`extraire`) : chaque fichier est décompressé en flux (borné à sa taille déclarée), son SHA-256 comparé
//! à SHA256SUMS ; seuls `extension/fr.aethryon.smartcut/` (le panneau) et `moteur/` sont écrits, dans des dossiers de
//! préparation neufs. Les scripts du paquet (`Installer.cmd`, `outils/*.ps1`…) sont vérifiés mais JAMAIS écrits ni
//! lancés : l'installation est refaite en Rust. Puis relecture : chaque dossier préparé contient exactement les
//! fichiers attendus, à la bonne taille.

use super::{Bornes, ID_PANNEAU};
use aethryon_archive_extension::chemin_sur;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::{Read, Seek, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

/// Dossiers de l'archive installés par AETHRYON Desktop.
pub const PREFIXE_PANNEAU: &str = "extension/fr.aethryon.smartcut/";
pub const PREFIXE_MOTEUR: &str = "moteur/";
/// Fichiers sans lesquels l'installation n'a pas de sens (chemins relatifs à leur partie).
pub const ESSENTIELS_PANNEAU: [&str; 4] = ["CSXS/manifest.xml", "META-INF/signatures.xml", "client/index.html", "diagnostic/essai-smartcut.mp4"];
pub const ESSENTIELS_MOTEUR: [&str; 4] = ["moteur.json", "python/python.exe", "ffmpeg/bin/ffmpeg.exe", "ffmpeg/bin/ffprobe.exe"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Partie {
    Panneau,
    Moteur,
}

/// Une entrée de l'archive retenue par l'examen.
#[derive(Clone, Debug)]
pub struct Entree {
    pub index: usize,
    /// Chemin relatif à la racine de l'archive (`moteur/python/python.exe`).
    pub chemin: String,
    pub taille: u64,
    pub dossier: bool,
    /// Partie installée et chemin relatif à elle (`python/python.exe`), ou `None` (vérifié, pas installé).
    pub partie: Option<(Partie, String)>,
}

/// Résultat de l'examen : ce que l'archive contient et ce qui sera installé.
#[derive(Clone, Debug)]
pub struct Plan {
    pub racine: String,
    pub version: String,
    /// SHA256SUMS : chemin relatif à la racine → empreinte.
    pub sommes: BTreeMap<String, String>,
    pub entrees: Vec<Entree>,
    /// Fichiers installés de chaque partie : chemin relatif → (empreinte, taille).
    pub panneau: BTreeMap<String, (String, u64)>,
    pub moteur: BTreeMap<String, (String, u64)>,
    /// Octets dépliés : toute l'archive, et ce qui sera écrit.
    pub deplie: u64,
    pub a_ecrire: u64,
    pub fichiers: u64,
}

fn lire_entree<R: Read + Seek>(z: &mut zip::ZipArchive<R>, index: usize, taille: u64, max: u64) -> Result<Vec<u8>, String> {
    if taille > max {
        return Err("fichier trop grand".into());
    }
    let mut f = z.by_index(index).map_err(|e| format!("illisible ({e})"))?;
    let mut d = Vec::with_capacity(taille as usize);
    (&mut f).take(taille + 1).read_to_end(&mut d).map_err(|e| format!("illisible ({e})"))?;
    if d.len() as u64 != taille {
        return Err("taille différente de celle de l'archive".into());
    }
    Ok(d)
}

/// SHA256SUMS : « <64 hex minuscules><deux espaces><chemin relatif> » par ligne (smartcut/paquet/construire.py).
pub fn lire_sommes(octets: &[u8], entrees_max: usize) -> Result<BTreeMap<String, String>, String> {
    let texte = std::str::from_utf8(crate::atomique::sans_bom(octets)).map_err(|_| "SHA256SUMS n'est pas du texte UTF-8.".to_string())?;
    let mut s = BTreeMap::new();
    let mut vus = BTreeSet::new();
    for (i, ligne) in texte.lines().enumerate() {
        let ligne = ligne.strip_suffix('\r').unwrap_or(ligne);
        if ligne.is_empty() {
            continue;
        }
        let refus = || format!("SHA256SUMS, ligne {} : illisible.", i + 1);
        let (h, chemin) = (ligne.get(..64).ok_or_else(refus)?, ligne.get(64..).and_then(|r| r.strip_prefix("  ")).ok_or_else(refus)?);
        if !h.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f')) {
            return Err(refus());
        }
        let sur = chemin_sur(chemin).map_err(|_| format!("SHA256SUMS, ligne {} : chemin refusé.", i + 1))?;
        if sur != chemin || chemin == "SHA256SUMS" {
            return Err(format!("SHA256SUMS, ligne {} : chemin refusé.", i + 1));
        }
        if !vus.insert(chemin.to_lowercase()) {
            return Err(format!("SHA256SUMS, ligne {} : chemin en double.", i + 1));
        }
        s.insert(chemin.to_string(), h.to_string());
        if s.len() > entrees_max {
            return Err("SHA256SUMS : trop de lignes.".into());
        }
    }
    if s.is_empty() {
        return Err("SHA256SUMS est vide.".into());
    }
    Ok(s)
}

/// Examine l'archive sans rien écrire. `racine` : dossier racine attendu ; `version` : version annoncée (manifeste).
pub fn examiner<R: Read + Seek>(z: &mut zip::ZipArchive<R>, racine: &str, version: &str, b: &Bornes) -> Result<Plan, String> {
    if z.is_empty() || z.len() > b.entrees {
        return Err(format!("Archive vide ou trop d'entrées ({} pour {} au plus).", z.len(), b.entrees));
    }
    let prefixe = format!("{racine}/");
    let mut entrees = Vec::with_capacity(z.len());
    let mut vus = BTreeSet::new();
    let mut deplie = 0u64;
    for i in 0..z.len() {
        let f = z.by_index_raw(i).map_err(|e| format!("Entrée {i} illisible ({e})."))?;
        let chemin = chemin_sur(f.name())?;
        if f.encrypted() {
            return Err(format!("Entrée chiffrée refusée : « {chemin} »."));
        }
        let mode = f.unix_mode().unwrap_or(0) & 0o170000;
        if f.is_symlink() || (mode != 0 && mode != 0o100000 && mode != 0o040000) {
            return Err(format!("Lien symbolique ou fichier spécial refusé dans l'archive : « {chemin} »."));
        }
        if !matches!(f.compression(), zip::CompressionMethod::Stored | zip::CompressionMethod::Deflated) {
            return Err(format!("Compression non prise en charge pour « {chemin} »."));
        }
        let dossier = f.is_dir() || mode == 0o040000;
        if chemin == racine && dossier {
            continue;
        }
        let Some(rel) = chemin.strip_prefix(&prefixe) else {
            return Err(format!("Entrée hors du dossier « {racine} » : « {chemin} »."));
        };
        if !vus.insert(chemin.to_lowercase()) {
            return Err(format!("Entrée en double dans l'archive : « {chemin} »."));
        }
        let taille = if dossier { 0 } else { f.size() };
        if taille > b.fichier {
            return Err(format!("« {rel} » est trop grand une fois décompressé ({taille} octets)."));
        }
        deplie += taille;
        if deplie > b.deplie {
            return Err("Archive trop grande une fois décompressée.".into());
        }
        let partie = if let Some(r) = rel.strip_prefix(PREFIXE_PANNEAU) {
            Some((Partie::Panneau, r.to_string()))
        } else {
            rel.strip_prefix(PREFIXE_MOTEUR).map(|r| (Partie::Moteur, r.to_string()))
        };
        entrees.push(Entree { index: i, chemin: rel.to_string(), taille, dossier, partie });
    }
    // Un fichier ne peut pas porter le nom d'un dossier (« a » et « a/b »).
    let fichiers_bas: BTreeSet<String> = entrees.iter().filter(|e| !e.dossier).map(|e| e.chemin.to_lowercase()).collect();
    for e in &entrees {
        let bas = e.chemin.to_lowercase();
        let mut p = bas.as_str();
        while let Some(i) = p.rfind('/') {
            p = &p[..i];
            if fichiers_bas.contains(p) {
                return Err(format!("« {p} » est à la fois un fichier et un dossier dans l'archive."));
            }
        }
    }
    // SHA256SUMS : chaque fichier, sans fichier en trop ni manquant.
    let sommes_e = entrees.iter().find(|e| e.chemin == "SHA256SUMS" && !e.dossier).cloned().ok_or("SHA256SUMS absent de la racine de l'archive.")?;
    let sommes = lire_sommes(&lire_entree(z, sommes_e.index, sommes_e.taille, b.sommes).map_err(|e| format!("SHA256SUMS : {e}."))?, b.entrees)?;
    let presents: BTreeSet<&str> = entrees.iter().filter(|e| !e.dossier && e.chemin != "SHA256SUMS").map(|e| e.chemin.as_str()).collect();
    if let Some(x) = presents.iter().find(|c| !sommes.contains_key(**c)) {
        return Err(format!("Fichier de l'archive absent de SHA256SUMS : « {x} » : rien n'est installé."));
    }
    if let Some(x) = sommes.keys().find(|c| !presents.contains(c.as_str())) {
        return Err(format!("Fichier de SHA256SUMS absent de l'archive : « {x} » : rien n'est installé."));
    }
    // Fichiers indispensables.
    for (prefixe, liste) in [(PREFIXE_PANNEAU, &ESSENTIELS_PANNEAU), (PREFIXE_MOTEUR, &ESSENTIELS_MOTEUR)] {
        for x in liste {
            let c = format!("{prefixe}{x}");
            if !presents.contains(c.as_str()) {
                return Err(format!("Paquet incomplet : « {c} » manque."));
            }
        }
    }
    // Manifeste du panneau : identifiant et version.
    let m = entrees.iter().find(|e| e.chemin == format!("{PREFIXE_PANNEAU}CSXS/manifest.xml")).cloned().ok_or("Manifeste du panneau absent.")?;
    let xml = lire_entree(z, m.index, m.taille, b.manifeste).map_err(|e| format!("Manifeste du panneau : {e}."))?;
    let xml = String::from_utf8(xml).map_err(|_| "Manifeste du panneau illisible (UTF-8).".to_string())?;
    let id = crate::panneau::attribut_manifeste_cep(&xml, "ExtensionBundleId");
    if id.as_deref() != Some(ID_PANNEAU) {
        return Err(format!("Ce paquet n'est pas AETHRYON SmartCut (identifiant {}).", id.unwrap_or_else(|| "illisible".into())));
    }
    let v = crate::panneau::version_manifeste_cep(&xml).ok_or("Version du panneau illisible.")?;
    if v != version {
        return Err(format!("Le paquet contient la version {v}, {version} annoncée : rien n'est installé."));
    }
    let mut panneau = BTreeMap::new();
    let mut moteur = BTreeMap::new();
    let mut a_ecrire = 0;
    for e in entrees.iter().filter(|e| !e.dossier) {
        if let Some((p, r)) = &e.partie {
            let h = sommes[&e.chemin].clone();
            a_ecrire += e.taille;
            match p {
                Partie::Panneau => panneau.insert(r.clone(), (h, e.taille)),
                Partie::Moteur => moteur.insert(r.clone(), (h, e.taille)),
            };
        }
    }
    let fichiers = presents.len() as u64 + 1;
    Ok(Plan { racine: racine.into(), version: v, sommes, entrees, panneau, moteur, deplie, a_ecrire, fichiers })
}

/// Chemin d'un fichier relatif (« a/b/c ») sous `base`, composant par composant (déjà vérifié par `chemin_sur`).
pub fn chemin_sous(base: &Path, relatif: &str) -> PathBuf {
    relatif.split('/').fold(base.to_path_buf(), |b, x| b.join(x))
}

/// Avancement de l'extraction : (octets dépliés lus, total, fichiers vérifiés, total des fichiers).
pub type AvanceExtraction<'a> = &'a mut dyn FnMut(u64, u64, u64, u64);

/// Décompresse chaque entrée, compare son SHA-256 à SHA256SUMS, écrit le panneau dans `prep_panneau` et le moteur dans
/// `prep_moteur` (dossiers créés ici, qui ne doivent pas exister). `annule` est lu entre deux blocs de 1 Mio.
pub fn extraire<R: Read + Seek>(z: &mut zip::ZipArchive<R>, plan: &Plan, prep_panneau: &Path, prep_moteur: &Path, annule: &AtomicBool, avance: AvanceExtraction) -> Result<(), String> {
    for p in [prep_panneau, prep_moteur] {
        fs::create_dir_all(p.parent().unwrap_or(p)).map_err(|e| format!("Dossier de préparation inaccessible ({}).", e.kind()))?;
        fs::create_dir(p).map_err(|e| format!("Préparation impossible : {} ({}).", p.display(), e.kind()))?;
    }
    let (mut lus, mut verifies) = (0u64, 0u64);
    let mut bloc = vec![0u8; 1024 * 1024];
    for e in &plan.entrees {
        if annule.load(Ordering::SeqCst) {
            return Err("Installation annulée.".into());
        }
        let cible = e.partie.as_ref().map(|(p, r)| chemin_sous(if *p == Partie::Panneau { prep_panneau } else { prep_moteur }, r));
        if e.dossier {
            if let Some(c) = cible {
                fs::create_dir_all(&c).map_err(|x| format!("Dossier « {} » impossible ({}).", e.chemin, x.kind()))?;
            }
            continue;
        }
        let mut f = z.by_index(e.index).map_err(|x| format!("« {} » illisible ({x}).", e.chemin))?;
        let mut sortie = match &cible {
            Some(c) => {
                if let Some(d) = c.parent() {
                    fs::create_dir_all(d).map_err(|x| format!("Dossier de « {} » impossible ({}).", e.chemin, x.kind()))?;
                }
                Some(fs::OpenOptions::new().write(true).create_new(true).open(c).map_err(|x| format!("Écriture de « {} » impossible ({}).", e.chemin, x.kind()))?)
            }
            None => None,
        };
        let mut h = Sha256::new();
        let mut n = 0u64;
        let mut lecteur = (&mut f).take(e.taille + 1);
        loop {
            let k = lecteur.read(&mut bloc).map_err(|x| format!("« {} » illisible dans l'archive ({x}).", e.chemin))?;
            if k == 0 {
                break;
            }
            n += k as u64;
            if n > e.taille {
                return Err(format!("« {} » est plus grand que ce que l'archive déclare.", e.chemin));
            }
            h.update(&bloc[..k]);
            if let Some(s) = sortie.as_mut() {
                s.write_all(&bloc[..k]).map_err(|x| match x.kind() {
                    std::io::ErrorKind::StorageFull => "Disque plein pendant l'installation.".to_string(),
                    k => format!("Écriture de « {} » impossible ({k}).", e.chemin),
                })?;
            }
            lus += k as u64;
            if annule.load(Ordering::SeqCst) {
                return Err("Installation annulée.".into());
            }
            avance(lus, plan.deplie, verifies, plan.fichiers);
        }
        if n != e.taille {
            return Err(format!("« {} » : taille différente de celle de l'archive.", e.chemin));
        }
        let obtenu: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if e.chemin != "SHA256SUMS" && plan.sommes.get(&e.chemin) != Some(&obtenu) {
            return Err(format!("« {} » ne correspond pas à SHA256SUMS : paquet altéré, rien n'est installé.", e.chemin));
        }
        if let Some(s) = sortie.as_mut() {
            s.sync_all().map_err(|x| format!("Écriture de « {} » impossible ({}).", e.chemin, x.kind()))?;
        }
        verifies += 1;
        avance(lus, plan.deplie, verifies, plan.fichiers);
    }
    relire(prep_panneau, &plan.panneau)?;
    relire(prep_moteur, &plan.moteur)?;
    Ok(())
}

/// Fichiers ordinaires sous `dossier` (chemins relatifs POSIX), liens et fichiers spéciaux signalés.
pub fn lister(dossier: &Path) -> Result<BTreeMap<String, u64>, String> {
    let mut v = BTreeMap::new();
    let mut pile = vec![(dossier.to_path_buf(), String::new())];
    while let Some((d, prefixe)) = pile.pop() {
        for x in fs::read_dir(&d).map_err(|e| format!("{} illisible ({}).", d.display(), e.kind()))? {
            let x = x.map_err(|e| format!("{} illisible ({}).", d.display(), e.kind()))?;
            let nom = x.file_name().to_string_lossy().into_owned();
            let rel = if prefixe.is_empty() { nom } else { format!("{prefixe}/{nom}") };
            let m = fs::symlink_metadata(x.path()).map_err(|e| format!("{rel} illisible ({}).", e.kind()))?;
            if m.file_type().is_symlink() {
                return Err(format!("Lien inattendu : « {rel} »."));
            } else if m.is_dir() {
                pile.push((x.path(), rel));
            } else {
                v.insert(rel, m.len());
            }
        }
    }
    Ok(v)
}

/// Relecture d'un dossier préparé : exactement les fichiers attendus (rien de plus, rien de moins), à la bonne taille.
fn relire(dossier: &Path, attendus: &BTreeMap<String, (String, u64)>) -> Result<(), String> {
    let trouves = lister(dossier)?;
    if let Some(x) = trouves.keys().find(|k| !attendus.contains_key(*k)) {
        return Err(format!("Fichier inattendu après extraction : « {x} »."));
    }
    for (c, (_, t)) in attendus {
        match trouves.get(c) {
            None => return Err(format!("« {c} » absent après extraction (un antivirus l'a-t-il retiré ?).")),
            Some(n) if n != t => return Err(format!("« {c} » n'a pas la bonne taille après extraction.")),
            _ => {}
        }
    }
    Ok(())
}

/// SHA-256 d'un fichier du disque (lecture en flux).
pub fn sha256_fichier(p: &Path) -> std::io::Result<String> {
    let mut f = fs::File::open(p)?;
    let mut h = Sha256::new();
    let mut bloc = vec![0u8; 1024 * 1024];
    loop {
        let n = f.read(&mut bloc)?;
        if n == 0 {
            break;
        }
        h.update(&bloc[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}
