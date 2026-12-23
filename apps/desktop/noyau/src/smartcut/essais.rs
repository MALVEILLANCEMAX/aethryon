//! Essais de SmartCut depuis AETHRYON Desktop, avec le serveur HTTPS local (autorité produite à la volée), de vraies
//! archives ZIP construites ici (mêmes dossiers que le paquet publié), une plateforme factice (Premiere Pro ouvert,
//! espace libre) et un faux moteur qui écrit un plan comme le vrai (le vrai Python Windows tourne sous Wine :
//! exemple `smartcut-essai`). `AETHRYON_PAQUET_SMARTCUT` (dossier avec le VRAI ZIP et son latest.json) ajoute
//! l'installation du vrai paquet publié.

use super::*;
use crate::plateforme::factice::Factice;
use crate::plateforme::SortieProcessus;
use crate::reseau::serveur_essai::{Reponse, Serveur};
use std::collections::BTreeMap;
use std::ffi::OsString;
use std::fs;
use std::io::{Cursor, Write};
use std::sync::atomic::AtomicBool;
use std::sync::Mutex;

// ---- Paquets d'essai ---------------------------------------------------------------------------------------------

fn manifeste(id: &str, version: &str) -> Vec<u8> {
    format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!--\n  <ExtensionManifest ExtensionBundleId=\"leurre\" ExtensionBundleVersion=\"9.9.9\"> dans un commentaire.\n-->\n<ExtensionManifest xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\" ExtensionBundleId=\"{id}\" ExtensionBundleVersion=\"{version}\" ExtensionBundleName=\"AETHRYON SmartCut\" Version=\"12.0\">\n  <ExtensionList><Extension Id=\"{id}.panneau\" Version=\"{version}\" /></ExtensionList>\n</ExtensionManifest>\n").into_bytes()
}

/// Les fichiers d'un paquet SmartCut (chemins relatifs à la racine), comme smartcut/paquet/construire.py.
fn fichiers(version: &str) -> Vec<(String, Vec<u8>)> {
    let v = |s: &str| s.as_bytes().to_vec();
    vec![
        ("Installer.cmd".into(), v("@echo off\r\npowershell -File \"%~dp0outils\\installer.ps1\"\r\n")),
        ("Desinstaller.cmd".into(), v("@echo off\r\n")),
        ("LISEZMOI.md".into(), v("# AETHRYON SmartCut\n")),
        ("outils/installer.ps1".into(), v("Write-Host 'jamais lancé par AETHRYON Desktop'\r\n")),
        ("extension/fr.aethryon.smartcut/CSXS/manifest.xml".into(), manifeste(ID_PANNEAU, version)),
        ("extension/fr.aethryon.smartcut/META-INF/signatures.xml".into(), v("<signatures/>")),
        ("extension/fr.aethryon.smartcut/mimetype".into(), v("application/vnd.adobe.air-ucf-package+zip")),
        ("extension/fr.aethryon.smartcut/client/index.html".into(), format!("<!doctype html><p>SmartCut {version}</p>").into_bytes()),
        ("extension/fr.aethryon.smartcut/diagnostic/essai-smartcut.mp4".into(), vec![7u8; 40_000]),
        ("moteur/moteur.json".into(), format!("{{\"version\": \"{version}\", \"python\": \"python\\\\python.exe\", \"module\": \"aethryon_smartcut\"}}").into_bytes()),
        ("moteur/python/python.exe".into(), [b"MZ".to_vec(), vec![0x90; 60_000]].concat()),
        ("moteur/python/python313._pth".into(), v("python313.zip\r\n.\r\nLib\\site-packages\r\n..\\engine\r\n")),
        ("moteur/ffmpeg/bin/ffmpeg.exe".into(), [b"MZ".to_vec(), vec![0x91; 90_000]].concat()),
        ("moteur/ffmpeg/bin/ffprobe.exe".into(), [b"MZ".to_vec(), vec![0x92; 50_000]].concat()),
        ("moteur/modeles/silero_vad.onnx".into(), vec![3u8; 20_000]),
        ("moteur/engine/aethryon_smartcut/__init__.py".into(), format!("__version__ = \"{version}\"\n").into_bytes()),
    ]
}

/// Écarts voulus par un essai.
#[derive(Default)]
struct Piege {
    /// Racine autre que celle du nom du fichier.
    racine: Option<String>,
    /// Entrées ajoutées SANS ligne dans SHA256SUMS (nom brut, racine non ajoutée).
    brutes: Vec<(String, Vec<u8>)>,
    /// Lignes de SHA256SUMS retirées (fichier présent, non déclaré).
    sans_somme: Vec<&'static str>,
    /// Lignes de SHA256SUMS ajoutées pour un fichier absent.
    somme_orpheline: Option<&'static str>,
    /// Empreinte fausse dans SHA256SUMS.
    somme_fausse: Option<&'static str>,
    /// Lien symbolique (nom relatif à la racine).
    lien: Option<&'static str>,
    /// Fichier retiré du paquet (et de SHA256SUMS).
    retire: Option<&'static str>,
    /// Identifiant du manifeste.
    id: Option<&'static str>,
    /// Version écrite dans le manifeste (sinon celle du paquet).
    version_manifeste: Option<&'static str>,
    /// Fichiers ajoutés (déclarés dans SHA256SUMS).
    ajouts: Vec<(String, Vec<u8>)>,
}

/// Octets pseudo-aléatoires (incompressibles) : une archive assez grosse pour voir la progression et l'annulation.
fn bruit(n: usize) -> Vec<u8> {
    let mut x: u64 = 0x9E37_79B9_7F4A_7C15;
    (0..n)
        .map(|_| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            (x >> 24) as u8
        })
        .collect()
}

fn nom_fichier(version: &str) -> String {
    format!("AETHRYON-SmartCut-{version}-beta.zip")
}

