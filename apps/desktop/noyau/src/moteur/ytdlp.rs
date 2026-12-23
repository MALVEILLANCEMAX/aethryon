//! yt-dlp officiel, tenu à jour : `R\moteur\yt-dlp\<version>\` (archive « dossier », bien plus rapide à lancer que
//! l'exécutable unique) et `actif.json`, seul fichier qui dit quelle version sert. La bascule est son remplacement
//! atomique ; la version précédente reste là pour le retour arrière.
//!
//! 1. version : redirection de `https://github.com/yt-dlp/yt-dlp/releases/latest` vers `/releases/tag/<version>` ;
//! 2. `SHA2-256SUMS` de CETTE version, puis l'archive, reçue au fil de l'eau et comparée ;
//! 3. archive examinée entrée par entrée (chemins, liens, tailles), dépliée dans son dossier ;
//! 4. `--version` lancé pour de vrai : une version qui ne démarre pas n'est jamais activée.
//!
//! HTTPS seulement ; les redirections de GitHub ne mènent qu'à `*.githubusercontent.com`. L'empreinte vient du même
//! endroit que l'archive : elle protège d'un fichier abîmé ou tronqué, pas d'une publication compromise d'yt-dlp.

use super::processus::{self, Fin};
use crate::atomique;
use crate::reseau::{self, Racines};
use crate::smartcut::{bascule, paquet};
use aethryon_archive_extension::chemin_sur;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::cmp::Ordering as Ordre;
use std::collections::BTreeSet;
use std::ffi::OsString;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

const STABLE: &str = "https://github.com/yt-dlp/yt-dlp/releases";
/// Canal quotidien d'yt-dlp : essayé seulement quand la version stable la plus récente échoue.
const NIGHTLY: &str = "https://github.com/yt-dlp/yt-dlp-nightly-builds/releases";
const ARCHIVE: &str = if cfg!(windows) { "yt-dlp_win.zip" } else { "yt-dlp_linux.zip" };
const EXE: &str = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp_linux" };
/// Nom neutre : GitHub n'a pas à savoir quelle application demande.
const AGENT: &str = "yt-dlp-fetch/1";
const SOMMES_MAX: u64 = 64 * 1024;
/// 24 Mo le 2026-12-12 sous Windows (41 Mo dépliés, 146 entrées).
const ARCHIVE_MAX: u64 = 80 * 1024 * 1024;
const DEPLIE_MAX: u64 = 400 * 1024 * 1024;
const ENTREES_MAX: usize = 2000;
/// Archive et dossier déplié, avec de la marge.
pub const ESPACE: u64 = 300 * 1024 * 1024;
/// Premier lancement : l'antivirus examine chaque DLL.
const DELAI_ESSAI: Duration = Duration::from_secs(120);

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Canal {
    Stable,
    Nightly,
}

#[derive(Clone, Debug)]
pub struct Source {
    racines: Racines,
    stable: String,
    nightly: String,
    /// Essais : serveur local, seul hôte admis dans les redirections (production : `*.githubusercontent.com`).
    local: Option<String>,
}

