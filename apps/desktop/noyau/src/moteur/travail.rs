//! Une conversion sur ce PC, dans son dossier de travail (`R\travail\<id>`) :
//! 1. yt-dlp lit la page et reçoit les pistes (après une pause, il reprend ses `.part`) ;
//! 2. FFprobe dit ce qui a VRAIMENT été reçu ; FFmpeg copie ce qui convient et ne réencode que le reste ;
//! 3. le fichier fini est posé dans le dossier de réception, sous un nom libre (jamais d'écrasement).
//!
//! yt-dlp parle par lignes préfixées `@AE@` (JSON) : tout ce qui ne s'analyse pas strictement est ignoré. La progression
//! est celle des octets reçus, ou des fragments ; inconnue, elle reste absente.

use super::erreurs::{self, echec, Echec};
use super::lien;
use super::outils::Outils;
use super::processus::{self, Fin};
use crate::conversion::Debit;
use crate::dossier::{self, Reception};
use crate::flux;
use crate::journal;
use crate::noms;
use crate::{atomique, conversion};
use serde_json::Value;
use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

/// Place toujours laissée libre sur un disque.
const MARGE: u64 = 200 * 1024 * 1024;
/// Ni ligne ni fichier qui bouge : le programme est bloqué.
const SILENCE: Duration = Duration::from_secs(5 * 60);
/// Vidéo réencodée : petit côté et cadence au plus.
const COTE_MAX: u32 = 1080;
const IPS_MAX: f64 = 60.0;
const TITRE_DEFAUT: &str = "AETHRYON";
/// Windows convertit avec son propre encodeur H.264 (profil « High », 100 : sans lui, FFmpeg demande « Baseline », bien
/// moins bon au même débit) ; ailleurs (essais), libx264.
const H264: &[&str] = if cfg!(windows) { &["-c:v", "h264_mf", "-profile:v", "100"] } else { &["-c:v", "libx264"] };
const MARQUE: &str = "@AE@";

/// Avancement réel, remis au fil de l'eau.
#[derive(Clone, Debug, PartialEq)]
pub enum Avancee {
    /// Moteur en cours d'installation, ou deux conversions déjà en marche.
    Attente,
    /// Ce qu'yt-dlp a lu sur la page.
    Fiche { titre: Option<String>, duree: Option<f64>, plateforme: Option<String> },
    /// Miniature enregistrée à côté du transfert.
    Miniature,
    /// Réception : octets reçus, total exact, débit mesuré ; absents : inconnus.
    Reception { recus: Option<u64>, total: Option<u64>, vitesse: Option<u64>, progression: Option<f64> },
    Pause,
    /// Fusion ou conversion par FFmpeg.
    Conversion(Option<f64>),
}

#[derive(Debug, PartialEq)]
pub enum Issue {
    /// Arrêtée à la demande, `.part` gardés : `executer` reprend où elle en était.
    Pause,
    Echec(Echec),
}

impl From<Echec> for Issue {
    fn from(e: Echec) -> Self {
        Issue::Echec(e)
    }
}

#[derive(Debug, PartialEq)]
pub struct Fini {
    pub chemin: PathBuf,
    pub taille: u64,
    pub avis: Option<String>,
}

pub struct Contexte<'a> {
    pub ytdlp: PathBuf,
    pub outils: Outils,
    /// Cache d'yt-dlp (`R\moteur\cache`).
    pub cache: PathBuf,
    pub dossier: PathBuf,
    pub miniature: PathBuf,
    pub url: &'a str,
    pub format: &'a str,
    pub reception: &'a dyn Fn() -> Result<Reception, Echec>,
    pub espace: &'a dyn Fn(&Path) -> Option<u64>,
    pub arret: &'a dyn Fn() -> bool,
    pub pause: &'a dyn Fn() -> bool,
}

type Avance<'a> = &'a mut dyn FnMut(Avancee);

/// Toute la conversion. Le dossier de travail reste en place : l'appelant l'efface (sauf en pause).
pub fn executer(c: &Contexte, avance: Avance) -> Result<Fini, Issue> {
    fs::create_dir_all(&c.dossier).map_err(|e| travail_refuse(&e))?;
    place(c, &c.dossier, 0)?;
    avance(Avancee::Reception { recus: None, total: None, vitesse: None, progression: None });
    let (media, fiche) = telecharger(c, avance)?;
    let (fini, ext) = finaliser(c, &media, &fiche, avance)?;
    let mut f = poser(c, &fini, &nettoyer_titre(&fiche.titre), ext, avance)?;
    if fiche.plusieurs {
        let avis = "Cette page contient plusieurs vidéos : seule la première est convertie.";
        f.avis = Some(f.avis.map_or(avis.into(), |a| format!("{a} {avis}")));
    }
    Ok(f)
}

fn travail_refuse(e: &io::Error) -> Echec {
    match e.kind() {
        io::ErrorKind::StorageFull => erreurs::disque_plein(),
        _ => echec("ecriture", format!("Écriture impossible dans le dossier de travail d'AETHRYON ({}) : autorise AETHRYON Desktop dans ton antivirus, puis réessaie.", flux::raison_io(e))),
    }
}

/// Il reste `besoin` octets, et la marge, sur le disque de `ou`. Espace inconnu : on essaie.
fn place(c: &Contexte, ou: &Path, besoin: u64) -> Result<(), Echec> {
    match (c.espace)(ou) {
        Some(libre) if libre < besoin + MARGE => Err(echec("espace", format!("Il manque {} d'espace libre : libère de la place, puis réessaie.", flux::taille_lisible(besoin + MARGE - libre)))),
        _ => Ok(()),
    }
}

