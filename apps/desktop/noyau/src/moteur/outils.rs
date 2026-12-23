//! Outils livrés avec AETHRYON Desktop, dans `outils\` à côté d'aethryon-desktop.exe : FFmpeg et FFprobe (obligatoires),
//! QuickJS-ng (demandé par YouTube seulement). Repérés et lancés une fois pour connaître leur version ; jamais
//! téléchargés ni modifiés ici.

use super::processus::{self, Fin};
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Lancement d'essai d'un outil : très court d'ordinaire, large marge pour un antivirus qui l'examine la première fois.
const DELAI: Duration = Duration::from_secs(60);

#[derive(Clone, Debug, PartialEq)]
pub struct Outils {
    pub dossier: PathBuf,
    pub ffmpeg: PathBuf,
    pub ffprobe: PathBuf,
    pub quickjs: Option<PathBuf>,
    pub version_ffmpeg: Option<String>,
    pub version_quickjs: Option<String>,
}

fn programme(dossier: &Path, nom: &str) -> PathBuf {
    dossier.join(format!("{nom}{}", std::env::consts::EXE_SUFFIX))
}

/// `outils\` à côté de l'exécutable. Essais seulement : `AETHRYON_OUTILS` désigne un autre dossier.
pub fn dossier(exe: &Path) -> PathBuf {
    #[cfg(any(test, feature = "essais"))]
    if let Some(d) = std::env::var_os("AETHRYON_OUTILS") {
        return PathBuf::from(d);
    }
    exe.parent().unwrap_or(Path::new(".")).join("outils")
}

/// Repère les outils sans les lancer. Erreur : un fichier obligatoire manque.
pub fn reperer(dossier: &Path) -> Result<Outils, String> {
    let (ffmpeg, ffprobe, qjs) = (programme(dossier, "ffmpeg"), programme(dossier, "ffprobe"), programme(dossier, "qjs"));
    if !ffmpeg.is_file() || !ffprobe.is_file() {
        return Err("FFmpeg manque à côté d'AETHRYON Desktop : réinstalle l'application avec AETHRYON Setup.".into());
    }
    Ok(Outils { dossier: dossier.into(), ffmpeg, ffprobe, quickjs: qjs.is_file().then_some(qjs), version_ffmpeg: None, version_quickjs: None })
}

fn premiere_ligne(exe: &Path, arg: &str, dossier: &Path) -> Option<String> {
    let (fin, so, se) = processus::sortie(exe, &[OsString::from(arg)], dossier, DELAI, &|| false).ok()?;
    (fin == Fin::Code(Some(0))).then(|| so.lines().chain(se.lines()).next().unwrap_or("").trim().to_string())
}

/// Lance chaque outil : preuve qu'il marche sur ce PC, et sa version. QuickJS qui ne se lance pas est mis de côté.
pub fn verifier(o: Outils) -> Result<Outils, String> {
    let version = |exe: &Path| premiere_ligne(exe, "-version", &o.dossier).map(|l| l.split_whitespace().nth(2).unwrap_or("?").to_string());
    let (Some(ffmpeg), Some(_)) = (version(&o.ffmpeg), version(&o.ffprobe)) else {
        return Err("FFmpeg ne se lance pas sur ce PC : autorise AETHRYON Desktop dans ton antivirus, ou réinstalle l'application avec AETHRYON Setup.".into());
    };
    let version_quickjs = o.quickjs.as_ref().and_then(|q| premiere_ligne(q, "--version", &o.dossier)).map(|l| l.rsplit(' ').next().unwrap_or("").trim_start_matches('v').to_string());
    Ok(Outils { version_ffmpeg: Some(ffmpeg), quickjs: o.quickjs.filter(|_| version_quickjs.is_some()), version_quickjs, ..o })
}