fn zip_smartcut(version: &str, p: &Piege) -> Vec<u8> {
    let mut f = fichiers(version);
    if let Some(id) = p.id {
        f[4].1 = manifeste(id, p.version_manifeste.unwrap_or(version));
    } else if let Some(v) = p.version_manifeste {
        f[4].1 = manifeste(ID_PANNEAU, v);
    }
    f.extend(p.ajouts.iter().cloned());
    if let Some(r) = p.retire {
        f.retain(|(c, _)| c != r);
    }
    let mut sommes: BTreeMap<String, String> = f.iter().map(|(c, d)| (c.clone(), aethryon_archive_extension::sha256_hex(d))).collect();
    for s in &p.sans_somme {
        sommes.remove(*s);
    }
    if let Some(s) = p.somme_orpheline {
        sommes.insert(s.into(), "0".repeat(64));
    }
    if let Some(s) = p.somme_fausse {
        sommes.insert(s.into(), "f".repeat(64));
    }
    let texte: String = sommes.iter().map(|(c, h)| format!("{h}  {c}\n")).collect();
    f.push(("SHA256SUMS".into(), texte.into_bytes()));
    let racine = p.racine.clone().unwrap_or_else(|| nom_fichier(version).trim_end_matches(".zip").to_string());
    let mut z = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let o = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    for (c, d) in &f {
        z.start_file(format!("{racine}/{c}"), o).unwrap();
        z.write_all(d).unwrap();
    }
    for (n, d) in &p.brutes {
        z.start_file(n.as_str(), o).unwrap();
        z.write_all(d).unwrap();
    }
    if let Some(l) = p.lien {
        z.add_symlink(format!("{racine}/{l}"), "../../../../etc/passwd", o).unwrap();
    }
    z.finish().unwrap().into_inner()
}

fn latest(version: &str, fichier: &str, d: &[u8]) -> Vec<u8> {
    serde_json::to_vec(&serde_json::json!({"version": version, "file": fichier, "sha256": aethryon_archive_extension::sha256_hex(d), "size": d.len(),
        "released": "2026-11-04", "notes": ["Première bêta publique."]}))
    .unwrap()
}

fn publier(s: &Serveur, version: &str, z: &[u8]) {
    let f = nom_fichier(version);
    s.route("/latest.json", Reponse::Ok(latest(version, &f, z), "application/json"));
    s.route(&format!("/{f}"), Reponse::Ok(z.to_vec(), "application/zip"));
}

// ---- Faux moteur ------------------------------------------------------------------------------------------------

/// Écrit un plan comme `python -m aethryon_smartcut analyser … -o plan.json`, après avoir vérifié que l'exe, le média
/// d'essai et les outils désignés par l'environnement existent bien là où l'installation les a posés.
struct FauxMoteur {
    paroles: usize,
    code: i32,
    appels: Mutex<Vec<String>>,
}

impl FauxMoteur {
    fn ok() -> FauxMoteur {
        FauxMoteur { paroles: 2, code: 0, appels: Mutex::new(vec![]) }
    }
}

impl Lanceur for FauxMoteur {
    fn lancer(&self, exe: &Path, args: &[OsString], env: &[(&str, PathBuf)], dossier: &Path, _delai: Duration) -> Result<SortieProcessus, String> {
        let a: Vec<String> = args.iter().map(|x| x.to_string_lossy().into_owned()).collect();
        self.appels.lock().unwrap().push(format!("{} {}", exe.display(), a.join(" ")));
        if !exe.is_file() {
            return Err("python.exe introuvable".into());
        }
        assert!(dossier.is_dir());
        assert_eq!(&a[..6], ["-I", "-X", "utf8", "-m", "aethryon_smartcut", "analyser"]);
        assert!(Path::new(&a[6]).is_file(), "média d'essai absent : {}", a[6]);
        for (k, v) in env {
            assert!(v.exists(), "{k} → {} absent", v.display());
        }
        let plan = PathBuf::from(a.last().unwrap());
        let ev: Vec<serde_json::Value> = (0..self.paroles).map(|i| serde_json::json!({"id": format!("p{i}"), "genre": "parole", "debut": "0", "fin": "1"})).collect();
        fs::write(&plan, serde_json::to_vec(&serde_json::json!({"version": 1, "moteur": {"python": "3.13.17", "ffmpeg": "ffmpeg 8.1"}, "evenements": ev})).unwrap()).unwrap();
        Ok(SortieProcessus { code: Some(self.code), sortie: if self.code == 0 { "plan écrit".into() } else { "{\"type\": \"erreur\", \"message\": \"ffprobe introuvable\"}".into() }, duree_ms: 1234 })
    }
}

// ---- Banc --------------------------------------------------------------------------------------------------------

struct Banc {
    _d: tempfile::TempDir,
    emp: Emplacements,
    pl: Factice,
    src: Source,
    moteur: FauxMoteur,
    s: Serveur,
}

impl Banc {
    fn nouveau() -> Banc {
        let d = tempfile::tempdir().unwrap();
        let emp = Emplacements::sous(d.path());
        let s = Serveur::demarrer();
        let src = Source::essai(&s.base, s.autorite.clone());
        Banc { _d: d, emp, pl: Factice::default(), src, moteur: FauxMoteur::ok(), s }
    }
    fn ctx(&self) -> Contexte<'_> {
        Contexte { emp: &self.emp, plateforme: &self.pl, source: &self.src, lanceur: &self.moteur }
    }
    fn lancer(&self, d: Demande) -> (Result<Fin, Echec>, Vec<Avance>) {
        let mut pas = vec![];
        let r = installer(&self.ctx(), d, &AtomicBool::new(false), &mut |a| pas.push(a.clone()));
        (r, pas)
    }
    fn etat(&self) -> Etat {
        etat(&self.emp, &self.pl, false)
    }
    fn premiere(&self, ouvert: bool) {
        let mut p = self.pl.processus.lock().unwrap();
        p.clear();
        if ouvert {
            p.push(PREMIERE_EXE.into());
        }
    }
    /// Aucun dossier de travail ne traîne (préparations, sauvegardes, téléchargements, journal).
    fn propre(&self) -> Vec<String> {
        let mut restes = vec![];
        for d in [self.emp.cep(), self.emp.smartcut()] {
            for e in fs::read_dir(&d).into_iter().flatten().flatten() {
                let n = e.file_name().to_string_lossy().into_owned();
                if bascule::PREFIXES_CEP.iter().chain(bascule::PREFIXES_TRAVAIL.iter()).any(|p| n.starts_with(p)) || n.starts_with("bascule-desktop") || n.ends_with(".nouveau") {
                    restes.push(n);
                }
            }
        }
        restes
    }
    fn zip_vus(&self, version: &str) -> usize {
        self.s.vus(&format!("/{}", nom_fichier(version)))
    }
}

