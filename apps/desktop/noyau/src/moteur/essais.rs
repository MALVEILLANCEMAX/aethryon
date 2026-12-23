//! Essais du moteur entier avec un FAUX yt-dlp (script qui parle comme la version 2026.12.12), de faux FFmpeg et
//! FFprobe, et un faux GitHub en HTTPS local : installation, mise à jour, attente, file, pause, annulation, erreurs.
//! Le VRAI yt-dlp et de vrais médias : exemple `moteur-essai` (desktop/scripts/essai-moteur.sh).

use super::ytdlp::essais::{archive, publier, script, source};
use super::*;
use crate::reseau::serveur_essai::{Reponse, Serveur};
use std::fs;
use std::os::unix::fs::PermissionsExt;

/// Faux yt-dlp : ce qu'il fait dépend du dernier argument (le lien). Lancé dans le dossier de travail.
const CORPS: &str = r#"for lien; do :; done
fiche() { echo "@AE@D {\"title\": \"$1\", \"uploader\": \"Zo\u00e9\", \"duration\": 8, \"extractor_key\": \"Generic\", \"webpage_url\": \"$2\"$3}"; }
recu() { echo "@AE@P {\"status\": \"$1\", \"downloaded_bytes\": $2, \"total_bytes\": 4000} \"v\""; }
fin() { echo '@AE@T {"status": "started", "postprocessor": "MoveFiles"}'; echo "@AE@X \"$PWD/$1\""; }
echo "$@" >> "$HOME_ESSAI/appels"
case "$lien" in
*/prive) echo "ERROR: [youtube] abc: Private video. Sign in if you've been granted access" >&2; exit 1 ;;
*/casse) echo "ERROR: [youtube] abc: Unable to extract player" >&2; exit 1 ;;
*/direct) fiche Direct "$lien" ', "is_live": true'; exit 0 ;;
*/redirige) fiche Morceau https://soundcloud.com/a/b; exit 0 ;;
*/rien) exit 0 ;;
*/photo) fiche Photo "$lien"; echo '@AE@F [] {"format_id": "0"}'; printf PHOTO > media.jpg; fin media.jpg; exit 0 ;;
*/lent)
  fiche Lent "$lien"; echo '@AE@F [] {"format_id": "v", "filesize": 4000}'
  n=0; [ -f media.mp4.part ] && n=$(wc -c < media.mp4.part)
  echo "depart $n" >> "$HOME_ESSAI/departs"
  sleep 60 & echo $! > "$HOME_ESSAI/petit-enfant"
  while [ $n -lt 4000 ]; do printf 'H264AAC.................................' >> media.mp4.part; n=$((n+40)); recu downloading $n; sleep 0.02; done
  mv media.mp4.part media.mp4; recu finished 4000; kill $(cat "$HOME_ESSAI/petit-enfant"); fin media.mp4; exit 0 ;;
*/vp9) fiche VP9 "$lien" ', "playlist_count": 3'; echo '@AE@F [{"format_id": "v", "filesize": 4000}, {"format_id": "a"}] {"format_id": "v+a"}'; recu finished 4000
  echo '@AE@T {"status": "started", "postprocessor": "Merger"}'; printf VP9OPUS > media.mkv; fin media.mkv; exit 0 ;;
*) fiche '\u00c9t\u00e9 : plage' "$lien"; printf RIFFwebp > media.webp; echo '@AE@F [] {"format_id": "v", "filesize": 4000}'; recu downloading 1000; recu finished 4000; printf H264AAC > media.mp4; fin media.mp4; exit 0 ;;
esac"#;

const FFPROBE: &str = r#"#!/bin/sh
[ "$1" = -version ] && echo "ffprobe version 8.1.4 Copyright" && exit 0
for f; do :; done
piste() { echo "{\"index\": $1, \"codec_type\": \"$2\", \"codec_name\": \"$3\", \"pix_fmt\": \"yuv420p\", \"width\": 640, \"height\": 360, \"avg_frame_rate\": \"30/1\"}"; }
case "$(head -c 4 "${f#file:}")" in
H264) echo "{\"streams\": [$(piste 0 video h264), $(piste 1 audio aac)], \"format\": {\"format_name\": \"mov,mp4,m4a\", \"duration\": \"8.0\"}}" ;;
VP9O) echo "{\"streams\": [$(piste 0 video vp9), $(piste 1 audio opus)], \"format\": {\"format_name\": \"matroska,webm\", \"duration\": \"8.0\"}}" ;;
PHOT) echo "{\"streams\": [$(piste 0 video mjpeg)], \"format\": {\"format_name\": \"jpeg_pipe\"}}" ;;
*) exit 1 ;;
esac"#;