// ---- 1. Réception par yt-dlp ------------------------------------------------------------------------------------------

/// Ce qu'yt-dlp dit de la vidéo.
#[derive(Default)]
struct Fiche {
    titre: String,
    auteur: Option<String>,
    duree: Option<f64>,
    direct: bool,
    plusieurs: bool,
    adresse: String,
    extracteur: String,
}

fn texte(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(Value::as_str).map(String::from).filter(|s| !s.trim().is_empty())
}

fn nombre(v: &Value, k: &str) -> Option<u64> {
    v.get(k).and_then(Value::as_f64).filter(|n| n.is_finite() && *n >= 0.0).map(|n| n as u64)
}

fn lire_fiche(v: &Value) -> Fiche {
    Fiche {
        titre: texte(v, "title").unwrap_or_default(),
        auteur: ["artist", "uploader", "channel"].iter().find_map(|k| texte(v, k)),
        duree: v.get("duration").and_then(Value::as_f64).filter(|d| d.is_finite() && *d > 0.0),
        direct: v.get("is_live") == Some(&Value::Bool(true)),
        plusieurs: ["playlist_count", "n_entries"].iter().any(|k| nombre(v, k).is_some_and(|n| n > 1)),
        adresse: texte(v, "webpage_url").unwrap_or_default(),
        extracteur: texte(v, "extractor_key").unwrap_or_default(),
    }
}

/// Une ligne d'yt-dlp : sa lettre et ses valeurs JSON. Forme exacte, ou rien.
fn analyser(ligne: &str) -> Option<(char, Vec<Value>)> {
    let r = ligne.strip_prefix(MARQUE)?;
    let lettre = r.chars().next().filter(char::is_ascii_uppercase)?;
    let v: Result<Vec<Value>, _> = serde_json::Deserializer::from_str(r[1..].strip_prefix(' ')?).into_iter().collect();
    v.ok().map(|v| (lettre, v))
}

#[derive(Default)]
struct Piste {
    id: String,
    /// Taille exacte, si le site la donne.
    taille: Option<u64>,
    /// Part dans la progression quand une taille manque : estimation d'yt-dlp.
    poids: Option<u64>,
    recus: u64,
    fragments: Option<f64>,
    finie: bool,
}

/// Pistes reçues l'une après l'autre (image, puis son).
#[derive(Default)]
struct Suivi {
    pistes: Vec<Piste>,
    debit: Debit,
}

impl Suivi {
    /// Ligne « F » : pistes choisies (liste), ou une seule (second élément).
    fn annoncer(&mut self, choisies: &Value, seule: &Value) {
        let l = choisies.as_array().filter(|l| !l.is_empty()).cloned().unwrap_or_else(|| vec![seule.clone()]);
        self.pistes = l.iter().map(|p| {
            let taille = nombre(p, "filesize").filter(|n| *n > 0);
            Piste { id: texte(p, "format_id").unwrap_or_default(), taille, poids: taille.or(nombre(p, "filesize_approx")).filter(|n| *n > 0), ..Piste::default() }
        }).collect();
    }

    /// Octets à prévoir sur le disque de travail : les pistes et leur fusion.
    fn besoin(&self) -> u64 {
        2 * self.pistes.iter().filter_map(|p| p.poids).sum::<u64>()
    }

    /// Ligne « P » : avancement d'une piste.
    fn noter(&mut self, v: &Value, id: &str) -> Avancee {
        let i = self.pistes.iter().position(|p| p.id == id).unwrap_or_else(|| {
            self.pistes.push(Piste { id: id.into(), ..Piste::default() });
            self.pistes.len() - 1
        });
        let p = &mut self.pistes[i];
        p.finie = v.get("status").and_then(Value::as_str) == Some("finished");
        p.taille = nombre(v, "total_bytes").filter(|n| *n > 0).or(p.taille);
        p.poids = p.taille.or(nombre(v, "total_bytes_estimate").filter(|n| *n > 0)).or(p.poids);
        let recus = nombre(v, "downloaded_bytes").or(p.taille.filter(|_| p.finie)).unwrap_or(p.recus);
        // Reprise d'un `.part` : ce qui était déjà là n'est pas du débit.
        if p.recus == 0 && recus > 4 * 1024 * 1024 {
            self.debit.oublier();
        }
        p.recus = recus;
        p.fragments = nombre(v, "fragment_index").zip(nombre(v, "fragment_count")).filter(|(_, n)| *n > 0).map(|(k, n)| (k as f64 / n as f64).min(1.0));
        self.avancee()
    }

    fn avancee(&mut self) -> Avancee {
        let recus = self.pistes.iter().map(|p| p.recus).sum::<u64>();
        let total = self.pistes.iter().map(|p| p.taille).sum::<Option<u64>>().filter(|t| *t > 0 && *t >= recus);
        let progression = total.map(|t| recus as f64 / t as f64).or_else(|| self.parts());
        Avancee::Reception { recus: Some(recus), total, vitesse: self.debit.noter(recus), progression }
    }