fn version_en_place(b: &Banc) -> Option<String> {
    etat::manifeste(&b.emp.smartcut_panneau()).and_then(|x| x.1)
}

// ---- Essais ------------------------------------------------------------------------------------------------------

#[test]
fn installation_complete_puis_a_jour_puis_mise_a_jour() {
    let b = Banc::nouveau();
    assert_eq!(b.etat().statut, Statut::Absent);
    let z = zip_smartcut("0.2.0", &Piege::default());
    publier(&b.s, "0.2.0", &z);
    let (r, pas) = b.lancer(Demande::Installer);
    let f = r.unwrap();
    assert_eq!((f.version.as_str(), f.deja, f.precedente.clone()), ("0.2.0", false, None));
    // Progression réelle, dans l'ordre : octets reçus jusqu'à la taille annoncée, fichiers vérifiés, bascule, essai.
    let etapes: Vec<Etape> = pas.iter().map(|a| a.etape).fold(vec![], |mut v, e| {
        if v.last() != Some(&e) {
            v.push(e)
        }
        v
    });
    assert_eq!(etapes, [Etape::Annonce, Etape::Telechargement, Etape::Verification, Etape::Installation, Etape::Essai]);
    assert!(pas.iter().any(|a| a.etape == Etape::Telechargement && a.fait == z.len() as u64 && a.total == z.len() as u64));
    let v = pas.iter().rev().find(|a| a.etape == Etape::Verification).unwrap();
    assert_eq!((v.fichiers, v.fichiers_total), (Some(17), Some(17)), "16 fichiers + SHA256SUMS vérifiés");
    // Les deux parties à leur place ; les scripts du paquet ne sont écrits nulle part.
    let (p, m) = (b.emp.smartcut_panneau(), b.emp.smartcut_moteur());
    assert!(p.join("CSXS/manifest.xml").is_file() && p.join("diagnostic/essai-smartcut.mp4").is_file());
    assert!(m.join("python/python.exe").is_file() && m.join("ffmpeg/bin/ffprobe.exe").is_file() && m.join("engine/aethryon_smartcut/__init__.py").is_file());
    for x in ["Installer.cmd", "Desinstaller.cmd", "outils", "LISEZMOI.md", "SHA256SUMS"] {
        assert!(!p.join(x).exists() && !m.join(x).exists() && !b.emp.smartcut().join(x).exists() && !b.emp.cep().join(x).exists(), "{x} posé");
    }
    // Essai du moteur comme installer.ps1 : python.exe -I -X utf8 -m aethryon_smartcut analyser <média> …
    let e = f.essai.clone().unwrap();
    assert!(e.ok && e.paroles == 2, "{e:?}");
    let appel = b.moteur.appels.lock().unwrap()[0].clone();
    assert!(appel.contains("python.exe -I -X utf8 -m aethryon_smartcut analyser") && appel.contains("essai-smartcut.mp4 --profil podcast --sans-cache -o"), "{appel}");
    let journal = fs::read_to_string(b.emp.smartcut().join("installation.log")).unwrap();
    assert!(journal.contains("17 fichiers conformes à SHA256SUMS") && journal.contains("moteur OK : 2 passage(s)"), "{journal}");
    // État : installé, relevé, dernier essai.
    let et = b.etat();
    assert_eq!((et.statut, et.version.as_deref(), et.releve, et.fichiers), (Statut::Installe, Some("0.2.0"), true, 12));
    assert!(et.dernier_essai.as_ref().is_some_and(|e| e.ok));
    assert_eq!(etat(&b.emp, &b.pl, true).statut, Statut::Installe, "vérification complète (SHA-256)");
    assert!(b.propre().is_empty(), "{:?}", b.propre());
    // Même version : rien n'est retéléchargé.
    let (r, _) = b.lancer(Demande::MettreAJour);
    assert!(r.unwrap().deja);
    assert_eq!(b.zip_vus("0.2.0"), 1);
    // Nouvelle version publiée : la recherche le dit, la mise à jour garde le nom de la précédente.
    let z2 = zip_smartcut("0.2.1", &Piege { ajouts: vec![("moteur/engine/aethryon_smartcut/nouveau.py".into(), b"# 0.2.1".to_vec())], ..Piege::default() });
    publier(&b.s, "0.2.1", &z2);
    let rch = rechercher(&b.ctx()).unwrap();
    assert!(rch.mise_a_jour && rch.annonce.version == "0.2.1");
    // Du __pycache__ écrit par Python dans le moteur en place ne gêne pas la mise à jour (il part avec l'ancien).
    fs::create_dir_all(m.join("engine/aethryon_smartcut/__pycache__")).unwrap();
    fs::write(m.join("engine/aethryon_smartcut/__pycache__/x.pyc"), b"pyc").unwrap();
    assert_eq!(b.etat().statut, Statut::Installe, "un fichier en plus ne rend pas l'installation incomplète");
    let f = b.lancer(Demande::MettreAJour).0.unwrap();
    assert_eq!((f.version.as_str(), f.precedente.as_deref()), ("0.2.1", Some("0.2.0")));
    assert!(m.join("engine/aethryon_smartcut/nouveau.py").is_file() && !m.join("engine/aethryon_smartcut/__pycache__").exists());
    assert_eq!(b.etat().version.as_deref(), Some("0.2.1"));
    assert!(b.propre().is_empty(), "{:?}", b.propre());
}