impl Source {
    pub fn production() -> Source {
        Source { racines: Racines::Mozilla, stable: STABLE.into(), nightly: NIGHTLY.into(), local: None }
    }
    /// `<base>stable/releases` et `<base>nightly/releases` ; les liens de vidéos locaux sont alors acceptés.
    #[cfg(any(test, feature = "essais"))]
    pub fn essai(base: &str, autorite_der: Vec<u8>) -> Source {
        let b = base.trim_end_matches('/');
        Source { racines: Racines::Essai(autorite_der), stable: format!("{b}/stable/releases"), nightly: format!("{b}/nightly/releases"), local: Some(format!("{b}/")) }
    }
    /// Banc : `AETHRYON_ESSAI_MOTEUR_BASE` (https://…/) et `AETHRYON_ESSAI_MOTEUR_CA` (PEM de l'autorité locale). Sans
    /// elles : production.
    #[cfg(feature = "essais")]
    pub fn depuis_environnement() -> Source {
        let (Some(base), Some(ca)) = (std::env::var("AETHRYON_ESSAI_MOTEUR_BASE").ok(), std::env::var("AETHRYON_ESSAI_MOTEUR_CA").ok()) else {
            return Source::production();
        };
        let pem = std::fs::read(ca).unwrap_or_default();
        Source::essai(&base, ureq::tls::Certificate::from_pem(&pem).map(|c| c.der().to_vec()).unwrap_or_default())
    }
    pub fn est_essai(&self) -> bool {
        self.local.is_some()
    }
    fn base(&self, c: Canal) -> &str {
        if c == Canal::Stable { &self.stable } else { &self.nightly }
    }
    fn redirection_admise(&self, url: &str) -> bool {
        if let Some(l) = &self.local {
            return url.starts_with(l);
        }
        let hote = url.strip_prefix("https://").unwrap_or("").split(['/', '?', '#']).next().unwrap_or("");
        hote.strip_suffix(".githubusercontent.com").is_some_and(|h| !h.is_empty() && h.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
    }
}

/// `R\moteur\yt-dlp\actif.json`.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Actif {
    pub schema: u32,
    pub version: String,
    #[serde(default)]
    pub precedente: Option<String>,
    /// Dernière lecture réussie de la version stable la plus récente.
    #[serde(default)]
    pub verifie_le: Option<String>,
    /// Dernière recherche dans le canal quotidien (après un échec).
    #[serde(default)]
    pub nightly_le: Option<String>,
}

/// `AAAA.MM.JJ`, plus un numéro dans le canal quotidien. Sert aussi de nom de dossier : rien d'autre n'est accepté.
pub fn version_valide(v: &str) -> bool {
    let p: Vec<&str> = v.split('.').collect();
    let chiffres = |s: &str, n: std::ops::RangeInclusive<usize>| n.contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit());
    (p.len() == 3 || (p.len() == 4 && chiffres(p[3], 1..=6))) && chiffres(p[0], 4..=4) && chiffres(p[1], 2..=2) && chiffres(p[2], 2..=2)
}

/// Compare deux versions valides, nombre par nombre (`2026.12.12` < `2026.12.12.232701` < `2026.12.13`).
pub fn comparer(a: &str, b: &str) -> Ordre {
    let n = |v: &str| v.split('.').map(|x| x.parse::<u32>().unwrap_or(0)).collect::<Vec<_>>();
    n(a).cmp(&n(b))
}

/// Dossier des versions, `R\moteur\yt-dlp`.
#[derive(Clone, Debug)]
pub struct Depot(pub PathBuf);

impl Depot {
    pub fn lire(&self) -> Option<Actif> {
        atomique::lire_json::<Actif>(&self.0.join("actif.json")).ok().filter(|a| version_valide(&a.version) && a.precedente.as_deref().is_none_or(version_valide))
    }
    pub fn ecrire(&self, a: &Actif) -> Result<(), String> {
        atomique::ecrire_json(&self.0.join("actif.json"), a, true).map_err(|e| format!("Moteur non enregistré ({}).", e.kind()))
    }
    pub fn exe(&self, version: &str) -> PathBuf {
        self.0.join(version).join(EXE)
    }
    pub fn present(&self, version: &str) -> bool {
        version_valide(version) && self.exe(version).is_file()
    }
    /// Version à employer : l'active, ou la précédente si l'active a disparu (antivirus, dossier abîmé).
    pub fn utilisable(&self) -> Option<Actif> {
        let a = self.lire()?;
        if self.present(&a.version) {
            return Some(a);
        }
        let p = a.precedente.clone().filter(|p| self.present(p))?;
        Some(Actif { version: p, precedente: None, verifie_le: None, ..a })
    }
    /// Retire les versions qui ne servent plus (ni active, ni précédente).
    pub fn elaguer(&self) {
        let Some(a) = self.lire() else { return };
        for e in fs::read_dir(&self.0).into_iter().flatten().flatten() {
            let nom = e.file_name().to_string_lossy().into_owned();
            if version_valide(&nom) && nom != a.version && Some(&nom) != a.precedente.as_ref() {
                let _ = bascule::retirer(&e.path());
            }
        }
    }
    /// La version démarre et se nomme comme prévu.
    pub fn essayer(&self, version: &str, arret: &dyn Fn() -> bool) -> Result<(), String> {
        let args = ["--ignore-config", "--no-plugin-dirs", "--version"].map(OsString::from);
        let bloque = |cause: String| format!("Le moteur ne démarre pas ({cause}) : autorise le dossier « {} » dans ton antivirus, puis répare le moteur.", self.0.display());
        let (fin, so, _) = processus::sortie(&self.exe(version), &args, &self.0.join(version), DELAI_ESSAI, arret).map_err(|e| bloque(e.kind().to_string()))?;
        match fin {
            Fin::Code(Some(0)) if so.trim() == version => Ok(()),
            Fin::Code(c) => Err(bloque(format!("code {}", c.unwrap_or(-1)))),
            Fin::Arretee | Fin::Muette => Err(bloque("délai dépassé".into())),
        }
    }
}

