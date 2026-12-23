//! Programmes lancés par le moteur (yt-dlp, FFmpeg, FFprobe, QuickJS) : arguments en tableau (jamais de shell), entrée
//! fermée, aucune fenêtre de console, priorité sous la normale (les programmes qu'ils lancent en héritent), sortie lue
//! ligne par ligne au fil de l'eau. Leurs fichiers temporaires vont dans leur dossier de travail : effacés avec lui.
//!
//! L'arrêt vise l'ARBRE entier, car yt-dlp lance lui-même FFmpeg et QuickJS : Job Object sous Windows (il se ferme avec
//! AETHRYON Desktop, même tué : rien ne survit), groupe de processus ailleurs (essais).

use std::ffi::OsString;
use std::io::{self, BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{sync_channel, RecvTimeoutError, SyncSender};
use std::time::{Duration, Instant, SystemTime};

/// Ligne plus longue : coupée en morceaux, que les analyses strictes ignorent.
const LIGNE_MAX: u64 = 256 * 1024;
/// Demande d'arrêt prise en compte au plus tard après ce délai.
const PAS: Duration = Duration::from_millis(100);

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Fin {
    /// Terminé de lui-même (code de sortie).
    Code(Option<i32>),
    /// Arrêté parce que `arret` l'a demandé.
    Arretee,
    /// Arrêté parce qu'il ne donnait plus signe de vie.
    Muette,
}

/// Lance `exe` dans `dossier` et le suit jusqu'au bout. `ligne(erreur, texte)` reçoit chaque ligne (vrai : sortie
/// d'erreur). `arret` est lu en continu. Un programme qui n'écrit plus rien, ni ligne ni fichier dans son dossier,
/// pendant `silence` est arrêté. Au retour, tout l'arbre est fini.
pub fn suivre(exe: &Path, args: &[OsString], dossier: &Path, silence: Duration, arret: &dyn Fn() -> bool, ligne: &mut dyn FnMut(bool, &str)) -> io::Result<Fin> {
    let mut c = Command::new(exe);
    c.envs(["TMPDIR", "TEMP", "TMP"].map(|v| (v, temporaire(dossier))));
    c.args(args).current_dir(dossier).env("YTDLP_NO_PLUGINS", "1").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    // Programme tout juste posé, encore tenu par un antivirus (ou, sous Linux, par un lancement voisin) : 2 s au plus.
    let tenu = |e: &io::Error| e.kind() == io::ErrorKind::ExecutableFileBusy || (cfg!(windows) && e.raw_os_error() == Some(32));
    let depart = Instant::now();
    let mut arbre = loop {
        match Arbre::lancer(&mut c) {
            Err(e) if tenu(&e) && depart.elapsed() < Duration::from_secs(2) => std::thread::sleep(PAS),
            r => break r?,
        }
    };
    let (tx, rx) = sync_channel(256);
    lire(arbre.enfant.stdout.take(), false, tx.clone());
    lire(arbre.enfant.stderr.take(), true, tx);
    let (mut signe, mut fichiers) = (Instant::now(), empreinte(dossier));
    let mut fini: Option<Instant> = None;
    let mut ferme = false;
    loop {
        if ferme {
            std::thread::sleep(Duration::from_millis(10));
        } else {
            match rx.recv_timeout(PAS) {
                Ok((erreur, l)) => {
                    signe = Instant::now();
                    ligne(erreur, &l);
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => ferme = true,
            }
        }
        if arret() {
            return Ok(Fin::Arretee);
        }
        if signe.elapsed() > silence {
            let e = empreinte(dossier);
            if e == fichiers {
                return Ok(Fin::Muette);
            }
            (signe, fichiers) = (Instant::now(), e);
        }
        if fini.is_none() && arbre.enfant.try_wait()?.is_some() {
            fini = Some(Instant::now());
        }
        // Fini, sorties lues jusqu'au bout. Un petit-enfant qui garde une sortie ouverte n'est pas attendu plus de 2 s.
        if fini.is_some_and(|t| ferme || t.elapsed() > Duration::from_secs(2)) {
            return Ok(Fin::Code(arbre.enfant.try_wait()?.and_then(|s| s.code())));
        }
    }
}

/// Le dossier, écrit pour QuickJS : il lit ses arguments dans la page de codes de Windows, où manquent bien des lettres, et
/// yt-dlp lui confie un script du dossier temporaire (« C:\Users\Иван » : introuvable, YouTube échouerait). Le nom court
/// (8.3) désigne le même dossier ; s'il n'existe pas sur ce disque, le chemin reste tel quel.
fn temporaire(dossier: &Path) -> PathBuf {
    #[cfg(windows)]
    if !dossier.to_string_lossy().is_ascii() {
        use std::os::windows::ffi::{OsStrExt, OsStringExt};
        let a: Vec<u16> = dossier.as_os_str().encode_wide().chain(Some(0)).collect();
        let mut b = [0u16; 1024];
        // SAFETY : chaîne UTF-16 terminée par zéro ; l'appel écrit au plus la longueur donnée.
        let n = unsafe { windows_sys::Win32::Storage::FileSystem::GetShortPathNameW(a.as_ptr(), b.as_mut_ptr(), b.len() as u32) } as usize;
        if (1..b.len()).contains(&n) {
            return OsString::from_wide(&b[..n]).into();
        }
    }
    dossier.into()
}

/// Taille et date des fichiers du dossier : elle change tant que le programme travaille (fusion, conversion). Relues
/// fichier par fichier : sous Windows, la liste du dossier retarde sur un fichier encore ouvert.
fn empreinte(dossier: &Path) -> Vec<(OsString, u64, Option<SystemTime>)> {
    let l = std::fs::read_dir(dossier).into_iter().flatten().flatten();
    let mut v: Vec<_> = l.filter_map(|e| std::fs::metadata(e.path()).ok().map(|m| (e.file_name(), m.len(), m.modified().ok()))).collect();
    v.sort();
    v
}

/// Commande courte : code, sortie standard et sortie d'erreur ; arrêtée au bout de `delai`.
pub fn sortie(exe: &Path, args: &[OsString], dossier: &Path, delai: Duration, arret: &dyn Fn() -> bool) -> io::Result<(Fin, String, String)> {
    let debut = Instant::now();
    let (mut so, mut se) = (String::new(), String::new());
    let fin = suivre(exe, args, dossier, delai, &|| arret() || debut.elapsed() > delai, &mut |erreur, l| {
        let s = if erreur { &mut se } else { &mut so };
        if s.len() < 1024 * 1024 {
            s.push_str(l);
            s.push('\n');
        }
    })?;
    Ok((fin, so, se))
}

fn lire(flux: Option<impl Read + Send + 'static>, erreur: bool, tx: SyncSender<(bool, String)>) {
    let Some(flux) = flux else { return };
    std::thread::spawn(move || {
        let mut r = BufReader::new(flux);
        let mut v = Vec::new();
        loop {
            v.clear();
            if !matches!(r.by_ref().take(LIGNE_MAX).read_until(b'\n', &mut v), Ok(n) if n > 0) {
                return;
            }
            let l = String::from_utf8_lossy(&v);
            let l = l.trim_end_matches(['\r', '\n']);
            if !l.is_empty() && tx.send((erreur, l.to_string())).is_err() {
                return;
            }
        }
    });
}

/// Un programme et tout ce qu'il a lancé : retiré, l'arbre entier s'arrête.
struct Arbre {
    enfant: Child,
    #[cfg(windows)]
    travail: Option<fenetres::Travail>,
}

impl Arbre {
    #[cfg(windows)]
    fn lancer(c: &mut Command) -> io::Result<Arbre> {
        use std::os::windows::process::CommandExt;
        use windows_sys::Win32::System::Threading::{BELOW_NORMAL_PRIORITY_CLASS, CREATE_NO_WINDOW};
        let enfant = c.creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS).spawn()?;
        // Aussitôt après le lancement : le programme charge encore ses DLL, il n'a lancé personne.
        let travail = fenetres::Travail::pour(&enfant);
        Ok(Arbre { enfant, travail })
    }

    #[cfg(unix)]
    fn lancer(c: &mut Command) -> io::Result<Arbre> {
        use std::os::unix::process::CommandExt;
        let enfant = c.process_group(0).spawn()?;
        // SAFETY : simple appel système sur le groupe qui vient d'être créé.
        unsafe { libc::setpriority(libc::PRIO_PGRP, enfant.id(), 10) };
        Ok(Arbre { enfant })
    }

    #[cfg(windows)]
    fn tuer(&mut self) {
        match &self.travail {
            Some(t) => t.tuer(),
            None => _ = self.enfant.kill(),
        }
    }

    #[cfg(unix)]
    fn tuer(&mut self) {
        // SAFETY : simple appel système ; le groupe porte le numéro du programme lancé.
        unsafe { libc::killpg(self.enfant.id() as libc::pid_t, libc::SIGKILL) };
    }
}

impl Drop for Arbre {
    fn drop(&mut self) {
        self.tuer();
        let _ = self.enfant.wait();
    }
}

#[cfg(windows)]
mod fenetres {
    use std::os::windows::io::AsRawHandle;
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectBasicAccountingInformation, JobObjectExtendedLimitInformation, QueryInformationJobObject, SetInformationJobObject, TerminateJobObject,
        JOBOBJECT_BASIC_ACCOUNTING_INFORMATION, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    /// Job Object qui contient le programme et ses descendants, et les arrête tous quand il se ferme.
    pub struct Travail(HANDLE);

    // SAFETY : une poignée de Job Object s'emploie depuis n'importe quel fil.
    unsafe impl Send for Travail {}

    impl Travail {
        pub fn pour(enfant: &std::process::Child) -> Option<Travail> {
            // SAFETY : poignées valides pendant l'appel ; la structure est entièrement remplie (zéros, puis le drapeau).
            unsafe {
                let h = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if h.is_null() {
                    return None;
                }
                let t = Travail(h);
                let mut limites: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                limites.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                let taille = std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32;
                let pose = SetInformationJobObject(h, JobObjectExtendedLimitInformation, (&raw const limites).cast(), taille) != 0;
                (pose && AssignProcessToJobObject(h, enfant.as_raw_handle()) != 0).then_some(t)
            }
        }

        /// Arrête tout et attend la fin réelle : un programme qui s'arrête tient encore ses fichiers ouverts.
        pub fn tuer(&self) {
            // SAFETY : poignée valide jusqu'à Drop.
            unsafe { TerminateJobObject(self.0, 1) };
            let t = Instant::now();
            while self.vivants() > 0 && t.elapsed() < Duration::from_secs(5) {
                std::thread::sleep(Duration::from_millis(10));
            }
        }

        fn vivants(&self) -> u32 {
            // SAFETY : la structure est remplie de zéros, puis par l'appel, qui en connaît la taille.
            unsafe {
                let mut i: JOBOBJECT_BASIC_ACCOUNTING_INFORMATION = std::mem::zeroed();
                let taille = std::mem::size_of::<JOBOBJECT_BASIC_ACCOUNTING_INFORMATION>() as u32;
                QueryInformationJobObject(self.0, JobObjectBasicAccountingInformation, (&raw mut i).cast(), taille, std::ptr::null_mut());
                i.ActiveProcesses
            }
        }
    }

    impl Drop for Travail {
        fn drop(&mut self) {
            // SAFETY : fermée une seule fois.
            unsafe { CloseHandle(self.0) };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};

    /// Le programme d'essai lui-même, limité à l'essai `nom` : un enfant réel, le même sous Linux et sous Windows.
    fn role(nom: &str) -> Vec<OsString> {
        ["--exact", &format!("moteur::processus::tests::{nom}"), "--ignored", "--nocapture"].map(OsString::from).to_vec()
    }

    #[test]
    #[ignore = "rôle : programme lancé par les autres essais"]
    fn role_bavard() {
        println!("première ligne é");
        eprintln!("ERROR: souci");
        println!("{}", "x".repeat(300_000));
        println!("fin");
        std::process::exit(3);
    }

    #[test]
    #[ignore = "rôle : écrit sans fin dans son dossier"]
    fn role_petit_enfant() {
        for i in 0..600 {
            std::fs::write("compteur", i.to_string()).unwrap();
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    #[test]
    #[ignore = "rôle : lance un petit-enfant, puis attend"]
    fn role_pere() {
        let mut e = Command::new(std::env::current_exe().unwrap()).args(role("role_petit_enfant")).spawn().unwrap();
        println!("lancé");
        e.wait().unwrap();
    }

    #[test]
    #[ignore = "rôle : n'écrit plus rien"]
    fn role_muet() {
        println!("lancé");
        std::thread::sleep(Duration::from_secs(30));
    }

    #[test]
    fn lignes_code_et_ligne_trop_longue() {
        let d = tempfile::tempdir().unwrap();
        let mut vues = Vec::new();
        let f = suivre(&std::env::current_exe().unwrap(), &role("role_bavard"), d.path(), Duration::from_secs(60), &|| false, &mut |e, l| vues.push((e, l.to_string()))).unwrap();
        assert_eq!(f, Fin::Code(Some(3)));
        assert!(vues.contains(&(false, "première ligne é".into())) && vues.contains(&(true, "ERROR: souci".into())), "{vues:?}");
        let x: Vec<usize> = vues.iter().filter(|(_, l)| l.starts_with("xx")).map(|(_, l)| l.len()).collect();
        assert_eq!((x.len(), x.iter().sum::<usize>()), (2, 300_000), "ligne coupée, rien de perdu");
        assert!(vues.iter().any(|(_, l)| l == "fin"));
        assert!(suivre(&d.path().join("absent"), &[], d.path(), PAS, &|| false, &mut |_, _| {}).is_err());
    }

    #[test]
    #[cfg(unix)]
    fn temporaires_dans_le_dossier_de_travail() {
        let d = tempfile::tempdir().unwrap();
        let args = ["-c", "echo \"$TMPDIR|$TEMP|$TMP|$PWD\""].map(OsString::from);
        let (_, so, _) = sortie(Path::new("/bin/sh"), &args, d.path(), Duration::from_secs(10), &|| false).unwrap();
        assert_eq!(so.trim(), [d.path().to_str().unwrap(); 4].join("|"));
    }

    #[test]
    #[cfg(unix)]
    fn programme_encore_tenu_par_un_autre() {
        use std::os::unix::fs::OpenOptionsExt;
        let d = tempfile::tempdir().unwrap();
        let exe = d.path().join("outil");
        std::fs::copy("/bin/true", &exe).unwrap();
        let tenu = std::fs::OpenOptions::new().append(true).mode(0o755).open(&exe).unwrap();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(400));
            drop(tenu);
        });
        assert_eq!(suivre(&exe, &[], d.path(), Duration::from_secs(10), &|| false, &mut |_, _| {}).unwrap(), Fin::Code(Some(0)));
    }

    /// L'arrêt atteint le petit-enfant (yt-dlp → FFmpeg) : plus rien n'écrit dans le dossier de travail.
    #[test]
    fn arret_de_l_arbre_entier() {
        let d = tempfile::tempdir().unwrap();
        let compteur = d.path().join("compteur");
        let stop = AtomicBool::new(false);
        let t = Instant::now();
        let f = suivre(&std::env::current_exe().unwrap(), &role("role_pere"), d.path(), Duration::from_secs(60), &|| {
            if compteur.exists() && t.elapsed() > Duration::from_millis(300) {
                stop.store(true, Ordering::SeqCst);
            }
            stop.load(Ordering::SeqCst)
        }, &mut |_, _| {})
        .unwrap();
        assert_eq!(f, Fin::Arretee);
        assert!(t.elapsed() < Duration::from_secs(25), "arrêté bien avant la fin du petit-enfant");
        std::thread::sleep(Duration::from_millis(200));
        let avant = std::fs::read(&compteur).unwrap();
        std::thread::sleep(Duration::from_millis(400));
        assert_eq!(std::fs::read(&compteur).unwrap(), avant, "le petit-enfant est mort aussi");
    }

    #[test]
    fn programme_muet_arrete() {
        let d = tempfile::tempdir().unwrap();
        let exe = std::env::current_exe().unwrap();
        let court = Duration::from_millis(1500);
        let t = Instant::now();
        assert_eq!(suivre(&exe, &role("role_muet"), d.path(), court, &|| false, &mut |_, _| {}).unwrap(), Fin::Muette);
        assert!(t.elapsed() < Duration::from_secs(25));
        // Muet lui aussi, mais ses fichiers changent : il travaille, seul `arret` l'arrête.
        let t = Instant::now();
        assert_eq!(suivre(&exe, &role("role_petit_enfant"), d.path(), court, &|| t.elapsed() > 3 * court, &mut |_, _| {}).unwrap(), Fin::Arretee);
        let (f, so, _) = sortie(&exe, &role("role_muet"), d.path(), court, &|| false).unwrap();
        assert!(matches!(f, Fin::Arretee | Fin::Muette) && so.contains("lancé"), "{f:?} {so}");
    }
}