#[test]
fn annonce_invalide_ou_redirigee_refusee_rien_telecharge() {
    let b = Banc::nouveau();
    let z = zip_smartcut("0.2.0", &Piege::default());
    publier(&b.s, "0.2.0", &z);
    let mut faux: serde_json::Value = serde_json::from_slice(&latest("0.2.0", &nom_fichier("0.2.0"), &z)).unwrap();
    for (champ, valeur, attendu) in [
        ("file", serde_json::json!("../../evil.zip"), "« file »"),
        ("file", serde_json::json!("https://ailleurs.example/AETHRYON-SmartCut-0.2.0-beta.zip"), "« file »"),
        ("size", serde_json::json!(300 * 1024 * 1024), "« size »"),
        ("sha256", serde_json::json!("xyz"), "« sha256 »"),
        ("mirroir", serde_json::json!("https://ailleurs.example/"), "champ inattendu"),
    ] {
        let avant = faux[champ].clone();
        faux[champ] = valeur;
        b.s.route("/latest.json", Reponse::Ok(serde_json::to_vec(&faux).unwrap(), "application/json"));
        let e = b.lancer(Demande::Installer).0.unwrap_err();
        assert_eq!((e.etape, e.code), (Etape::Annonce, Code::Annonce), "{champ}");
        assert!(e.message.contains(attendu), "{champ} : {}", e.message);
        if avant.is_null() {
            faux.as_object_mut().unwrap().remove(champ);
        } else {
            faux[champ] = avant;
        }
    }
    b.s.route("/latest.json", Reponse::Ok(b"{pas du json".to_vec(), "application/json"));
    assert_eq!(b.lancer(Demande::Installer).0.unwrap_err().code, Code::Annonce);
    b.s.route("/latest.json", Reponse::Redirection(format!("{}ailleurs/latest.json", b.s.base)));
    let e = b.lancer(Demande::Installer).0.unwrap_err();
    assert!(e.code == Code::Reseau && e.message.contains("Redirection refusée"), "{e:?}");
    assert_eq!(b.s.vus("/ailleurs/latest.json"), 0);
    b.s.route("/latest.json", Reponse::Statut(404));
    assert!(b.lancer(Demande::Installer).0.unwrap_err().message.contains("404"));
    assert_eq!(b.zip_vus("0.2.0"), 0, "aucune archive téléchargée sur une annonce refusée");
    assert_eq!(b.etat().statut, Statut::Absent);
    assert!(b.propre().is_empty());
}

#[test]
fn empreinte_fausse_ou_archive_alteree_rien_installe() {
    let b = Banc::nouveau();
    let z = zip_smartcut("0.2.0", &Piege::default());
    let f = nom_fichier("0.2.0");
    // Archive servie modifiée d'un octet : SHA-256 différent de l'annonce.
    b.s.route("/latest.json", Reponse::Ok(latest("0.2.0", &f, &z), "application/json"));
    let mut altere = z.clone();
    let n = altere.len();
    altere[n / 2] ^= 0x20;
    b.s.route(&format!("/{f}"), Reponse::Ok(altere, "application/zip"));
    let e = b.lancer(Demande::Installer).0.unwrap_err();
    assert_eq!((e.etape, e.code), (Etape::Verification, Code::Empreinte), "{e:?}");
    // Empreinte fausse dans l'annonce (archive intacte).
    let mut faux: serde_json::Value = serde_json::from_slice(&latest("0.2.0", &f, &z)).unwrap();
    faux["sha256"] = serde_json::json!("0".repeat(64));
    b.s.route("/latest.json", Reponse::Ok(serde_json::to_vec(&faux).unwrap(), "application/json"));
    b.s.route(&format!("/{f}"), Reponse::Ok(z.clone(), "application/zip"));
    assert_eq!(b.lancer(Demande::Installer).0.unwrap_err().code, Code::Empreinte);
    // Taille servie différente de la taille annoncée : refusée avant d'écrire.
    b.s.route("/latest.json", Reponse::Ok(latest("0.2.0", &f, &z[..z.len() - 1]), "application/json"));
    let e = b.lancer(Demande::Installer).0.unwrap_err();
    assert!(e.code == Code::Reseau && e.message.contains("autre taille"), "{e:?}");
    // Connexion coupée au milieu.
    b.s.route("/latest.json", Reponse::Ok(latest("0.2.0", &f, &z), "application/json"));
    b.s.route(&format!("/{f}"), Reponse::Coupee(z[..z.len() / 2].to_vec(), z.len() as u64));
    let e = b.lancer(Demande::Installer).0.unwrap_err();
    assert!(e.code == Code::Reseau && e.message.contains("interrompue"), "{e:?}");
    assert_eq!(b.etat().statut, Statut::Absent);
    assert!(!b.emp.smartcut_panneau().exists() && !b.emp.smartcut_moteur().exists());
    assert!(b.propre().is_empty(), "{:?}", b.propre());
}