const FFMPEG: &str = r#"#!/bin/sh
[ "$1" = -version ] && echo "ffmpeg version 8.1.4 Copyright" && exit 0
echo "$@" >> "$HOME_ESSAI/ffmpeg"
for f; do :; done
case "$f" in
*miniature.jpg) printf '\377\330\377\340image' > miniature.jpg ;;
*) echo out_time_us=4000000; echo progress=continue; printf "fini $f" > "${f#file:}"; echo out_time_us=8000000; echo progress=end ;;
esac"#;

pub(crate) struct Banc {
    pub d: tempfile::TempDir,
    pub emp: Emplacements,
    pub github: Serveur,
    pub moteur: MoteurPc,
    pub vus: Arc<Mutex<Vec<EtatMoteur>>>,
}

fn executable(p: &Path, octets: &[u8]) {
    fs::write(p, octets).unwrap();
    fs::set_permissions(p, fs::Permissions::from_mode(0o755)).unwrap();
}

impl Banc {
    /// Faux GitHub qui publie `version` en stable (vide : rien n'est publié), outils posés, moteur pas encore démarré.
    pub fn nouveau(version: &str) -> Banc {
        let d = tempfile::tempdir().unwrap();
        let emp = Emplacements::sous(d.path());
        let github = Serveur::demarrer();
        let b = Banc { moteur: Self::moteur(&emp, d.path(), &github, Arc::default()), vus: Arc::default(), d, emp, github };
        let outils = b.d.path().join("outils");
        fs::create_dir_all(&outils).unwrap();
        for (nom, texte) in [("ffmpeg", FFMPEG), ("ffprobe", FFPROBE), ("qjs", "#!/bin/sh\necho v0.18.0")] {
            executable(&outils.join(nom), b.chez_nous(texte).as_bytes());
        }
        if !version.is_empty() {
            b.publier("stable", version, CORPS);
        }
        b.relancer()
    }

    fn moteur(emp: &Emplacements, d: &Path, github: &Serveur, vus: Arc<Mutex<Vec<EtatMoteur>>>) -> MoteurPc {
        MoteurPc::nouveau(emp, d.join("outils"), source(github), Box::new(|_| None), Box::new(move |e| vus.lock().unwrap().push(e.clone())))
    }

    /// Comme au redémarrage d'AETHRYON Desktop : mêmes dossiers, moteur neuf.
    pub fn relancer(mut self) -> Banc {
        self.moteur.arreter();
        self.moteur = Self::moteur(&self.emp, self.d.path(), &self.github, self.vus.clone());
        self
    }

    fn chez_nous(&self, texte: &str) -> String {
        texte.replace("$HOME_ESSAI", &self.d.path().to_string_lossy())
    }

    pub fn publier(&self, canal: &str, version: &str, corps: &str) {
        publier(&self.github, canal, version, &archive(&[("yt-dlp_linux", &script(version, &self.chez_nous(corps)))]));
    }

    fn lu(&self, nom: &str) -> String {
        fs::read_to_string(self.d.path().join(nom)).unwrap_or_default()
    }

    fn medias(&self) -> PathBuf {
        let m = self.d.path().join("Médias");
        fs::create_dir_all(&m).unwrap();
        m
    }

    fn convertir(&self, lien: &str, format: &str, pilote: &Pilote, avance: &mut dyn FnMut(Avancee)) -> Result<Fini, Echec> {
        let m = self.medias();
        self.moteur.convertir(&Demande { id: lien, url: &format!("https://exemple.org/{lien}"), format }, pilote, &|| Ok(Reception { dossier: m.clone(), avis: None }), avance)
    }