/// Réponse 200 d'une adresse de GitHub, redirections contrôlées une par une.
fn ouvrir(src: &Source, url: &str, delai: Duration) -> Result<ureq::http::Response<ureq::Body>, String> {
    let agent = reseau::agent(&src.racines, delai);
    let mut url = url.to_string();
    for _ in 0..4 {
        let r = demander(&agent, &url)?;
        match r.status().as_u16() {
            200 => return Ok(r),
            300..=399 => {
                url = adresse(&r).filter(|v| src.redirection_admise(v)).ok_or("Redirection refusée : yt-dlp ne vient que de GitHub.")?;
            }
            404 => return Err("Cette version d'yt-dlp n'est plus sur GitHub.".into()),
            s => return Err(format!("GitHub répond {s}.")),
        }
    }
    Err("GitHub redirige trop de fois.".into())
}

fn demander(agent: &ureq::Agent, url: &str) -> Result<ureq::http::Response<ureq::Body>, String> {
    agent.get(url).header("User-Agent", AGENT).header("Accept", "*/*").call().map_err(|e| reseau::message(&e))
}

fn adresse(r: &ureq::http::Response<ureq::Body>) -> Option<String> {
    r.headers().get("location").and_then(|h| h.to_str().ok()).map(String::from)
}

/// Version la plus récente du canal : lue dans la redirection, sans la suivre.
pub fn derniere(src: &Source, canal: Canal) -> Result<String, String> {
    let base = src.base(canal);
    let r = demander(&reseau::agent(&src.racines, Duration::from_secs(30)), &format!("{base}/latest"))?;
    adresse(&r).and_then(|v| v.strip_prefix(&format!("{base}/tag/")).filter(|v| version_valide(v)).map(String::from)).ok_or_else(|| format!("GitHub ne donne pas la version d'yt-dlp (réponse {}).", r.status().as_u16()))
}

/// Empreinte de `fichier` dans SHA2-256SUMS (`<64 hexadécimaux>  <nom>`), une seule ligne à ce nom.
fn empreinte(sommes: &str, fichier: &str) -> Option<String> {
    let mut l = sommes.lines().filter_map(|l| l.trim_end().split_once("  ")).filter(|(_, n)| *n == fichier).map(|(h, _)| h.to_ascii_lowercase());
    let h = l.next().filter(|h| h.len() == 64 && h.bytes().all(|b| b.is_ascii_hexdigit()))?;
    l.next().is_none().then_some(h)
}

/// Où en est l'installation, remis au fil de l'eau : octets reçus et total annoncé, puis vérification.
pub enum Pas {
    Recu(u64, u64),
    Verification,
}