#[test]
fn archives_piegees_refusees_version_en_place_intacte() {
    let b = Banc::nouveau();
    publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
    b.lancer(Demande::Installer).0.unwrap();
    let racine = "AETHRYON-SmartCut-0.2.1-beta";
    let pieges: Vec<(&str, Piege, &str)> = vec![
        ("traversée", Piege { brutes: vec![(format!("{racine}/../../../evil.txt"), b"x".to_vec())], ..Piege::default() }, "Entrée refusée"),
        ("chemin absolu", Piege { brutes: vec![("/tmp/evil.txt".into(), b"x".to_vec())], ..Piege::default() }, "Entrée refusée"),
        ("lecteur Windows", Piege { brutes: vec![("C:/Windows/evil.txt".into(), b"x".to_vec())], ..Piege::default() }, "Entrée refusée"),
        ("barre inverse", Piege { brutes: vec![(format!("{racine}\\moteur\\evil.txt"), b"x".to_vec())], ..Piege::default() }, "Entrée refusée"),
        ("nom réservé", Piege { brutes: vec![(format!("{racine}/moteur/CON.py"), b"x".to_vec())], ..Piege::default() }, "Entrée refusée"),
        ("lien symbolique", Piege { lien: Some("moteur/lien"), ..Piege::default() }, "Lien symbolique"),
        ("hors de la racine", Piege { brutes: vec![("autre/evil.txt".into(), b"x".to_vec())], ..Piege::default() }, "hors du dossier"),
        ("autre racine", Piege { racine: Some("AETHRYON-SmartCut-9.9.9-beta".into()), ..Piege::default() }, "hors du dossier"),
        ("doublon à la casse près", Piege { brutes: vec![(format!("{racine}/MOTEUR/moteur.json"), b"{}".to_vec())], ..Piege::default() }, "en double"),
        ("fichier hors de SHA256SUMS", Piege { brutes: vec![(format!("{racine}/moteur/en-trop.dll"), b"x".to_vec())], ..Piege::default() }, "absent de SHA256SUMS"),
        ("fichier non déclaré", Piege { sans_somme: vec!["moteur/python/python.exe"], ..Piege::default() }, "absent de SHA256SUMS"),
        ("fichier manquant", Piege { somme_orpheline: Some("moteur/manquant.dll"), ..Piege::default() }, "absent de l'archive"),
        ("empreinte interne fausse", Piege { somme_fausse: Some("moteur/ffmpeg/bin/ffmpeg.exe"), ..Piege::default() }, "ne correspond pas à SHA256SUMS"),
        ("fichier indispensable retiré", Piege { retire: Some("moteur/ffmpeg/bin/ffprobe.exe"), ..Piege::default() }, "Paquet incomplet"),
        ("autre identifiant", Piege { id: Some("fr.aethryon.premiere"), ..Piege::default() }, "n'est pas AETHRYON SmartCut"),
        ("autre version", Piege { version_manifeste: Some("0.1.0"), ..Piege::default() }, "contient la version 0.1.0"),
    ];
    for (nom, piege, attendu) in pieges {
        let z = zip_smartcut("0.2.1", &piege);
        publier(&b.s, "0.2.1", &z);
        let e = b.lancer(Demande::MettreAJour).0.unwrap_err();
        assert_eq!((e.etape, e.code), (Etape::Verification, Code::Archive), "{nom} : {e:?}");
        assert!(e.message.contains(attendu), "{nom} : {}", e.message);
        assert_eq!(version_en_place(&b).as_deref(), Some("0.2.0"), "{nom}");
        assert_eq!(b.etat().statut, Statut::Installe, "{nom}");
        assert!(b.propre().is_empty(), "{nom} : {:?}", b.propre());
    }
    // Rien n'a été écrit hors des dossiers de préparation.
    let base = b.emp.racine.parent().unwrap().parent().unwrap();
    for x in [base.join("evil.txt"), base.parent().unwrap().join("evil.txt"), b.emp.smartcut().join("evil.txt")] {
        assert!(!x.exists(), "{}", x.display());
    }
    assert!(!b.emp.smartcut_moteur().join("evil.txt").exists() && !b.emp.smartcut_moteur().join("en-trop.dll").exists());
}

#[test]
fn bornes_entrees_taille_et_deplie() {
    let b = Banc::nouveau();
    let z = zip_smartcut("0.2.0", &Piege::default());
    publier(&b.s, "0.2.0", &z);
    let petites = |f: &dyn Fn(&mut Bornes)| {
        let mut x = Bornes::PRODUCTION;
        f(&mut x);
        x
    };
    for (bornes, attendu) in [
        (petites(&|x| x.entrees = 10), "trop d'entrées"),
        (petites(&|x| x.fichier = 70_000), "trop grand une fois décompressé"),
        (petites(&|x| x.deplie = 200_000), "trop grande une fois décompressée"),
    ] {
        let src = Source::essai(&b.s.base, b.s.autorite.clone()).avec_bornes(bornes);
        let ctx = Contexte { emp: &b.emp, plateforme: &b.pl, source: &src, lanceur: &b.moteur };
        let e = installer(&ctx, Demande::Installer, &AtomicBool::new(false), &mut |_| {}).unwrap_err();
        assert!(e.code == Code::Archive && e.message.contains(attendu), "{e:?}");
    }
    let src = Source::essai(&b.s.base, b.s.autorite.clone()).avec_bornes(petites(&|x| x.archive = 1000));
    let ctx = Contexte { emp: &b.emp, plateforme: &b.pl, source: &src, lanceur: &b.moteur };
    let e = installer(&ctx, Demande::Installer, &AtomicBool::new(false), &mut |_| {}).unwrap_err();
    assert!(e.code == Code::Annonce && e.message.contains("« size »"), "archive plus grande que la borne refusée dès l'annonce : {e:?}");
    assert_eq!(b.etat().statut, Statut::Absent);
}

#[test]
fn panne_a_chaque_point_de_la_bascule_retour_arriere() {
    let b = Banc::nouveau();
    publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
    b.lancer(Demande::Installer).0.unwrap();
    publier(&b.s, "0.2.1", &zip_smartcut("0.2.1", &Piege { ajouts: vec![("moteur/v021.txt".into(), b"0.2.1".to_vec())], ..Piege::default() }));
    for point in Point::TOUS {
        let e = installer_avec(&b.ctx(), Demande::MettreAJour, &AtomicBool::new(false), &mut |_| {}, &mut |p| if p == point { Err(Panne::Erreur("coupure simulée.".into())) } else { Ok(()) }).unwrap_err();
        assert_eq!(e.etape, Etape::Installation, "{point:?}");
        assert!(e.message.contains("version précédente est en place"), "{point:?} : {}", e.message);
        let et = b.etat();
        assert_eq!((et.statut, et.version.as_deref(), et.bascule_interrompue), (Statut::Installe, Some("0.2.0"), false), "{point:?}");
        assert!(!b.emp.smartcut_moteur().join("v021.txt").exists(), "{point:?}");
        assert_eq!(etat(&b.emp, &b.pl, true).statut, Statut::Installe, "{point:?} : fichiers identiques au relevé");
        assert!(b.propre().is_empty(), "{point:?} : {:?}", b.propre());
    }
    // Puis la mise à jour réussit.
    assert_eq!(b.lancer(Demande::MettreAJour).0.unwrap().version, "0.2.1");
}