    /// Conversion simple : résultat et étapes.
    fn simple(&self, lien: &str, format: &str) -> (Result<Fini, Echec>, Vec<Avancee>) {
        let mut v = Vec::new();
        let r = self.convertir(lien, format, &Pilote::default(), &mut |a| v.push(a));
        assert!(!self.emp.travail().join(lien).exists(), "dossier de travail effacé");
        (r, v)
    }

    /// Le programme lancé par yt-dlp s'est arrêté avec lui (« Z » : tué, pas encore ramassé par le système).
    fn petit_enfant_mort(&self) -> bool {
        let p: i32 = self.lu("petit-enfant").trim().parse().unwrap();
        attendre(|| fs::read_to_string(format!("/proc/{p}/stat")).map_or(true, |s| s.contains(") Z ")))
    }
}

pub(crate) fn attendre(mut f: impl FnMut() -> bool) -> bool {
    let t = Instant::now();
    while t.elapsed() < Duration::from_secs(20) {
        if f() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    false
}

#[test]
fn installation_au_premier_lancement_puis_repos() {
    let b = Banc::nouveau("2026.12.12");
    assert_eq!(b.moteur.etat().etat, Statut::Absent);
    b.moteur.demarrer();
    assert!(attendre(|| b.moteur.etat().etat == Statut::Pret), "{:?}", b.moteur.etat());
    let e = b.moteur.etat();
    assert_eq!(e.versions, Some(Versions { ytdlp: "2026.12.12".into(), ffmpeg: Some("8.1.4".into()), quickjs: Some("0.18.0".into()) }));
    assert!(e.etape.is_none() && e.message.is_none() && e.verifie_le.is_some());
    let vus: Vec<(Statut, Option<Etape>)> = b.vus.lock().unwrap().iter().map(|e| (e.etat, e.etape)).collect();
    for x in [Etape::Recherche, Etape::Telechargement, Etape::Verification, Etape::Essai] {
        assert!(vus.contains(&(Statut::Installation, Some(x))), "{x:?} : {vus:?}");
    }
    assert!(b.vus.lock().unwrap().iter().any(|e| e.etape == Some(Etape::Telechargement) && e.total > 0 && e.fait == e.total));
    let json = serde_json::to_value(&e).unwrap();
    assert_eq!((json["etat"].as_str(), json["etape"].is_null(), json["versions"]["ytdlp"].as_str(), json["verifieLe"].is_string()), (Some("pret"), true, Some("2026.12.12"), true));
    // Redémarrage : prêt tout de suite, sans réseau.
    let n = b.github.requetes.lock().unwrap().len();
    let b = b.relancer();
    assert_eq!(b.moteur.etat().etat, Statut::Pret);
    b.moteur.demarrer();
    assert!(attendre(|| b.moteur.etat().versions.is_some_and(|v| v.ffmpeg.is_some())));
    assert_eq!(b.github.requetes.lock().unwrap().len(), n, "rien demandé à GitHub");
    b.moteur.arreter();
}

#[test]
fn installation_impossible_puis_reparee() {
    let b = Banc::nouveau("");
    b.moteur.demarrer();
    assert!(attendre(|| b.moteur.etat().etat == Statut::Erreur));
    assert!(b.moteur.etat().message.is_some_and(|m| m.contains("404")));
    // Une conversion redemande l'installation, l'attend, et dit pourquoi elle échoue.
    let (r, v) = b.simple("bon", "mp4");
    assert_eq!(r.unwrap_err().code, "moteur_absent");
    assert_eq!(v, [Avancee::Attente]);
    // Version qui ne démarre pas : jamais activée.
    publier(&b.github, "stable", "2026.12.12", &archive(&[("yt-dlp_linux", b"#!/bin/sh\nexit 9\n")]));
    b.moteur.installer();
    assert!(attendre(|| b.moteur.etat().message.is_some_and(|m| m.contains("code 9"))), "{:?}", b.moteur.etat());
    assert_eq!(b.moteur.etat().etat, Statut::Erreur);
    b.publier("stable", "2026.12.12", CORPS);
    b.moteur.installer();
    assert!(attendre(|| b.moteur.etat().etat == Statut::Pret));
    // Réparation : l'exécutable abîmé est remplacé.
    executable(&b.emp.moteur().join("yt-dlp/2026.12.12/yt-dlp_linux"), b"#!/bin/sh\nexit 1\n");
    b.moteur.installer();
    assert!(attendre(|| b.moteur.etat().etape.is_none()));
    assert_eq!(b.simple("bon", "mp4").0.unwrap().taille, 7);
    // FFmpeg absent : dit clairement, sans rien télécharger.
    fs::remove_file(b.d.path().join("outils/ffmpeg")).unwrap();
    let b = b.relancer();
    assert!(b.moteur.etat().etat == Statut::Erreur && b.moteur.etat().message.unwrap().contains("réinstalle"));
    b.moteur.arreter();
}

#[test]
fn conversion_demandee_avant_la_fin_de_l_installation() {
    let b = Banc::nouveau("2026.12.12");
    b.moteur.demarrer();
    let (r, v) = b.simple("bon", "mp4");
    let f = r.unwrap();
    assert_eq!(f.chemin, b.medias().join("Été plage.mp4"));
    assert_eq!(fs::read(&f.chemin).unwrap(), b"H264AAC", "copié tel quel : aucun réencodage");
    assert_eq!(v[0], Avancee::Attente);
    assert!(v.contains(&Avancee::Fiche { titre: Some("Été : plage".into()), duree: Some(8.0), plateforme: Some("exemple".into()) }), "{v:?}");
    assert!(v.contains(&Avancee::Reception { recus: Some(1000), total: Some(4000), vitesse: None, progression: Some(0.25) }), "{v:?}");
    assert!(v.contains(&Avancee::Miniature) && fs::read(b.emp.miniature_transfert("bon")).unwrap().starts_with(&[0xFF, 0xD8, 0xFF]));
    assert_eq!(v.last(), Some(&Avancee::Conversion(None)));
    // Même titre : « (2) », rien d'écrasé.
    assert_eq!(b.simple("bon", "mp4").0.unwrap().chemin, b.medias().join("Été plage (2).mp4"));
    b.moteur.arreter();
}

#[test]
fn reencodage_mp3_et_erreurs_traduites() {
    let b = Banc::nouveau("2026.12.12");
    b.moteur.demarrer();
    let (r, v) = b.simple("vp9", "mp4");
    let f = r.unwrap();
    assert!(f.avis.unwrap().contains("plusieurs vidéos") && f.chemin.ends_with("VP9.mp4"));
    assert!(v.contains(&Avancee::Conversion(Some(0.5))) && v.contains(&Avancee::Conversion(Some(1.0))), "{v:?}");
    let appels = b.lu("ffmpeg");
    assert!(appels.contains("-map 0:0 -map 0:1 -vf") && appels.contains("-c:v libx264") && appels.contains("-c:a aac"), "{appels}");
    let f = b.simple("bon", "mp3").0.unwrap();
    assert!(f.chemin.ends_with("Été plage.mp3"));
    let appels = b.lu("ffmpeg");
    assert!(appels.contains("libmp3lame -b:a 192k") && appels.contains("title=Été : plage") && appels.contains("artist=Zoé"), "{appels}");
    for (lien, code, texte) in [
        ("prive", "prive", "privée"),
        ("direct", "direct", "direct"),
        ("redirige", "lien_refuse", "SoundCloud ne permet pas la conversion."),
        ("rien", "introuvable", "Aucune vidéo"),
        ("photo", "introuvable", "Aucune vidéo"),
    ] {
        let e = b.simple(lien, "mp4").0.unwrap_err();
        assert!(e.code == code && e.message.contains(texte), "{lien} : {e:?}");
    }
    assert_eq!(fs::read_dir(b.medias()).unwrap().count(), 2, "aucun fichier pour une erreur");
    b.moteur.arreter();
}

#[test]
fn annulation_pause_et_reprise() {
    let b = Banc::nouveau("2026.12.12");
    b.moteur.demarrer();
    // Annulation : tout l'arbre s'arrête, rien ne reste.
    let p = Pilote::default();
    let r = b.convertir("lent", "mp4", &p, &mut |a| if matches!(a, Avancee::Reception { recus: Some(n), .. } if n > 400) { p.annuler() });
    assert_eq!(r.unwrap_err(), erreurs::annule());
    assert!(b.petit_enfant_mort() && !b.emp.travail().join("lent").exists());
    assert_eq!(fs::read_dir(b.medias()).unwrap().count(), 0);
    // Pause : arrêt, `.part` gardé, place rendue ; reprise : la suite seulement.
    let p = Arc::new(Pilote::default());
    let (mut pauses, mut au_repos) = (0, (false, 9, false));
    let r = b.convertir("lent", "mp4", &p, &mut |a| match a {
        Avancee::Reception { recus: Some(n), .. } if n > 2000 && pauses == 0 => p.mettre_en_pause(true),
        Avancee::Pause => {
            pauses += 1;
            au_repos = (b.petit_enfant_mort(), b.moteur.verrou().actives, b.emp.travail().join("lent/media.mp4.part").exists());
            let p = p.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(300));
                p.mettre_en_pause(false);
            });
        }
        _ => {}
    });
    assert_eq!(r.unwrap().taille, 4000);
    assert_eq!((pauses, au_repos), (1, (true, 0, true)));
    let departs: Vec<u32> = b.lu("departs").lines().map(|l| l.trim_start_matches("depart ").parse().unwrap()).collect();
    assert!(departs.len() == 3 && departs[..2] == [0, 0] && departs[2] > 2000, "{departs:?}");
    // Annulée pendant la pause.
    let p = Pilote::default();
    let r = b.convertir("lent", "mp4", &p, &mut |a| match a {
        Avancee::Reception { recus: Some(_), .. } => p.mettre_en_pause(true),
        Avancee::Pause => p.annuler(),
        _ => {}
    });
    assert!(r.unwrap_err().code == "annule" && !b.emp.travail().join("lent").exists());
    b.moteur.arreter();
}