    /// Sans total exact : part de chaque piste (fragments, ou piste finie), pondérée par sa taille estimée.
    fn parts(&self) -> Option<f64> {
        let poids: Vec<f64> = match self.pistes.iter().map(|p| p.poids).collect::<Option<Vec<_>>>() {
            Some(p) => p.iter().map(|p| *p as f64).collect(),
            None => vec![1.0; self.pistes.len()],
        };
        let mut fait = 0.0;
        for (p, poids) in self.pistes.iter().zip(&poids) {
            fait += poids * match p.taille {
                _ if p.finie => 1.0,
                Some(t) => (p.recus as f64 / t as f64).min(1.0),
                None if p.recus == 0 && p.fragments.is_none() => 0.0,
                None => p.fragments?,
            };
        }
        let somme: f64 = poids.iter().sum();
        (somme > 0.0 && fait > 0.0).then(|| fait / somme)
    }
}

/// Arguments d'yt-dlp. Le lien vient en dernier, après `--` : il ne peut pas être pris pour une option.
fn arguments(c: &Contexte) -> Vec<OsString> {
    let mut a: Vec<OsString> = Vec::new();
    let mut o = |l: &[&str]| a.extend(l.iter().map(OsString::from));
    // Rien de la machine : ni réglages, ni greffons, ni autre moteur JavaScript, ni code téléchargé par yt-dlp.
    o(&["--ignore-config", "--no-plugin-dirs", "--no-remote-components", "--no-js-runtimes"]);
    // Le blocage géographique n'est pas contourné : l'utilisateur en est averti.
    o(&["--xff", "never", "--color", "never", "--encoding", "utf-8", "--newline", "--progress", "--progress-delta", "0.5"]);
    o(&["--progress-template", "download:@AE@P %(progress.{status,downloaded_bytes,total_bytes,total_bytes_estimate,fragment_index,fragment_count})j %(info.format_id)j"]);
    o(&["--progress-template", "postprocess:@AE@T %(progress.{status,postprocessor})j"]);
    o(&["--no-simulate", "--print", "pre_process:@AE@D %(.{title,artist,uploader,channel,duration,is_live,playlist_count,n_entries,webpage_url,extractor_key})j"]);
    o(&["--print", "before_dl:@AE@F %(requested_formats.:.{format_id,filesize,filesize_approx})j %(.{format_id,filesize,filesize_approx})j"]);
    o(&["--print", "after_move:@AE@X %(filepath)j", "--no-playlist", "--playlist-items", "1", "--match-filters", &lien::filtre()]);
    o(&["--socket-timeout", "20", "--retries", "5", "--fragment-retries", "5", "--concurrent-fragments", "4", "--abort-on-unavailable-fragments", "--write-thumbnail"]);
    let tiktok = conversion::plateforme(c.url) == Some("tiktok");
    match c.format {
        // La piste « son » de TikTok est le morceau d'origine, pas le son de la vidéo.
        "mp3" => o(&["-f", if tiktok { "b/ba" } else { "ba/b" }, "-S", "lang,channels:2"]),
        // H.264 + AAC jusqu'en 1080p, s'il n'est pas minuscule ; sinon le meilleur jusqu'en 1080p, remis en H.264 ensuite.
        _ => o(&[
            "-f", "bv*[vcodec~='^(avc|h264)'][height>=?480]+ba[acodec~='^(mp4a|aac)']/b[vcodec~='^(avc|h264)'][acodec~='^(mp4a|aac)'][height>=?480]/bv*+ba/b", "-S",
            "lang,res:1080,hdr:SDR,vcodec:h264,fps,acodec:aac,channels:2", "--merge-output-format", "mp4/mkv",
        ]),
    }
    if let Some(q) = &c.outils.quickjs {
        let mut r = OsString::from("quickjs:");
        r.push(q);
        a.extend(["--js-runtimes".into(), r]);
    }
    a.extend(["--ffmpeg-location".into(), c.outils.dossier.clone().into(), "--cache-dir".into(), c.cache.clone().into()]);
    a.extend(["-o", "media.%(ext)s", "--", c.url].map(OsString::from));
    a
}