#[test]
fn coupure_brutale_a_chaque_point_puis_reprise() {
    for premiere_installation in [false, true] {
        for point in Point::TOUS {
            let b = Banc::nouveau();
            if !premiere_installation {
                publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
                b.lancer(Demande::Installer).0.unwrap();
            }
            publier(&b.s, "0.2.1", &zip_smartcut("0.2.1", &Piege::default()));
            let r = installer_avec(&b.ctx(), Demande::Installer, &AtomicBool::new(false), &mut |_| {}, &mut |p| if p == point { Err(Panne::Arret) } else { Ok(()) });
            assert!(r.is_err(), "{point:?}");
            // Après la coupure : bascule interrompue → incomplet, « Réparer ».
            let et = b.etat();
            assert!(et.bascule_interrompue && et.statut == Statut::Incomplet, "{point:?} {premiere_installation} : {et:?}");
            // Premiere ouvert au démarrage suivant : la reprise attend.
            b.premiere(true);
            reprendre_au_demarrage(&b.emp, &b.pl);
            assert!(b.etat().bascule_interrompue, "{point:?} : rien n'est touché tant que Premiere est ouvert");
            b.premiere(false);
            reprendre_au_demarrage(&b.emp, &b.pl);
            let et = b.etat();
            if premiere_installation {
                assert_eq!(et.statut, Statut::Absent, "{point:?} : première installation défaite : {et:?}");
                assert!(!b.emp.smartcut_panneau().exists() && !b.emp.smartcut_moteur().exists(), "{point:?}");
            } else {
                assert_eq!((et.statut, et.version.as_deref()), (Statut::Installe, Some("0.2.0")), "{point:?} : version précédente remise : {et:?}");
                assert_eq!(etat(&b.emp, &b.pl, true).statut, Statut::Installe, "{point:?}");
            }
            assert!(!et.bascule_interrompue && b.propre().is_empty(), "{point:?} : {:?}", b.propre());
            // Réparer installe ensuite la version publiée.
            let f = b.lancer(Demande::Reparer).0.unwrap();
            assert_eq!((f.version.as_str(), b.etat().statut), ("0.2.1", Statut::Installe), "{point:?}");
        }
    }
}

#[test]
fn bascule_validee_interrompue_est_terminee() {
    let b = Banc::nouveau();
    publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
    b.lancer(Demande::Installer).0.unwrap();
    // Arrêt juste après « validee » : le relevé nouveau est là, le journal aussi, les sauvegardes encore présentes.
    let m = b.emp.smartcut_moteur();
    let sauvegarde = b.emp.smartcut().join("moteur-precedent-424242");
    fs::create_dir_all(&sauvegarde).unwrap();
    fs::write(sauvegarde.join("ancien.txt"), b"0.1.9").unwrap();
    let r = etat::lire_releve(&b.emp).unwrap();
    fs::write(bascule::chemin_releve_nouveau(&b.emp), serde_json::to_vec(&r).unwrap()).unwrap();
    let j = bascule::Journal { schema: 1, etat: "validee".into(), version: "0.2.0".into(), pid: 424242, le: "2026-11-04T15:00:00Z".into(), cibles: vec![bascule::Cible {
        nom: "moteur".into(), cible: m.clone(), preparation: b.emp.smartcut().join("moteur-preparation-424242"), sauvegarde: Some(sauvegarde.clone()), abandon: b.emp.smartcut().join("moteur-abandon-424242") }] };
    crate::atomique::ecrire_json(&bascule::chemin_journal(&b.emp), &j, true).unwrap();
    assert!(b.etat().bascule_interrompue);
    let faits = bascule::reprendre(&b.emp).unwrap();
    assert!(faits.iter().any(|f| f.contains("validée")), "{faits:?}");
    assert!(!sauvegarde.exists() && m.join("moteur.json").is_file());
    assert_eq!(b.etat().statut, Statut::Installe);
    assert!(b.propre().is_empty(), "{:?}", b.propre());
}

#[test]
fn reparation_apres_fichier_supprime_ou_modifie_ou_partie_absente() {
    let b = Banc::nouveau();
    publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
    b.lancer(Demande::Installer).0.unwrap();
    let m = b.emp.smartcut_moteur();
    // Fichier supprimé : vu par la vérification rapide.
    fs::remove_file(m.join("ffmpeg/bin/ffprobe.exe")).unwrap();
    let et = b.etat();
    assert_eq!(et.statut, Statut::Incomplet);
    assert!(et.problemes.iter().any(|p| p.contains("manquant") && p.contains("ffprobe.exe")), "{:?}", et.problemes);
    // « Mettre à jour » ne suffit pas à une installation incomplète de la même version : « Réparer » réinstalle.
    let f = b.lancer(Demande::Reparer).0.unwrap();
    assert!(!f.deja && m.join("ffmpeg/bin/ffprobe.exe").is_file());
    assert_eq!(b.etat().statut, Statut::Installe);
    // Fichier modifié à taille égale : seule la vérification complète (SHA-256) le voit.
    let mut d = fs::read(m.join("python/python.exe")).unwrap();
    d[100] ^= 1;
    fs::write(m.join("python/python.exe"), &d).unwrap();
    assert_eq!(b.etat().statut, Statut::Installe, "rapide : présence et taille");
    let complet = etat(&b.emp, &b.pl, true);
    assert_eq!(complet.statut, Statut::Incomplet);
    assert!(complet.problemes.iter().any(|p| p.contains("abîmé") && p.contains("python.exe")), "{:?}", complet.problemes);
    b.lancer(Demande::Reparer).0.unwrap();
    assert_eq!(etat(&b.emp, &b.pl, true).statut, Statut::Installe);
    // Une seule des deux parties.
    fs::remove_dir_all(b.emp.smartcut_panneau()).unwrap();
    let et = b.etat();
    assert!(et.statut == Statut::Incomplet && et.problemes.iter().any(|p| p.contains("le panneau manque")), "{et:?}");
    b.lancer(Demande::Reparer).0.unwrap();
    fs::remove_dir_all(b.emp.smartcut_moteur()).unwrap();
    assert!(b.etat().problemes.iter().any(|p| p.contains("le moteur manque")));
    b.lancer(Demande::Reparer).0.unwrap();
    assert_eq!(etat(&b.emp, &b.pl, true).statut, Statut::Installe);
    assert_eq!(b.zip_vus("0.2.0"), 5);
}