#[test]
fn deux_conversions_a_la_fois() {
    let b = Banc::nouveau("2026.12.12");
    b.moteur.demarrer();
    assert!(attendre(|| b.moteur.etat().etat == Statut::Pret));
    let (actives, max) = (std::sync::atomic::AtomicUsize::new(0), std::sync::atomic::AtomicUsize::new(0));
    let m = b.medias();
    std::thread::scope(|s| {
        for i in 0..5 {
            let (b, m, actives, max) = (&b, &m, &actives, &max);
            s.spawn(move || {
                let mut compte = false;
                let r = b.moteur.convertir(&Demande { id: &format!("c{i}"), url: "https://exemple.org/lent", format: "mp4" }, &Pilote::default(), &|| Ok(Reception { dossier: m.clone(), avis: None }), &mut |a| {
                    if matches!(a, Avancee::Reception { recus: None, .. }) {
                        compte = true;
                        max.fetch_max(actives.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
                    }
                    if compte && a == Avancee::Conversion(None) {
                        compte = false;
                        actives.fetch_sub(1, Ordering::SeqCst);
                    }
                });
                assert!(r.is_ok(), "{r:?}");
            });
        }
    });
    assert_eq!(max.into_inner(), 2);
    assert_eq!(fs::read_dir(&m).unwrap().count(), 5, "cinq noms différents");
    b.moteur.arreter();
}

/// Une vidéo échoue avec une version ancienne : stable plus récente, un seul nouvel essai ; puis canal quotidien.
#[test]
fn echec_mise_a_jour_puis_un_nouvel_essai() {
    let b = Banc::nouveau("2026.10.01");
    b.moteur.demarrer();
    assert!(attendre(|| b.moteur.etat().etat == Statut::Pret));
    let vieillir = || {
        let d = Depot(b.emp.moteur().join("yt-dlp"));
        d.ecrire(&Actif { verifie_le: Some("2026-10-02T00:00:00Z".into()), nightly_le: None, ..d.lire().unwrap() }).unwrap();
    };
    let repare = CORPS.replace("*/casse) echo", "*/jamais) echo");
    b.publier("stable", "2026.12.12", &repare);
    vieillir();
    assert!(b.simple("casse", "mp4").0.is_ok(), "réussi avec la version suivante");
    let e = b.moteur.etat();
    assert_eq!((e.etat, e.etape, e.versions.unwrap().ytdlp.as_str()), (Statut::Pret, None, "2026.12.12"));
    assert!(b.vus.lock().unwrap().iter().any(|e| e.etat == Statut::Pret && e.etape == Some(Etape::Telechargement)), "mise à jour montrée, moteur toujours prêt");
    // Rien de plus récent en stable : canal quotidien, une seule fois.
    b.publier("stable", "2026.12.12", CORPS);
    executable(&b.emp.moteur().join("yt-dlp/2026.12.12/yt-dlp_linux"), &script("2026.12.12", &b.chez_nous(CORPS)));
    b.publier("nightly", "2026.12.22.232701", CORPS);
    let avant = b.lu("appels").lines().count();
    let e = b.simple("casse", "mp4").0.unwrap_err();
    assert_eq!(e.code, "introuvable");
    assert_eq!(b.lu("appels").lines().count() - avant, 2, "un essai, une mise à jour, un nouvel essai : pas davantage");
    assert_eq!(b.moteur.etat().versions.unwrap().ytdlp, "2026.12.22.232701");
    let a = Depot(b.emp.moteur().join("yt-dlp")).lire().unwrap();
    assert_eq!(a.precedente.as_deref(), Some("2026.12.12"), "précédente gardée");
    // Encore un échec tout de suite : ni recherche ni nouvel essai.
    let n = b.github.requetes.lock().unwrap().len();
    assert!(b.simple("casse", "mp4").0.is_err());
    assert_eq!(b.github.requetes.lock().unwrap().len(), n);
    // L'antivirus retire la version active : la précédente prend le relais.
    fs::remove_file(b.emp.moteur().join("yt-dlp/2026.12.22.232701/yt-dlp_linux")).unwrap();
    assert!(b.simple("bon", "mp4").0.is_ok());
    assert_eq!(b.moteur.etat().versions.unwrap().ytdlp, "2026.12.12");
    b.moteur.arreter();
}

#[test]
fn disque_plein_et_dossier_bloque() {
    let b = Banc::nouveau("2026.12.12");
    b.moteur.demarrer();
    assert!(attendre(|| b.moteur.etat().etat == Statut::Pret));
    // Dossier de réception refusé d'emblée : yt-dlp n'est même pas lancé.
    let r = b.moteur.convertir(&Demande { id: "x", url: "https://exemple.org/bon", format: "mp4" }, &Pilote::default(), &|| Err(echec("dossier", "Windows bloque…")), &mut |_| {});
    assert!(r.unwrap_err().code == "dossier" && b.lu("appels").is_empty());
    // Moins de place que la vidéo n'en demande : arrêté avant la réception.
    let m = MoteurPc::nouveau(&b.emp, b.d.path().join("outils"), source(&b.github), Box::new(|_| Some(200 * 1024 * 1024 + 5000)), Box::new(|_| {}));
    let mut v = Vec::new();
    let medias = b.medias();
    let r = m.convertir(&Demande { id: "y", url: "https://exemple.org/lent", format: "mp4" }, &Pilote::default(), &|| Ok(Reception { dossier: medias.clone(), avis: None }), &mut |a| v.push(a));
    let e = r.unwrap_err();
    assert!(e.code == "espace" && e.message.starts_with("Il manque 3 Ko"), "{e:?}");
    assert!(!b.emp.travail().join("y").exists() && fs::read_dir(&medias).unwrap().count() == 0);
    b.moteur.arreter();
}

#[test]
fn github_lent_ou_coupe() {
    let b = Banc::nouveau("2026.12.12");
    b.github.route("/depot/2026.12.12-archive", Reponse::Coupee(vec![0; 10], 5000));
    b.moteur.demarrer();
    assert!(attendre(|| b.moteur.etat().etat == Statut::Erreur));
    assert!(b.moteur.etat().message.unwrap().contains("interrompue"));
    assert_eq!(fs::read_dir(b.emp.moteur().join("yt-dlp")).unwrap().count(), 0, "rien de partiel ne reste");
    b.moteur.arreter();
}