fn telecharger(c: &Contexte, avance: Avance) -> Result<(PathBuf, Fiche), Issue> {
    let plateforme = conversion::plateforme(c.url);
    let (mut fiche, mut suivi) = (None::<Fiche>, Suivi::default());
    let (mut fichier, mut manque, mut erreurs) = (None::<PathBuf>, None::<Echec>, String::new());
    let stop = AtomicBool::new(false);
    let arret = || stop.load(Ordering::SeqCst) || (c.arret)() || (c.pause)();
    let fin = processus::suivre(&c.ytdlp, &arguments(c), &c.dossier, SILENCE, &arret, &mut |erreur, l| {
        if erreur {
            if erreurs.len() < 64 * 1024 {
                erreurs.push_str(l);
                erreurs.push('\n');
            }
            return;
        }
        match analyser(l) {
            Some(('D', v)) if v.len() == 1 => {
                let f = lire_fiche(&v[0]);
                let titre = Some(nettoyer_titre(&f.titre)).filter(|t| t != TITRE_DEFAUT);
                avance(Avancee::Fiche { titre, duree: f.duree, plateforme: lien::plateforme(&f.adresse) });
                fiche = Some(f);
            }
            Some(('F', v)) if v.len() == 2 => {
                suivi.annoncer(&v[0], &v[1]);
                if let Err(e) = place(c, &c.dossier, suivi.besoin()) {
                    manque = Some(e);
                    stop.store(true, Ordering::SeqCst);
                }
                // yt-dlp a déjà écrit la miniature du site : l'utilisateur la voit pendant la réception.
                if ["webp", "jpg", "jpeg", "png"].iter().map(|x| format!("media.{x}")).any(|m| c.dossier.join(&m).is_file() && miniature(c, &m, None)) {
                    avance(Avancee::Miniature);
                }
            }
            Some(('P', v)) if v.len() == 2 => avance(suivi.noter(&v[0], v[1].as_str().unwrap_or_default())),
            Some(('T', v)) if v.len() == 1 && v[0]["status"] == "started" && v[0]["postprocessor"] != "MoveFiles" => avance(Avancee::Conversion(None)),
            // Nom seulement : jamais un chemin hors du dossier de travail.
            Some(('X', v)) if v.len() == 1 => fichier = v[0].as_str().and_then(|p| Path::new(p).file_name()).map(|n| c.dossier.join(n)),
            _ => {}
        }
    });
    if let Some(e) = manque {
        return Err(e.into());
    }
    let echoue = |e: Echec| {
        journal::avert("moteur", &format!("yt-dlp ({}) : {} ; {}", fiche.as_ref().map_or("-", |f| f.extracteur.as_str()), e.code, erreurs::technique(&erreurs)));
        Err(Issue::Echec(e))
    };
    match fin {
        Err(e) => return echoue(Echec { maj: true, ..echec("moteur_absent", format!("Le moteur ne démarre pas ({}) : dans Réglages › Avancé, clique sur « Vérifier ».", e.kind())) }),
        Ok(Fin::Arretee) if (c.arret)() => return Err(erreurs::annule().into()),
        Ok(Fin::Arretee) => return Err(Issue::Pause),
        Ok(Fin::Muette) => return echoue(echec("reseau", "Le site ne répond plus : réessaie dans un instant.")),
        Ok(Fin::Code(Some(0))) => {}
        Ok(Fin::Code(_)) => return echoue(erreurs::traduire(&erreurs, plateforme, plateforme.is_some())),
    }
    let Some(f) = fiche else { return echoue(erreurs::aucune_video()) };
    // Adresse finale (redirection, lecteur intégré) : les mêmes refus que pour le lien donné.
    if let Some(nom) = lien::refusee(&f.adresse) {
        return Err(lien::refus_plateforme(nom).into());
    }
    if f.direct {
        return Err(echec("direct", "C'est un direct en cours : réessaie quand la rediffusion est en ligne.").into());
    }
    match fichier.filter(|p| p.is_file()) {
        Some(p) => {
            journal::info("moteur", &format!("Reçu par yt-dlp ({}).", f.extracteur));
            Ok((p, f))
        }
        None => Err(erreurs::aucune_video().into()),
    }
}

// ---- 2. FFprobe, puis FFmpeg ------------------------------------------------------------------------------------------

#[derive(Debug, PartialEq)]
struct Video {
    index: u64,
    codec: String,
    pixels: String,
    largeur: u32,
    hauteur: u32,
    ips: f64,
}

/// Ce que contient vraiment le fichier reçu.
#[derive(Debug, Default, PartialEq)]
struct Contenu {
    conteneur: String,
    duree: Option<f64>,
    video: Option<Video>,
    /// Piste son : numéro et codec.
    son: Option<(u64, String)>,
}

fn lire_contenu(v: &Value) -> Contenu {
    let conteneur = texte(&v["format"], "format_name").unwrap_or_default();
    // Une image seule n'est pas une vidéo (lien direct vers une photo).
    let image = conteneur.ends_with("_pipe") || conteneur == "image2";
    let decimal = |x: &Value| x.as_str().and_then(|s| s.parse::<f64>().ok()).filter(|d| d.is_finite() && *d > 0.0);
    let pistes = v["streams"].as_array().cloned().unwrap_or_default();
    let premiere = |genre: &str| pistes.iter().find(|p| p["codec_type"] == genre && p["disposition"]["attached_pic"] != 1).cloned();
    Contenu {
        duree: decimal(&v["format"]["duration"]),
        video: premiere("video").filter(|_| !image).map(|p| Video {
            index: nombre(&p, "index").unwrap_or(0),
            codec: texte(&p, "codec_name").unwrap_or_default(),
            pixels: texte(&p, "pix_fmt").unwrap_or_default(),
            largeur: nombre(&p, "width").unwrap_or(0) as u32,
            hauteur: nombre(&p, "height").unwrap_or(0) as u32,
            ips: texte(&p, "avg_frame_rate").and_then(|r| r.split_once('/').map(|(a, b)| a.parse::<f64>().unwrap_or(0.0) / b.parse::<f64>().unwrap_or(1.0))).filter(|i| i.is_finite() && *i > 0.0).unwrap_or(30.0),
        }),
        son: premiere("audio").map(|p| (nombre(&p, "index").unwrap_or(0), texte(&p, "codec_name").unwrap_or_default())),
        conteneur,
    }
}

/// Fichier de travail pour FFmpeg : toujours local, jamais une adresse.
fn local(nom: &str) -> OsString {
    format!("file:{nom}").into()
}

fn sonder(c: &Contexte, media: &str) -> Result<Contenu, Echec> {
    let mut a: Vec<OsString> = ["-v", "error", "-protocol_whitelist", "file,pipe", "-of", "json", "-show_format", "-show_streams"].map(OsString::from).to_vec();
    a.push(local(media));
    match processus::sortie(&c.outils.ffprobe, &a, &c.dossier, Duration::from_secs(120), c.arret) {
        Ok((Fin::Code(Some(0)), json, _)) => serde_json::from_str(&json).map(|v| lire_contenu(&v)).map_err(|_| erreurs::aucune_video()),
        _ if (c.arret)() => Err(erreurs::annule()),
        // Page web ou fichier qui n'est pas un média : FFprobe ne le reconnaît pas.
        Ok((Fin::Code(_), ..)) => Err(erreurs::aucune_video()),
        _ => Err(echec("interne", "FFprobe ne démarre pas : réinstalle AETHRYON Desktop avec AETHRYON Setup.")),
    }
}