#[test]
fn premiere_ouvert_refuse_sans_rien_casser() {
    let b = Banc::nouveau();
    publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
    b.lancer(Demande::Installer).0.unwrap();
    publier(&b.s, "0.2.1", &zip_smartcut("0.2.1", &Piege::default()));
    b.premiere(true);
    assert_eq!(b.etat().premiere_ouvert, Some(true));
    let e = b.lancer(Demande::MettreAJour).0.unwrap_err();
    assert_eq!((e.etape, e.code), (Etape::Annonce, Code::PremiereOuvert));
    assert!(e.message.contains("ferme-le") && e.message.contains("rien n'a été modifié"), "{}", e.message);
    assert_eq!(b.zip_vus("0.2.1"), 0, "rien n'est téléchargé");
    let e = desinstaller(&b.emp, &b.pl, false).unwrap_err();
    assert_eq!(e.code, Code::PremiereOuvert);
    assert_eq!((b.etat().statut, version_en_place(&b).as_deref()), (Statut::Installe, Some("0.2.0")));
    // Premiere ouvert PENDANT le téléchargement : refusé juste avant la bascule, version en place intacte.
    b.premiere(false);
    let pl = &b.pl;
    let e = installer(&b.ctx(), Demande::MettreAJour, &AtomicBool::new(false), &mut |a| {
        if a.etape == Etape::Verification {
            let mut p = pl.processus.lock().unwrap();
            if p.is_empty() {
                p.push(PREMIERE_EXE.into());
            }
        }
    })
    .unwrap_err();
    assert_eq!((e.etape, e.code), (Etape::Installation, Code::PremiereOuvert));
    assert_eq!(b.zip_vus("0.2.1"), 1);
    assert_eq!((b.etat().statut, version_en_place(&b).as_deref()), (Statut::Installe, Some("0.2.0")));
    assert!(b.propre().is_empty(), "{:?}", b.propre());
}

#[test]
fn annulation_pendant_le_telechargement() {
    let b = Banc::nouveau();
    let z = zip_smartcut("0.2.0", &Piege { ajouts: vec![("moteur/python/python313.zip".into(), bruit(600_000))], ..Piege::default() });
    assert!(z.len() > 500_000);
    let f = nom_fichier("0.2.0");
    b.s.route("/latest.json", Reponse::Ok(latest("0.2.0", &f, &z), "application/json"));
    b.s.route(&format!("/{f}"), Reponse::Lente(z.clone(), 16 * 1024, 15));
    let annule = AtomicBool::new(false);
    let mut vus = vec![];
    let e = installer(&b.ctx(), Demande::Installer, &annule, &mut |a| {
        if a.etape == Etape::Telechargement {
            vus.push(a.fait);
            if a.fait > 0 && a.fait * 3 > a.total {
                annule.store(true, Ordering::SeqCst);
            }
        }
    })
    .unwrap_err();
    assert_eq!((e.etape, e.code), (Etape::Telechargement, Code::Annule), "{e:?}");
    assert!(vus.len() > 3 && *vus.last().unwrap() < z.len() as u64, "octets réels, arrêt avant la fin : {vus:?}");
    assert_eq!(b.etat().statut, Statut::Absent);
    assert!(b.propre().is_empty(), "aucun fichier partiel : {:?}", b.propre());
}

#[test]
fn desinstallation_garde_puis_supprime_les_donnees() {
    let b = Banc::nouveau();
    publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
    b.lancer(Demande::Installer).0.unwrap();
    let (cache, reglages) = (b.emp.smartcut().join("cache").join("analyse.bin"), b.emp.smartcut_reglages().join("reglages.json"));
    for x in [&cache, &reglages] {
        fs::create_dir_all(x.parent().unwrap()).unwrap();
        fs::write(x, b"donnees").unwrap();
    }
    let r = desinstaller(&b.emp, &b.pl, false).unwrap();
    assert!(!b.emp.smartcut_panneau().exists() && !b.emp.smartcut_moteur().exists());
    assert!(cache.is_file() && reglages.is_file(), "cache et réglages gardés par défaut");
    assert_eq!((r.retires.len(), r.restes.len()), (2, 0), "{r:?}");
    assert_eq!(b.etat().statut, Statut::Absent);
    assert!(b.propre().is_empty(), "{:?}", b.propre());
    // Réinstallation, puis désinstallation avec la case cochée : tout part.
    b.lancer(Demande::Installer).0.unwrap();
    desinstaller(&b.emp, &b.pl, true).unwrap();
    assert!(!b.emp.smartcut().exists() && !b.emp.smartcut_reglages().exists());
    assert_eq!(b.etat().statut, Statut::Absent);
    // Un dossier fr.aethryon.smartcut qui n'est pas SmartCut est laissé intact.
    let p = b.emp.smartcut_panneau();
    fs::create_dir_all(p.join("CSXS")).unwrap();
    fs::write(p.join("CSXS/manifest.xml"), manifeste("com.exemple.autre", "1.0.0")).unwrap();
    let r = desinstaller(&b.emp, &b.pl, false).unwrap();
    assert!(p.join("CSXS/manifest.xml").is_file() && r.gardes.iter().any(|g| g.contains("laissé intact")), "{r:?}");
    fs::remove_dir_all(&p).unwrap();
    // Un lien de développement : le lien part, sa cible reste.
    #[cfg(unix)]
    {
        let cible = b.emp.racine.parent().unwrap().join("dev-smartcut");
        fs::create_dir_all(cible.join("CSXS")).unwrap();
        fs::write(cible.join("CSXS/manifest.xml"), manifeste(ID_PANNEAU, "0.3.0")).unwrap();
        std::os::unix::fs::symlink(&cible, &p).unwrap();
        assert!(b.etat().panneau.problemes.iter().any(|x| x.contains("lien")));
        desinstaller(&b.emp, &b.pl, false).unwrap();
        assert!(fs::symlink_metadata(&p).is_err() && cible.join("CSXS/manifest.xml").is_file());
    }
}

#[test]
fn essai_du_moteur_qui_echoue_installation_gardee() {
    let mut b = Banc::nouveau();
    b.moteur = FauxMoteur { paroles: 0, code: 1, appels: Mutex::new(vec![]) };
    publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
    let f = b.lancer(Demande::Installer).0.unwrap();
    let e = f.essai.unwrap();
    assert!(!e.ok && e.code == Some(1) && e.message.contains("code 1") && e.message.contains("ffprobe introuvable"), "{e:?}");
    assert_eq!(b.etat().statut, Statut::Installe, "installé, comme avec installer.ps1");
    assert!(b.etat().dernier_essai.is_some_and(|x| !x.ok));
    b.moteur = FauxMoteur { paroles: 1, code: 0, appels: Mutex::new(vec![]) };
    let e = essayer(&b.ctx()).unwrap();
    assert!(!e.ok && e.message.contains("1 passage(s)"), "{e:?}");
    b.moteur = FauxMoteur::ok();
    let e = essayer(&b.ctx()).unwrap();
    assert!(e.ok && e.paroles == 2);
    assert!(b.etat().dernier_essai.is_some_and(|x| x.ok));
}

