//! Essai du moteur après l'installation, comme `smartcut/paquet/windows/outils/installer.ps1` (étape 4/4) :
//! `<moteur>\python\python.exe -I -X utf8 -m aethryon_smartcut analyser <panneau>\diagnostic\essai-smartcut.mp4
//!  --profil podcast --sans-cache -o <R\SmartCut\essai-installation.json>`, avec `AETHRYON_FFMPEG`, `AETHRYON_FFPROBE`
//! et `AETHRYON_SMARTCUT_MODELES` ; réussite : code 0 et au moins 2 passages « parole » dans le plan (le média d'essai
//! en contient 2). `-X utf8` comme `moteur\smartcut.cmd` (sortie lisible avec un dossier de profil accentué).
//! Rien d'autre n'est lancé : aucun script du paquet (.cmd, .ps1) n'est exécuté par AETHRYON Desktop.

use super::Essai;
use crate::chemins::Emplacements;
use crate::plateforme::{decoder_sortie, SortieProcessus};
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// Délai de l'essai : 2 à 3 s mesurées sous Wine 11 ; large marge pour un premier lancement (Python compile ses modules,
/// l'antivirus examine les DLL). Au-delà, le moteur est arrêté et la carte dit « essai du moteur à revoir ».
pub const DELAI: Duration = Duration::from_secs(180);

/// Lance un programme et attend sa fin (essais : remplacé par un faux moteur).
pub trait Lanceur: Send + Sync {
    fn lancer(&self, exe: &Path, args: &[OsString], env: &[(&str, PathBuf)], dossier: &Path, delai: Duration) -> Result<SortieProcessus, String>;
}

/// Le vrai : processus sans fenêtre de console (CREATE_NO_WINDOW sous Windows), entrée fermée, sorties lues.
pub struct LanceurSysteme;

impl Lanceur for LanceurSysteme {
    fn lancer(&self, exe: &Path, args: &[OsString], env: &[(&str, PathBuf)], dossier: &Path, delai: Duration) -> Result<SortieProcessus, String> {
        use std::io::Read;
        use std::process::{Command, Stdio};
        let debut = Instant::now();
        let mut c = Command::new(exe);
        c.args(args).current_dir(dossier).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        for (k, v) in env {
            c.env(k, v);
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000);
        }
        let mut enfant = c.spawn().map_err(|e| format!("le moteur ne démarre pas ({e})"))?;
        let lire = |r: Option<Box<dyn Read + Send>>| {
            std::thread::spawn(move || {
                let mut v = Vec::new();
                if let Some(r) = r {
                    let _ = r.take(4 * 1024 * 1024).read_to_end(&mut v);
                }
                v
            })
        };
        let so = lire(enfant.stdout.take().map(|x| Box::new(x) as Box<dyn Read + Send>));
        let se = lire(enfant.stderr.take().map(|x| Box::new(x) as Box<dyn Read + Send>));
        let code = loop {
            match enfant.try_wait() {
                Ok(Some(s)) => break s.code(),
                Ok(None) if debut.elapsed() > delai => {
                    let _ = enfant.kill();
                    let _ = enfant.wait();
                    break None;
                }
                Ok(None) => std::thread::sleep(Duration::from_millis(100)),
                Err(e) => return Err(format!("attente du moteur impossible ({e})")),
            }
        };
        let mut sortie = decoder_sortie(&so.join().unwrap_or_default());
        let erreur = decoder_sortie(&se.join().unwrap_or_default());
        if !erreur.trim().is_empty() {
            sortie.push('\n');
            sortie.push_str(&erreur);
        }
        Ok(SortieProcessus { code, sortie, duree_ms: debut.elapsed().as_millis() as u64 })
    }
}

/// Ajoute une ligne horodatée à `R\SmartCut\installation.log` (le journal d'installer.ps1, même format).
pub fn noter(emp: &Emplacements, ligne: &str) {
    use std::io::Write;
    let d = emp.smartcut();
    let _ = std::fs::create_dir_all(&d);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(d.join("installation.log")) {
        let t = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S");
        let _ = writeln!(f, "{t} {}", ligne.replace(['\r', '\n'], " "));
    }
}