/// Fichier prêt à être posé (dans le dossier de travail) et son extension.
fn finaliser(c: &Contexte, media: &Path, fiche: &Fiche, avance: Avance) -> Result<(PathBuf, &'static str), Issue> {
    avance(Avancee::Conversion(None));
    let nom = media.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let x = sonder(c, &nom)?;
    let duree = x.duree.or(fiche.duree);
    if c.format == "mp3" {
        let Some((son, _)) = &x.son else {
            return Err(echec("introuvable", "Cette vidéo n'a pas de son : choisis MP4.").into());
        };
        let mut a: Vec<OsString> = ["-map", &format!("0:{son}"), "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "192k", "-id3v2_version", "3"].map(OsString::from).to_vec();
        for (cle, v) in [("title", Some(nettoyer_titre(&fiche.titre))), ("artist", fiche.auteur.as_deref().map(nettoyer_titre))] {
            if let Some(v) = v {
                a.extend(["-metadata".into(), format!("{cle}={v}").into()]);
            }
        }
        a.extend(["-f", "mp3"].map(OsString::from));
        ffmpeg(c, &nom, &a, "sortie.mp3", duree, avance)?;
        return Ok((c.dossier.join("sortie.mp3"), "mp3"));
    }
    let Some(v) = &x.video else {
        return Err(if x.son.is_some() { echec("introuvable", "Cette page n'a que du son : choisis MP3.") } else { erreurs::aucune_video() }.into());
    };
    let image_bonne = v.codec == "h264" && matches!(v.pixels.as_str(), "yuv420p" | "yuvj420p");
    let son_bon = x.son.as_ref().is_none_or(|(_, codec)| codec == "aac");
    let fini = if image_bonne && son_bon && x.conteneur.contains("mp4") {
        media.to_path_buf()
    } else {
        let mut a: Vec<OsString> = vec!["-map".into(), format!("0:{}", v.index).into()];
        if let Some((son, _)) = &x.son {
            a.extend(["-map".into(), format!("0:{son}").into()]);
        }
        a.extend(if image_bonne { ["-c:v", "copy"].map(OsString::from).to_vec() } else { reencodage(v) });
        a.extend(if son_bon { &["-c:a", "copy"][..] } else { &["-c:a", "aac", "-b:a", "192k", "-ac", "2"] }.iter().map(OsString::from));
        a.extend(["-movflags", "+faststart", "-f", "mp4"].map(OsString::from));
        journal::info("moteur", &format!("MP4 : image {} ({}), son {}.", if image_bonne { "copiée" } else { "réencodée" }, v.codec, if son_bon { "copié" } else { "réencodé" }));
        ffmpeg(c, &nom, &a, "sortie.mp4", duree, avance)?;
        c.dossier.join("sortie.mp4")
    };
    // Le site n'en donnait pas : une image de la vidéo elle-même.
    let source = fini.file_name().unwrap_or_default().to_string_lossy();
    if !c.miniature.exists() && miniature(c, &source, Some(duree.map_or(0.0, |d| (d * 0.1).min(10.0)))) {
        avance(Avancee::Miniature);
    }
    Ok((fini, "mp4"))
}

/// H.264 lisible partout : 8 bits, 1080p et 60 images par seconde au plus, dimensions paires, débit selon l'image.
fn reencodage(v: &Video) -> Vec<OsString> {
    let (petit, grand) = (v.largeur.min(v.hauteur).max(2) as f64, v.largeur.max(v.hauteur).max(2) as f64);
    let echelle = (COTE_MAX as f64 / petit).min(1.0);
    let debit = (petit * grand * echelle * echelle * v.ips.min(IPS_MAX) * 0.1).clamp(1_000_000.0, 16_000_000.0) as u64;
    let filtre = format!("scale=w='if(gt(iw,ih),-2,trunc(min({COTE_MAX},iw)/2)*2)':h='if(gt(iw,ih),trunc(min({COTE_MAX},ih)/2)*2,-2)',format=yuv420p");
    [&["-vf", &filtre, "-fpsmax", &IPS_MAX.to_string()], H264, &["-b:v", &debit.to_string()]].concat().iter().map(OsString::from).collect()
}

/// Lance FFmpeg de `entree` vers `sortie`, tous deux dans le dossier de travail ; progression : temps écrit sur la durée.
fn ffmpeg(c: &Contexte, entree: &str, options: &[OsString], sortie: &str, duree: Option<f64>, avance: Avance) -> Result<(), Echec> {
    let mut a = base_ffmpeg();
    a.extend(["-i".into(), local(entree)]);
    a.extend_from_slice(options);
    a.extend(["-progress", "pipe:1", "-nostats"].map(OsString::from));
    a.push(local(sortie));
    let mut erreurs = String::new();
    let fin = processus::suivre(&c.outils.ffmpeg, &a, &c.dossier, SILENCE, c.arret, &mut |erreur, l| {
        if erreur && erreurs.len() < 16 * 1024 {
            erreurs.push_str(l);
            erreurs.push('\n');
        }
        if let (Some(us), Some(d)) = (l.strip_prefix("out_time_us=").and_then(|v| v.parse::<f64>().ok()), duree) {
            avance(Avancee::Conversion(Some((us / 1e6 / d).clamp(0.0, 1.0))));
        }
    });
    let e = match fin {
        Ok(Fin::Code(Some(0))) if fs::metadata(c.dossier.join(sortie)).is_ok_and(|m| m.len() > 0) => return Ok(()),
        _ if (c.arret)() => return Err(erreurs::annule()),
        _ if erreurs.contains("No space left") || erreurs.contains("ENOSPC") => erreurs::disque_plein(),
        // Éditions « N » de Windows, sans Media Foundation.
        _ if ["mfplat.dll failed", "could not find any MFT", "could not create MFT"].iter().any(|m| erreurs.contains(m)) => {
            echec("interne", "Windows n'a pas son encodeur vidéo : installe le « Pack de fonctionnalités multimédias » de Windows, puis réessaie.")
        }
        _ => echec("interne", "FFmpeg n'a pas pu convertir cette vidéo : réessaie, ou choisis-en une autre."),
    };
    let derniere = erreurs.lines().last().unwrap_or("").chars().take(200).collect::<String>();
    journal::avert("moteur", &format!("FFmpeg ({fin:?}) : {} ; {derniere}", e.code));
    Err(e)
}

fn base_ffmpeg() -> Vec<OsString> {
    ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-protocol_whitelist", "file,pipe"].map(OsString::from).to_vec()
}

/// Miniature JPEG (480 px de large au plus) d'une image du dossier de travail, ou d'une vidéo à l'instant `a`.
fn miniature(c: &Contexte, source: &str, a: Option<f64>) -> bool {
    let mut args = base_ffmpeg();
    if let Some(t) = a {
        args.extend(["-ss".into(), format!("{t:.2}").into()]);
    }
    args.extend(["-i".into(), local(source)]);
    args.extend(["-map", "0:v:0", "-frames:v", "1", "-vf", "scale=w='min(480,iw)':h=-2:out_range=pc,format=yuvj420p", "-c:v", "mjpeg", "-q:v", "4", "-f", "image2", "-update", "1"].map(OsString::from));
    args.push(local("miniature.jpg"));
    let faite = matches!(processus::sortie(&c.outils.ffmpeg, &args, &c.dossier, Duration::from_secs(20), c.arret), Ok((Fin::Code(Some(0)), ..)));
    let octets = fs::read(c.dossier.join("miniature.jpg")).unwrap_or_default();
    faite && octets.starts_with(&[0xFF, 0xD8, 0xFF]) && octets.len() < 2 * 1024 * 1024 && atomique::ecrire(&c.miniature, &octets).is_ok()
}

// ---- 3. Dossier de réception ------------------------------------------------------------------------------------------

/// Titre sans caractère de contrôle ni d'écriture inversée (il pourrait cacher la vraie extension d'un fichier).
pub fn nettoyer_titre(t: &str) -> String {
    let invisible = |c: char| matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{2069}' | '\u{FEFF}');
    let t: String = t.chars().map(|c| if c.is_control() { ' ' } else { c }).filter(|c| !invisible(*c)).collect();
    let t: String = t.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(crate::transferts::TITRE_MAX).collect();
    if t.is_empty() { TITRE_DEFAUT.into() } else { t }
}

/// Nom du fichier : titre nettoyé, raccourci pour que le chemin complet (et « (99) », « .part ») tienne sous Windows.
fn nom_final(titre: &str, ext: &str, dossier: &Path) -> String {
    let nom = noms::nettoyer_nom_fichier(&format!("{titre}.{ext}"));
    let place = noms::CHEMIN_MAX.saturating_sub(dossier.to_string_lossy().chars().count() + 11 + ext.len() + 1).max(8);
    let souche = nom.strip_suffix(&format!(".{ext}")).unwrap_or(&nom);
    if souche.chars().count() <= place {
        return nom;
    }
    format!("{}.{ext}", souche.chars().take(place).collect::<String>().trim_end_matches(['.', ' ']))
}

/// Déplace le fichier fini dans le dossier de réception (ou le copie, d'un disque à l'autre) sans jamais écraser.
fn poser(c: &Contexte, fini: &Path, titre: &str, ext: &str, avance: Avance) -> Result<Fini, Issue> {
    let r = (c.reception)()?;
    let taille = fs::metadata(fini).map_err(|e| travail_refuse(&e))?.len();
    let nom = nom_final(titre, ext, &r.dossier);
    let refuse = |e: &io::Error| echec(conversion::CODE_DOSSIER, dossier::expliquer(&r.dossier, e));
    for n in 1..1000 {
        let cible = r.dossier.join(flux::candidat(&nom, n));
        if !flux::libre(&cible) {
            continue;
        }
        let fait = match flux::renommer_sans_ecraser(fini, &cible) {
            Err(e) if e.kind() == io::ErrorKind::CrossesDevices => break,
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            // Antivirus ou indexation : quelques essais espacés.
            Err(_) => flux::renommer_avec_reessais(fini, &cible),
            ok => ok,
        };
        match fait {
            Ok(()) => return Ok(Fini { chemin: cible, taille, avis: r.avis }),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(refuse(&e).into()),
        }
    }
    place(c, &r.dossier, taille)?;
    let stop = AtomicBool::new(false);
    match flux::copier_un(fini, &nom, taille, &r.dossier, &stop, &mut |fait| {
        stop.store((c.arret)(), Ordering::SeqCst);
        avance(Avancee::Conversion((taille > 0).then(|| fait as f64 / taille as f64)));
    }) {
        Ok(chemin) => Ok(Fini { chemin, taille, avis: r.avis }),
        Err(flux::ErreurCopie::Annule) => Err(erreurs::annule().into()),
        Err(flux::ErreurCopie::Echec(m)) if m.contains("disque plein") => Err(erreurs::disque_plein().into()),
        Err(flux::ErreurCopie::Echec(m)) => {
            journal::avert("moteur", &m);
            Err(echec(conversion::CODE_DOSSIER, format!("Enregistrement impossible dans « {} » : choisis un autre dossier.", r.dossier.display())).into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// Lignes réelles d'yt-dlp 2026.12.12.
    #[test]
    fn lignes_analysees_strictement() {
        let (l, v) = analyser(r#"@AE@D {"id": "a", "title": "\u00c9t\u00e9 \u2014 plage", "uploader": "Zo\u00e9 Dupr\u00e9", "duration": 8, "extractor_key": "Generic", "webpage_url": "https://exemple.org/v"}"#).unwrap();
        assert_eq!(l, 'D');
        let f = lire_fiche(&v[0]);
        assert_eq!((f.titre.as_str(), f.auteur.as_deref(), f.duree, f.direct, f.plusieurs), ("Été — plage", Some("Zoé Dupré"), Some(8.0), false, false));
        let (l, v) = analyser(r#"@AE@F [{"format_id": "v720"}, {"format_id": "aac"}] {"format_id": "v720+aac"}"#).unwrap();
        assert_eq!((l, v.len()), ('F', 2));
        for l in ["", "@AE@", "@AE@D", "@AE@D ", "@AE@D{}", "@AE@d {}", "@AE@D {", "@AE@P {} x", "[download] 12%", " @AE@D {}", "@AE@é {}"] {
            assert!(analyser(l).is_none_or(|(_, v)| v.is_empty()), "{l}");
        }
        assert!(lire_fiche(&json!({"is_live": true, "playlist_count": 3})).direct);
        assert!(lire_fiche(&json!({"n_entries": 2})).plusieurs && lire_fiche(&json!({"title": "  "})).titre.is_empty());
    }

    fn reception(a: Avancee) -> (Option<u64>, Option<u64>, Option<f64>) {
        let Avancee::Reception { recus, total, progression, .. } = a else { panic!("{a:?}") };
        (recus, total, progression.map(|p| (p * 1000.0).round() / 1000.0))
    }

    #[test]
    fn progression_reelle_jamais_inventee() {
        // Deux pistes, tailles exactes : total dès le début.
        let mut s = Suivi::default();
        s.annoncer(&json!([{"format_id": "v", "filesize": 900}, {"format_id": "a", "filesize": 100}]), &json!({"format_id": "v+a"}));
        assert_eq!(s.besoin(), 2000);
        assert_eq!(reception(s.noter(&json!({"status": "downloading", "downloaded_bytes": 450, "total_bytes": 900}), "v")), (Some(450), Some(1000), Some(0.45)));
        assert_eq!(reception(s.noter(&json!({"status": "finished", "total_bytes": 900}), "v")), (Some(900), Some(1000), Some(0.9)), "déjà reçue : seule la taille est donnée");
        assert_eq!(reception(s.noter(&json!({"status": "finished", "downloaded_bytes": 100, "total_bytes": 100}), "a")), (Some(1000), Some(1000), Some(1.0)));
        // Tailles annoncées par le serveur seulement : le total n'est connu qu'à la seconde piste.
        let mut s = Suivi::default();
        s.annoncer(&json!([{"format_id": "v", "filesize_approx": 800}, {"format_id": "a", "filesize_approx": 200}]), &json!({}));
        assert_eq!(reception(s.noter(&json!({"status": "downloading", "downloaded_bytes": 400, "total_bytes": 800}), "v")), (Some(400), None, Some(0.4)), "part estimée, total inconnu");
        s.noter(&json!({"status": "finished", "downloaded_bytes": 800, "total_bytes": 800}), "v");
        assert_eq!(reception(s.noter(&json!({"status": "downloading", "downloaded_bytes": 100, "total_bytes": 200}), "a")), (Some(900), Some(1000), Some(0.9)));
        // Fragments sans taille.
        let mut s = Suivi::default();
        s.annoncer(&json!([]), &json!({"format_id": "hls"}));
        assert_eq!(reception(s.noter(&json!({"status": "downloading", "downloaded_bytes": 500, "total_bytes_estimate": 5000.5, "fragment_index": 1, "fragment_count": 10}), "hls")), (Some(500), None, Some(0.1)));
        // Rien de connu : pas de progression.
        let mut s = Suivi::default();
        s.annoncer(&json!([]), &json!({"format_id": "0"}));
        assert_eq!(reception(s.noter(&json!({"status": "downloading", "downloaded_bytes": 500}), "0")), (Some(500), None, None));
        assert_eq!(s.besoin(), 0);
    }

    fn contexte<'a>(url: &'a str, format: &'a str, outils: Outils) -> Contexte<'a> {
        Contexte {
            ytdlp: "yt-dlp".into(), outils, cache: "C:\\R\\cache".into(), dossier: "d".into(), miniature: "m.jpg".into(), url, format,
            reception: &|| Err(erreurs::annule()), espace: &|_| None, arret: &|| false, pause: &|| false,
        }
    }

    fn outils(quickjs: Option<&str>) -> Outils {
        Outils { dossier: "C:\\Mes outils".into(), ffmpeg: "f".into(), ffprobe: "p".into(), quickjs: quickjs.map(PathBuf::from), version_ffmpeg: None, version_quickjs: None }
    }

    #[test]
    fn arguments_en_tableau_lien_apres_les_tirets() {
        let url = "https://exemple.org/v?a=\"&b=$(calc)&c=`x`;--exec=calc";
        let a: Vec<String> = arguments(&contexte(url, "mp4", outils(Some("C:\\Mes outils\\qjs.exe")))).into_iter().map(|x| x.into_string().unwrap()).collect();
        assert_eq!(&a[a.len() - 2..], ["--", url], "le lien, tel quel, en dernier");
        assert_eq!(a.iter().filter(|x| x.contains("exemple.org")).count(), 1);
        assert_eq!(a[0], "--ignore-config");
        let apres = |o: &str| a.iter().position(|x| x == o).map(|i| a[i + 1].as_str());
        assert_eq!(apres("--js-runtimes"), Some("quickjs:C:\\Mes outils\\qjs.exe"));
        assert!(a.iter().position(|x| x == "--no-js-runtimes") < a.iter().position(|x| x == "--js-runtimes"));
        assert_eq!((apres("--ffmpeg-location"), apres("--cache-dir"), apres("--playlist-items")), (Some("C:\\Mes outils"), Some("C:\\R\\cache"), Some("1")));
        for absent in ["--exec", "--http-chunk-size", "--cookies-from-browser", "--no-check-certificates", "-U", "--config-locations"] {
            assert!(!a.iter().any(|x| x == absent), "{absent}");
        }
        assert!(apres("-f").unwrap().starts_with("bv*[vcodec~='^(avc|h264)']"));
        let mp3 = |u: &str| arguments(&contexte(u, "mp3", outils(None))).into_iter().map(|x| x.into_string().unwrap()).collect::<Vec<_>>();
        assert!(mp3("https://exemple.org/v").contains(&"ba/b".to_string()) && mp3("https://www.tiktok.com/@a/video/1").contains(&"b/ba".to_string()));
        assert!(!mp3("https://exemple.org/v").contains(&"--js-runtimes".to_string()), "sans QuickJS, rien n'est promis à yt-dlp");
    }

    #[test]
    fn contenu_lu_par_ffprobe() {
        let v = json!({"format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2", "duration": "8.021000"}, "streams": [
            {"index": 0, "codec_type": "audio", "codec_name": "aac", "disposition": {"attached_pic": 0}},
            {"index": 1, "codec_type": "video", "codec_name": "mjpeg", "disposition": {"attached_pic": 1}},
            {"index": 2, "codec_type": "video", "codec_name": "h264", "pix_fmt": "yuv420p", "width": 1920, "height": 1080, "avg_frame_rate": "30000/1001", "disposition": {"attached_pic": 0}}]});
        let x = lire_contenu(&v);
        assert_eq!((x.duree, x.son), (Some(8.021), Some((0, "aac".into()))));
        let i = x.video.unwrap();
        assert_eq!((i.index, i.codec.as_str(), i.largeur, i.ips.round()), (2, "h264", 1920, 30.0));
        let image = json!({"format": {"format_name": "jpeg_pipe"}, "streams": [{"index": 0, "codec_type": "video", "codec_name": "mjpeg", "width": 10, "height": 10}]});
        assert_eq!(lire_contenu(&image).video, None, "une photo n'est pas une vidéo");
        assert_eq!(lire_contenu(&json!({})), Contenu::default());
    }

    #[test]
    fn reencodage_borne() {
        let v = |l, h, ips| Video { index: 0, codec: "vp9".into(), pixels: "yuv420p".into(), largeur: l, hauteur: h, ips };
        let debit = |v: Video| reencodage(&v).last().unwrap().to_str().unwrap().parse::<u64>().unwrap();
        assert_eq!(debit(v(1920, 1080, 30.0)), 6_220_800);
        assert_eq!(debit(v(1080, 1920, 60.0)), 12_441_600);
        assert_eq!(debit(v(3840, 2160, 120.0)), 12_441_600, "ramenée en 1080p à 60 images par seconde");
        assert_eq!(debit(v(320, 240, 25.0)), 1_000_000);
        assert_eq!(debit(v(0, 0, 30.0)), 1_000_000);
    }

    #[test]
    fn titres_et_noms_de_fichiers() {
        assert_eq!(nettoyer_titre("  Été\u{0}  à\nla\tplage "), "Été à la plage");
        assert_eq!(nettoyer_titre("facture\u{202E}4pm.exe\u{200B}"), "facture4pm.exe");
        assert_eq!(nettoyer_titre("\u{FEFF} \n"), "AETHRYON");
        let d = Path::new("C:\\Users\\moi\\Downloads\\AETHRYON");
        assert_eq!(nom_final("Mr. Robot: S01/E02 ?", "mp4", d), "Mr. Robot S01 E02.mp4");
        assert_eq!(nom_final("CON", "mp3", d), "_CON.mp3");
        let long = nom_final(&"é".repeat(300), "mp4", d);
        assert_eq!(long.chars().count(), noms::NOM_MAX);
        let profond = PathBuf::from(format!("C:\\{}", "d".repeat(190)));
        let n = nom_final(&"a".repeat(300), "mp4", &profond);
        assert!(profond.to_string_lossy().len() + 1 + n.len() + 10 <= noms::CHEMIN_MAX && n.ends_with("a.mp4") && n.len() > 20, "{} {n}", n.len());
    }
}