#[test]
fn espace_insuffisant_refuse_avant_le_telechargement() {
    let b = Banc::nouveau();
    let z = zip_smartcut("0.2.0", &Piege::default());
    publier(&b.s, "0.2.0", &z);
    *b.pl.espace.lock().unwrap() = Some(10 * 1024 * 1024);
    let e = b.lancer(Demande::Installer).0.unwrap_err();
    assert!(e.code == Code::Espace && e.message.contains("Mo nécessaires"), "{e:?}");
    assert_eq!(b.zip_vus("0.2.0"), 0);
}

#[test]
fn etat_d_une_installation_par_le_paquet_zip_sans_releve() {
    let b = Banc::nouveau();
    // Comme installer.ps1 : copie des deux dossiers, aucun relevé d'AETHRYON Desktop.
    for (c, d) in fichiers("0.2.0") {
        let p = if let Some(r) = c.strip_prefix(paquet::PREFIXE_PANNEAU) {
            paquet::chemin_sous(&b.emp.smartcut_panneau(), r)
        } else if let Some(r) = c.strip_prefix(paquet::PREFIXE_MOTEUR) {
            paquet::chemin_sous(&b.emp.smartcut_moteur(), r)
        } else {
            continue;
        };
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, d).unwrap();
    }
    let et = b.etat();
    assert_eq!((et.statut, et.version.as_deref(), et.releve), (Statut::Installe, Some("0.2.0"), false));
    fs::remove_file(b.emp.smartcut_moteur().join("python/python.exe")).unwrap();
    assert!(b.etat().problemes.iter().any(|p| p.contains("python/python.exe")));
    // Versions différentes entre panneau et moteur.
    fs::write(b.emp.smartcut_moteur().join("python/python.exe"), b"MZ").unwrap();
    fs::write(b.emp.smartcut_moteur().join("moteur.json"), b"{\"version\": \"0.1.0\"}").unwrap();
    assert!(b.etat().problemes.iter().any(|p| p.contains("versions différentes")));
    // « Réparer » remplace l'installation du paquet ZIP par la version publiée, avec relevé.
    publier(&b.s, "0.2.0", &zip_smartcut("0.2.0", &Piege::default()));
    b.lancer(Demande::Reparer).0.unwrap();
    assert!(b.etat().releve);
}

#[test]
fn une_operation_a_la_fois() {
    let b = Banc::nouveau();
    let _g = occuper(&b.emp, Etape::Installation).unwrap();
    assert!(occupe(&b.emp));
    assert_eq!(b.lancer(Demande::Installer).0.unwrap_err().code, Code::Occupe);
    assert_eq!(desinstaller(&b.emp, &b.pl, false).unwrap_err().code, Code::Occupe);
}

/// Le VRAI paquet publié (0.2.0 : 112,6 Mo, 1 387 entrées), servi par le serveur HTTPS local avec son latest.json :
/// examen, SHA256SUMS de chaque fichier, extraction, bascule, puis une réparation et une désinstallation (faux moteur :
/// le vrai Python Windows ne tourne pas ici). Version et nombre de fichiers lus dans l'annonce et dans l'archive : le
/// même essai vaut pour chaque paquet publié. Sauté sans `AETHRYON_PAQUET_SMARTCUT`.
#[test]
fn vrai_paquet_publie_installe_repare_desinstalle() {
    let Some(dossier) = std::env::var_os("AETHRYON_PAQUET_SMARTCUT").map(PathBuf::from) else {
        eprintln!("AETHRYON_PAQUET_SMARTCUT absent : essai du vrai paquet sauté");
        return;
    };
    let b = Banc::nouveau();
    let annonce = fs::read(dossier.join("latest.json")).unwrap();
    let a = annonce::lire(&annonce, Bornes::PRODUCTION.archive).unwrap();
    let z = fs::read(dossier.join(&a.fichier)).unwrap();
    let mut archive = zip::ZipArchive::new(Cursor::new(z.as_slice())).unwrap();
    let n = (0..archive.len()).filter(|&i| !archive.by_index_raw(i).unwrap().is_dir()).count() as u64;
    b.s.route("/latest.json", Reponse::Ok(annonce, "application/json"));
    b.s.route(&format!("/{}", a.fichier), Reponse::Ok(z.clone(), "application/zip"));
    let t0 = std::time::Instant::now();
    let (r, pas) = b.lancer(Demande::Installer);
    let f = r.unwrap();
    let v = pas.iter().rev().find(|x| x.etape == Etape::Verification).unwrap();
    let et = b.etat();
    eprintln!(
        "vrai paquet {} : {} octets, {:?}/{:?} fichiers vérifiés, panneau {} fichiers, moteur {} fichiers, {:.1} s",
        a.fichier,
        z.len(),
        v.fichiers,
        v.fichiers_total,
        etat::lire_releve(&b.emp).unwrap().panneau.len(),
        etat::lire_releve(&b.emp).unwrap().moteur.len(),
        t0.elapsed().as_secs_f64()
    );
    assert_eq!((f.version.as_str(), et.statut, et.version.as_deref()), (a.version_panneau(), Statut::Installe, Some(a.version_panneau())));
    assert_eq!((v.fichiers, v.fichiers_total), (Some(n), Some(n)));
    assert_eq!(etat(&b.emp, &b.pl, true).statut, Statut::Installe, "SHA-256 de chaque fichier posé");
    assert!(b.emp.smartcut_moteur().join("python/python.exe").is_file() && b.emp.smartcut_panneau().join("META-INF/signatures.xml").is_file());
    assert!(!b.emp.smartcut().join("Installer.cmd").exists());
    fs::remove_file(b.emp.smartcut_moteur().join("ffmpeg/bin/ffprobe.exe")).unwrap();
    assert_eq!(b.etat().statut, Statut::Incomplet);
    b.lancer(Demande::Reparer).0.unwrap();
    assert_eq!(etat(&b.emp, &b.pl, true).statut, Statut::Installe);
    desinstaller(&b.emp, &b.pl, false).unwrap();
    assert_eq!(b.etat().statut, Statut::Absent);
    assert!(b.propre().is_empty(), "{:?}", b.propre());
}