/// Télécharge, vérifie et déplie `version` dans son dossier (vidé d'abord). Ne l'active pas.
pub fn telecharger(src: &Source, canal: Canal, version: &str, depot: &Depot, arret: &dyn Fn() -> bool, pas: &mut dyn FnMut(Pas)) -> Result<(), String> {
    let base = format!("{}/download/{version}", src.base(canal));
    let mut sommes = String::new();
    ouvrir(src, &format!("{base}/SHA2-256SUMS"), Duration::from_secs(60))?.body_mut().with_config().limit(SOMMES_MAX).reader().read_to_string(&mut sommes).map_err(|_| "Liste des empreintes d'yt-dlp illisible.")?;
    let attendue = empreinte(&sommes, ARCHIVE).ok_or("Empreinte d'yt-dlp absente de la publication.")?;
    fs::create_dir_all(&depot.0).map_err(ecriture)?;
    let archive = depot.0.join(format!("{version}.zip.tmp"));
    let r = recevoir(src, &format!("{base}/{ARCHIVE}"), &archive, arret, pas).and_then(|obtenue| {
        if obtenue != attendue {
            return Err("Le fichier reçu ne correspond pas à l'empreinte publiée par yt-dlp : rien n'est installé.".into());
        }
        pas(Pas::Verification);
        deplier(&archive, &depot.0.join(version), arret)
    });
    let _ = fs::remove_file(&archive);
    if r.is_err() {
        let _ = bascule::retirer(&depot.0.join(version));
    }
    r
}

fn ecriture(e: std::io::Error) -> String {
    match e.kind() {
        std::io::ErrorKind::StorageFull => "Disque plein : libère de la place, puis répare le moteur.".into(),
        k => format!("Écriture impossible dans le dossier du moteur ({k}) : autorise AETHRYON Desktop dans ton antivirus, puis répare le moteur."),
    }
}