/// Dernières lignes utiles d'une sortie (erreur du moteur), pour le message.
fn fin_de(s: &str) -> String {
    let lignes: Vec<&str> = s.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let n = lignes.len();
    lignes[n.saturating_sub(2)..].join(" · ").chars().take(300).collect()
}

/// Essai du moteur installé. Ne modifie que `R\SmartCut\essai-installation.json` et le journal d'installation.
pub fn essayer(emp: &Emplacements, lanceur: &dyn Lanceur) -> Essai {
    let (m, p, d) = (emp.smartcut_moteur(), emp.smartcut_panneau(), emp.smartcut());
    let python = m.join("python").join("python.exe");
    let media = p.join("diagnostic").join("essai-smartcut.mp4");
    let plan = d.join("essai-installation.json");
    let _ = std::fs::remove_file(&plan);
    let args: Vec<OsString> = ["-I", "-X", "utf8", "-m", "aethryon_smartcut", "analyser"]
        .into_iter()
        .map(OsString::from)
        .chain([media.into_os_string()])
        .chain(["--profil", "podcast", "--sans-cache", "-o"].into_iter().map(OsString::from))
        .chain([plan.clone().into_os_string()])
        .collect();
    let env = [
        ("AETHRYON_FFMPEG", m.join("ffmpeg").join("bin").join("ffmpeg.exe")),
        ("AETHRYON_FFPROBE", m.join("ffmpeg").join("bin").join("ffprobe.exe")),
        ("AETHRYON_SMARTCUT_MODELES", m.join("modeles")),
    ];
    noter(emp, "Essai du moteur sur le média d'essai (AETHRYON Desktop)…");
    let debut = Instant::now();
    let le = crate::horloge::iso(crate::horloge::maintenant());
    let echec = |message: String, code: Option<i32>, secondes: f64| {
        noter(emp, &format!("ÉCHEC de l'essai du moteur : {message}"));
        Essai { ok: false, paroles: 0, secondes, code, python: None, ffmpeg: None, message, le: le.clone() }
    };
    let s = match lanceur.lancer(&python, &args, &env, &d, DELAI) {
        Ok(s) => s,
        Err(e) => return echec(format!("{e}. « Réparer » réinstalle le moteur."), None, debut.elapsed().as_secs_f64()),
    };
    for l in s.sortie.lines().filter(|l| !l.trim().is_empty()).take(200) {
        noter(emp, &format!("  {l}"));
    }
    let secondes = (s.duree_ms as f64 / 100.0).round() / 10.0;
    if s.code != Some(0) {
        let quoi = match s.code {
            None => format!("délai de {} s dépassé", DELAI.as_secs()),
            Some(c) => format!("code {c}"),
        };
        let detail = fin_de(&s.sortie);
        return echec(format!("le moteur s'est arrêté ({quoi}){}", if detail.is_empty() { String::new() } else { format!(" : {detail}") }), s.code, secondes);
    }
    let v: Option<serde_json::Value> = std::fs::read(&plan).ok().and_then(|x| serde_json::from_slice(&x).ok());
    let Some(v) = v else {
        return echec("le moteur n'a pas écrit de plan lisible".into(), s.code, secondes);
    };
    let paroles = v.get("evenements").and_then(|e| e.as_array()).map(|e| e.iter().filter(|x| x.get("genre").and_then(|g| g.as_str()) == Some("parole")).count()).unwrap_or(0) as u32;
    let texte = |k: &str| v.get("moteur").and_then(|m| m.get(k)).and_then(|x| x.as_str()).map(|x| x.chars().take(80).collect::<String>());
    let (py, ff) = (texte("python"), texte("ffmpeg"));
    let ok = paroles >= 2;
    let message = if ok {
        format!("Moteur OK : {paroles} passages de parole trouvés en {secondes} s.")
    } else {
        format!("Le moteur a tourné, mais {paroles} passage(s) de parole au lieu de 2 sur le média d'essai.")
    };
    noter(emp, &format!("  moteur {} : {paroles} passage(s) de parole en {secondes} s ; Python {} ; {}", if ok { "OK" } else { "DOUTEUX" }, py.as_deref().unwrap_or("?"), ff.as_deref().unwrap_or("?")));
    Essai { ok, paroles, secondes, code: s.code, python: py, ffmpeg: ff, message, le }
}