fn recevoir(src: &Source, url: &str, fichier: &Path, arret: &dyn Fn() -> bool, pas: &mut dyn FnMut(Pas)) -> Result<String, String> {
    let mut r = ouvrir(src, url, Duration::from_secs(30 * 60))?;
    let total = r.body().content_length().filter(|n| *n <= ARCHIVE_MAX).ok_or("Taille d'yt-dlp inattendue : téléchargement refusé.")?;
    let mut lecteur = r.body_mut().with_config().limit(total + 1).reader();
    let mut f = fs::File::create(fichier).map_err(ecriture)?;
    let mut h = Sha256::new();
    let mut bloc = vec![0u8; 128 * 1024];
    let mut recus = 0u64;
    loop {
        if arret() {
            return Err("Installation arrêtée.".into());
        }
        let n = lecteur.read(&mut bloc).map_err(|_| "Connexion interrompue pendant le téléchargement du moteur.")?;
        if n == 0 {
            break;
        }
        recus += n as u64;
        h.update(&bloc[..n]);
        f.write_all(&bloc[..n]).map_err(ecriture)?;
        pas(Pas::Recu(recus, total));
    }
    if recus != total {
        return Err("Connexion interrompue pendant le téléchargement du moteur.".into());
    }
    f.sync_all().map_err(ecriture)?;
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// Examine toute l'archive avant d'écrire quoi que ce soit, puis la déplie.
fn deplier(archive: &Path, vers: &Path, arret: &dyn Fn() -> bool) -> Result<(), String> {
    let refus = |m: &str| format!("Archive d'yt-dlp refusée : {m}.");
    let mut z = zip::ZipArchive::new(fs::File::open(archive).map_err(ecriture)?).map_err(|_| refus("illisible"))?;
    if z.is_empty() || z.len() > ENTREES_MAX {
        return Err(refus("nombre de fichiers inattendu"));
    }
    let (mut vus, mut deplie, mut plan) = (BTreeSet::new(), 0u64, Vec::with_capacity(z.len()));
    for i in 0..z.len() {
        let f = z.by_index_raw(i).map_err(|_| refus("entrée illisible"))?;
        let chemin = chemin_sur(f.name().trim_end_matches('/'))?;
        let special = !matches!(f.unix_mode().unwrap_or(0) & 0o170000, 0 | 0o100000 | 0o040000);
        if f.encrypted() || f.is_symlink() || special || !vus.insert(chemin.to_lowercase()) {
            return Err(refus("fichier spécial, chiffré ou en double"));
        }
        deplie += f.size();
        if deplie > DEPLIE_MAX {
            return Err(refus("trop grande une fois dépliée"));
        }
        plan.push((i, chemin, f.size(), f.is_dir()));
    }
    if !plan.iter().any(|(_, c, _, dossier)| c == EXE && !dossier) {
        return Err(refus("yt-dlp n'y est pas"));
    }
    if vers.exists() {
        bascule::retirer(vers).map_err(ecriture)?;
    }
    fs::create_dir_all(vers).map_err(ecriture)?;
    for (i, chemin, taille, dossier) in plan {
        if arret() {
            return Err("Installation arrêtée.".into());
        }
        let cible = paquet::chemin_sous(vers, &chemin);
        if dossier {
            fs::create_dir_all(&cible).map_err(ecriture)?;
            continue;
        }
        fs::create_dir_all(cible.parent().unwrap_or(vers)).map_err(ecriture)?;
        let mut sortie = fs::OpenOptions::new().write(true).create_new(true).open(&cible).map_err(ecriture)?;
        let mut entree = z.by_index(i).map_err(|_| refus("entrée illisible"))?;
        let n = std::io::copy(&mut (&mut entree).take(taille + 1), &mut sortie).map_err(ecriture)?;
        if n != taille {
            return Err(refus("taille d'un fichier différente de celle annoncée"));
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(vers.join(EXE), fs::Permissions::from_mode(0o755)).map_err(ecriture)?;
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod essais {
    //! Faux yt-dlp publié sur un faux GitHub (HTTPS local) : archive et empreintes fabriquées.
    use super::*;
    use crate::reseau::serveur_essai::{Reponse, Serveur};

    pub fn archive(fichiers: &[(&str, &[u8])]) -> Vec<u8> {
        let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        for (nom, octets) in fichiers {
            w.start_file(*nom, zip::write::SimpleFileOptions::default()).unwrap();
            w.write_all(octets).unwrap();
        }
        w.finish().unwrap().into_inner()
    }

    pub fn hex(o: &[u8]) -> String {
        Sha256::digest(o).iter().map(|b| format!("{b:02x}")).collect()
    }

    /// Publie `octets` comme archive de `version`, version la plus récente du canal, par une redirection comme GitHub.
    pub fn publier(s: &Serveur, canal: &str, version: &str, octets: &[u8]) {
        let r = format!("/{canal}/releases");
        s.route(&format!("{r}/latest"), Reponse::Redirection(format!("{}{canal}/releases/tag/{version}", s.base)));
        s.route(&format!("{r}/download/{version}/SHA2-256SUMS"), Reponse::Redirection(format!("{}depot/{version}-sommes", s.base)));
        s.route(&format!("/depot/{version}-sommes"), Reponse::Ok(format!("{}  yt-dlp\n{}  {ARCHIVE}\n", "0".repeat(64), hex(octets)).into_bytes(), "text/plain"));
        s.route(&format!("{r}/download/{version}/{ARCHIVE}"), Reponse::Redirection(format!("{}depot/{version}-archive", s.base)));
        s.route(&format!("/depot/{version}-archive"), Reponse::Ok(octets.to_vec(), "application/octet-stream"));
    }

    pub fn source(s: &Serveur) -> Source {
        Source::essai(&s.base, s.autorite.clone())
    }

    /// Script qui répond comme yt-dlp : `--version`, sinon `corps`.
    #[cfg(unix)]
    pub fn script(version: &str, corps: &str) -> Vec<u8> {
        format!("#!/bin/sh\nfor a in \"$@\"; do [ \"$a\" = --version ] && echo {version} && exit 0; done\n{corps}\n").into_bytes()
    }
}

#[cfg(test)]
mod tests {
    use super::essais::*;
    use super::*;
    use crate::reseau::serveur_essai::{Reponse, Serveur};

    fn jamais() -> bool {
        false
    }

    #[test]
    fn versions_strictes_et_comparees() {
        for v in ["2026.12.12", "2026.12.22.232701", "2027.01.05"] {
            assert!(version_valide(v), "{v}");
        }
        for v in ["", "..", "2026.12", "2026.12.12.", "2026.12.12/..", "2026.1.12", "v2026.12.12", "2026.12.12.1234567", "2026.12.12.1.2", "２026.12.12"] {
            assert!(!version_valide(v), "{v}");
        }
        assert_eq!(comparer("2026.12.12", "2026.12.12.232701"), Ordre::Less);
        assert_eq!(comparer("2026.12.12.232701", "2026.12.13"), Ordre::Less);
        assert_eq!(comparer("2026.12.12.9", "2026.12.12.10"), Ordre::Less);
        assert_eq!(comparer("2027.01.05", "2026.12.30.1"), Ordre::Greater);
    }

    #[test]
    fn redirections_de_github_seulement() {
        let p = Source::production();
        for u in ["https://release-assets.githubusercontent.com/github-production-release-asset/1?x=y", "https://objects.githubusercontent.com/a"] {
            assert!(p.redirection_admise(u), "{u}");
        }
        for u in ["http://objects.githubusercontent.com/a", "https://githubusercontent.com/a", "https://objects.githubusercontent.com.exemple.org/a", "https://moi@objects.githubusercontent.com/a", "https://objects.githubusercontent.com:8443/a", "https://exemple.org/?.githubusercontent.com", "https://github.com/a", ""] {
            assert!(!p.redirection_admise(u), "{u}");
        }
        assert!(!p.est_essai());
    }

    #[test]
    fn installation_verifiee_puis_depliee() {
        let s = Serveur::demarrer();
        let zip = archive(&[(EXE, b"programme"), ("_internal/base.bin", &[7u8; 300_000])]);
        publier(&s, "stable", "2026.12.12", &zip);
        let src = source(&s);
        let d = tempfile::tempdir().unwrap();
        let depot = Depot(d.path().join("moteur").join("yt-dlp"));
        assert_eq!(derniere(&src, Canal::Stable).unwrap(), "2026.12.12");
        assert!(derniere(&src, Canal::Nightly).unwrap_err().contains("404"));
        let mut vus = Vec::new();
        telecharger(&src, Canal::Stable, "2026.12.12", &depot, &jamais, &mut |p| if let Pas::Recu(a, t) = p { vus.push((a, t)) }).unwrap();
        assert_eq!(vus.last(), Some(&(zip.len() as u64, zip.len() as u64)));
        assert!(depot.present("2026.12.12") && !depot.present("2026.12.13"));
        assert_eq!(fs::read(depot.0.join("2026.12.12").join("_internal").join("base.bin")).unwrap().len(), 300_000);
        assert_eq!(fs::read_dir(&depot.0).unwrap().count(), 1, "l'archive est retirée");
        assert!(depot.lire().is_none(), "installée, pas encore activée");
        // Réinstallation par-dessus un dossier abîmé.
        fs::write(depot.exe("2026.12.12"), b"abime").unwrap();
        telecharger(&src, Canal::Stable, "2026.12.12", &depot, &jamais, &mut |_| {}).unwrap();
        assert_eq!(fs::read(depot.exe("2026.12.12")).unwrap(), b"programme");
    }

    #[test]
    fn publication_douteuse_refusee_sans_trace() {
        let s = Serveur::demarrer();
        let src = source(&s);
        let d = tempfile::tempdir().unwrap();
        let depot = Depot(d.path().join("yt-dlp"));
        let bon = archive(&[(EXE, b"programme")]);
        let essai = |nom: &str, preparer: &dyn Fn(), attendu: &str| {
            publier(&s, "stable", "2026.12.12", &bon);
            preparer();
            let e = telecharger(&src, Canal::Stable, "2026.12.12", &depot, &jamais, &mut |_| {}).expect_err(nom);
            assert!(e.contains(attendu), "{nom} : {e}");
            assert!(!depot.present("2026.12.12") && fs::read_dir(&depot.0).map_or(0, |l| l.count()) == 0, "{nom} : rien ne reste");
        };
        essai("octet modifié", &|| s.route("/depot/2026.12.12-archive", Reponse::Ok([&bon[..bon.len() - 1], b"!"].concat(), "x")), "empreinte");
        essai("coupure", &|| s.route("/depot/2026.12.12-archive", Reponse::Coupee(bon[..20].to_vec(), bon.len() as u64)), "interrompue");
        essai("redirection ailleurs", &|| s.route(&format!("/stable/releases/download/2026.12.12/{ARCHIVE}"), Reponse::Redirection("https://exemple.org/x.zip".into())), "Redirection refusée");
        essai("empreinte absente", &|| s.route("/depot/2026.12.12-sommes", Reponse::Ok(format!("{}  autre.zip\n", hex(&bon)).into_bytes(), "x")), "absente");
        essai("empreinte en double", &|| s.route("/depot/2026.12.12-sommes", Reponse::Ok(format!("{0}  {ARCHIVE}\n{0}  {ARCHIVE}\n", hex(&bon)).into_bytes(), "x")), "absente");
        for (nom, z, attendu) in [
            ("sortie du dossier", archive(&[(EXE, b"x"), ("../evade.txt", b"x")]), "refusée"),
            ("sans yt-dlp", archive(&[("autre.exe", b"x")]), "n'y est pas"),
            ("pas une archive", b"PK rien".to_vec(), "illisible"),
        ] {
            essai(nom, &|| publier(&s, "stable", "2026.12.12", &z), attendu);
        }
        s.route("/stable/releases/latest", Reponse::Redirection("https://exemple.org/releases/tag/2026.12.12".into()));
        assert!(derniere(&src, Canal::Stable).is_err());
        s.route("/stable/releases/latest", Reponse::Redirection(format!("{}stable/releases/tag/../../x", s.base)));
        assert!(derniere(&src, Canal::Stable).is_err());
        let mut n = 0;
        publier(&s, "stable", "2026.12.12", &bon);
        assert!(telecharger(&src, Canal::Stable, "2026.12.12", &depot, &|| true, &mut |_| n += 1).unwrap_err().contains("arrêtée"));
        assert!(!depot.present("2026.12.12") && n == 0);
    }

    #[test]
    fn retour_a_la_version_precedente_et_elagage() {
        let d = tempfile::tempdir().unwrap();
        let depot = Depot(d.path().join("yt-dlp"));
        for v in ["2026.10.01", "2026.11.01", "2026.12.12"] {
            fs::create_dir_all(depot.0.join(v)).unwrap();
            fs::write(depot.exe(v), b"x").unwrap();
        }
        let a = Actif { schema: 1, version: "2026.12.12".into(), precedente: Some("2026.11.01".into()), verifie_le: Some("2026-12-20T00:00:00Z".into()), nightly_le: None };
        depot.ecrire(&a).unwrap();
        assert_eq!(depot.utilisable(), Some(a.clone()));
        depot.elaguer();
        assert!(!depot.present("2026.10.01") && depot.present("2026.11.01") && depot.present("2026.12.12"));
        // L'antivirus retire l'exécutable actif : la version précédente prend le relais, et une vérification est due.
        fs::remove_file(depot.exe("2026.12.12")).unwrap();
        let u = depot.utilisable().unwrap();
        assert_eq!((u.version.as_str(), u.precedente, u.verifie_le), ("2026.11.01", None, None));
        fs::remove_file(depot.exe("2026.11.01")).unwrap();
        assert!(depot.utilisable().is_none());
        fs::write(depot.0.join("actif.json"), br#"{"schema":1,"version":"..\\..\\Windows"}"#).unwrap();
        assert!(depot.lire().is_none(), "jamais un nom de dossier venu d'un fichier modifié");
    }

    #[cfg(unix)]
    #[test]
    fn version_essayee_pour_de_vrai() {
        let s = Serveur::demarrer();
        let d = tempfile::tempdir().unwrap();
        let depot = Depot(d.path().join("yt-dlp"));
        publier(&s, "stable", "2026.12.12", &archive(&[(EXE, &script("2026.12.12", ""))]));
        telecharger(&source(&s), Canal::Stable, "2026.12.12", &depot, &jamais, &mut |_| {}).unwrap();
        depot.essayer("2026.12.12", &jamais).unwrap();
        fs::write(depot.exe("2026.12.12"), "#!/bin/sh\nexit 5\n").unwrap();
        assert!(depot.essayer("2026.12.12", &jamais).unwrap_err().contains("code 5"));
        fs::write(depot.exe("2026.12.12"), "#!/bin/sh\necho 1999.01.01\n").unwrap();
        assert!(depot.essayer("2026.12.12", &jamais).unwrap_err().contains("antivirus"));
        assert!(depot.essayer("2026.12.13", &jamais).is_err());
    }
}
