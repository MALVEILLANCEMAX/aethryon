// AETHRYON-Setup.exe : UN seul fichier à télécharger. Il embarque la charge (charge.zip : interface du setup,
// AETHRYON Desktop, extension CEP signée) et :
//  1. si on le lance depuis le dossier d'installation (copie de maintenance : « Modifier », « Désinstaller »), il se
//     recopie dans %TEMP% et se relance depuis cette copie, pour que la désinstallation puisse tout retirer ;
//  2. refuse une seconde instance (mutex) et ramène la fenêtre déjà ouverte ;
//  3. vérifie la présence de WebView2 (sauf en mode silencieux, et pour `--mettre-a-jour`, qui s'en passe) ;
//  4. extrait l'interface (vérifiée par SHA-256 contre charge.json) dans %TEMP%\AETHRYON-Setup-<pid>, la lance avec
//     la charge et attend sa fin, puis nettoie (une copie relancée s'efface après sa sortie).
// AETHRYON Desktop, ouvert au lancement, est repéré ici : une mise à jour attend sa fermeture (`--attendre`), et il est
// rouvert quoi qu'il arrive, même si l'interface ne démarre pas (`--relancer`).
// NON TESTÉ SOUS WINDOWS : essayé sous Wine (modes silencieux, mise à jour sans fenêtre).
#![cfg_attr(windows, windows_subsystem = "windows")]

static CHARGE: &[u8] = include_bytes!(env!("AETHRYON_CHARGE"));

#[cfg(not(windows))]
fn main() {
    eprintln!("AETHRYON Setup ne fonctionne que sous Windows ({} octets de charge embarqués).", CHARGE.len());
    std::process::exit(2);
}

#[cfg(windows)]
fn main() {
    std::process::exit(windows_amorce::principal());
}

#[cfg(windows)]
mod windows_amorce {
    use super::CHARGE;
    use aethryon_setup_moteur::automatique::ouvrir_desktop;
    use aethryon_setup_moteur::charge::Charge;
    use aethryon_setup_moteur::detection::DESKTOP_EXE;
    use aethryon_setup_moteur::installation_existante;
    use aethryon_setup_moteur::journal::Journal;
    use aethryon_setup_moteur::plateforme::Environnement;
    use std::os::windows::process::CommandExt;
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::time::Duration;
    use windows::core::HSTRING;
    use windows::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS};
    use windows::Win32::System::Threading::{CreateMutexW, WaitForSingleObject, INFINITE};
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, MessageBoxW, SetForegroundWindow, ShowWindow, MB_ICONERROR, MB_OK, SW_RESTORE};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const TITRE: &str = "AETHRYON Setup";
    /// Titre de la fenêtre de l'interface (fixé par tauri.conf.json).
    const FENETRE: &str = "Installation d'AETHRYON";
    const WEBVIEW2: &str = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

    fn message(texte: &str) {
        // SAFETY : chaînes HSTRING valides pendant l'appel.
        unsafe {
            MessageBoxW(None, &HSTRING::from(texte), &HSTRING::from(TITRE), MB_OK | MB_ICONERROR);
        }
    }

    fn webview2_present() -> bool {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY};
        use winreg::RegKey;
        let cle = format!("SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{WEBVIEW2}");
        let lire = |k: Result<RegKey, std::io::Error>| k.ok().and_then(|k| k.get_value::<String, _>("pv").ok()).filter(|v| !v.is_empty() && v != "0.0.0.0");
        lire(RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey_with_flags(&cle, KEY_READ | KEY_WOW64_32KEY)).is_some()
            || lire(RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(&cle, KEY_READ)).is_some()
    }

    fn dans_dossier_installation(exe: &Path) -> bool {
        let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_default();
        let dossier = local.join("Programs").join("AETHRYON").to_string_lossy().to_lowercase();
        exe.parent().map(|p| p.to_string_lossy().to_lowercase() == dossier).unwrap_or(false)
    }

    /// Une copie relancée depuis %TEMP% s'efface une fois sortie (cmd attend quelques secondes, puis retire le dossier).
    fn effacement_differe(dossier: &Path) {
        let _ = Command::new("cmd.exe")
            .args(["/d", "/c", &format!("ping 127.0.0.1 -n 4 >nul & rmdir /s /q \"{}\"", dossier.display())])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    }

    struct Lancement {
        args: Vec<String>,
        env: Environnement,
        /// Processus d'AETHRYON Desktop, ouvert au lancement du setup (`--attendre`, ou repéré ici).
        desktop: Option<u32>,
    }

    /// L'interface n'a pas fait son travail : code de sortie, et message à montrer (vide : aucun).
    type Echec = (i32, String);

    impl Lancement {
        fn a(&self, n: &str) -> bool {
            self.args.iter().any(|x| x == n)
        }
        fn valeur(&self, n: &str) -> Option<&String> {
            self.args.iter().position(|x| x == n).and_then(|i| self.args.get(i + 1))
        }
        fn silencieux(&self) -> bool {
            self.a("--silencieux") || self.a("--etat")
        }
        fn mise_a_jour(&self) -> bool {
            self.a("--mettre-a-jour") && !self.silencieux()
        }
        fn rouvrir_a_la_fin(&self) -> bool {
            (self.mise_a_jour() || self.a("--relancer")) && !self.a("--desinstaller")
        }

        /// AETHRYON Desktop, qui s'est fermé pour le setup, est rouvert.
        fn rouvrir(&self) {
            if let Some(pid) = self.desktop {
                self.env.systeme.attendre_fin(DESKTOP_EXE, pid, Duration::from_secs(10));
            }
            if self.env.systeme.desktop_ouvert().is_none() {
                let _ = ouvrir_desktop(&self.env, None, &Journal::fichier(self.env.fs.clone(), self.env.emplacements.journaux()));
            }
        }

        fn mener(&mut self, exe: &Path) -> Result<i32, Echec> {
            // Repéré dès le départ : l'extraction prend un instant, et il se ferme pendant ce temps.
            self.desktop = self.valeur("--attendre").and_then(|v| v.parse().ok()).or_else(|| self.env.systeme.desktop_ouvert());
            if let (Some(pid), false) = (self.desktop, self.silencieux()) {
                if !self.mise_a_jour() && !self.a("--relancer") {
                    self.args.push("--relancer".into());
                } else if self.mise_a_jour() && !self.a("--attendre") {
                    self.args.extend(["--attendre".into(), pid.to_string()]);
                }
            }

            // 2. Instance unique.
            // SAFETY : mutex nommé de session ; la poignée vit jusqu'à la fin du processus.
            let mutex = unsafe { CreateMutexW(None, true, &HSTRING::from("Local\\AETHRYON-Setup")) };
            if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
                // SAFETY : recherche d'une fenêtre par son titre, puis premier plan ; attente de la fin de l'autre setup.
                unsafe {
                    if let (false, Ok(h)) = (self.silencieux(), FindWindowW(None, &HSTRING::from(FENETRE))) {
                        let _ = ShowWindow(h, SW_RESTORE);
                        let _ = SetForegroundWindow(h);
                    }
                    if let (true, Ok(m)) = (self.rouvrir_a_la_fin(), mutex) {
                        WaitForSingleObject(m, INFINITE); // Il ne sait pas qu'AETHRYON Desktop était ouvert.
                    }
                }
                return Err((7, String::new()));
            }

            // 3. Charge et WebView2.
            let altere = |e: String| (3, format!("Ce fichier AETHRYON Setup est incomplet ou altéré : {e}\n\nTélécharge-le de nouveau."));
            let charge = Charge::ouvrir(CHARGE.to_vec()).map_err(altere)?;
            if !self.silencieux() && !self.mise_a_jour() && !webview2_present() {
                return Err((
                    5,
                    "AETHRYON a besoin de Microsoft Edge WebView2, présent d'origine sur Windows 11.\n\nIl semble absent de ce PC : installe « Microsoft Edge WebView2 Runtime » depuis le site de Microsoft, puis relance AETHRYON Setup.\n\nRien n'a été installé ni modifié.".into(),
                ));
            }

            // 4. Extraction de l'interface, vérifiée.
            let travail = std::env::temp_dir().join(format!("AETHRYON-Setup-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&travail);
            let r = self.interface(&charge, &travail, exe);
            // Nettoyage : l'interface est fermée, ses fichiers sont libres.
            for _ in 0..10 {
                if std::fs::remove_dir_all(&travail).is_ok() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(300));
            }
            r
        }

        fn interface(&self, charge: &Charge, travail: &Path, exe: &Path) -> Result<i32, Echec> {
            let temporaire = |e: std::io::Error| (6, format!("Le dossier temporaire de Windows est inaccessible ({e}). Libère de l'espace, puis réessaie."));
            std::fs::create_dir_all(travail).map_err(temporaire)?;
            let mut ui = None;
            for f in &charge.manifeste.interface {
                let d = charge.lire_verifie(f).map_err(|e| (3, format!("Ce fichier AETHRYON Setup est altéré : {e}\n\nTélécharge-le de nouveau.")))?;
                let cible = travail.join(&f.nom);
                std::fs::write(&cible, &d).map_err(temporaire)?;
                if f.nom.ends_with(".exe") {
                    ui = Some(cible);
                }
            }
            let charge_zip = travail.join("charge.zip");
            std::fs::write(&charge_zip, CHARGE).map_err(temporaire)?;
            let ui = ui.ok_or((3, "Interface absente de la charge. Télécharge de nouveau AETHRYON Setup.".to_string()))?;

            let origine = self.valeur("--amorce-origine").cloned().unwrap_or_else(|| exe.display().to_string());
            let mut a: Vec<String> = Vec::new();
            let mut i = 0;
            while i < self.args.len() {
                match self.args[i].as_str() {
                    "--relance" => {}
                    "--amorce-origine" => i += 1,
                    x => a.push(x.to_string()),
                }
                i += 1;
            }
            a.extend(["--charge".into(), charge_zip.display().to_string(), "--amorce".into(), origine]);
            let lancer = |a: &[String]| Command::new(&ui).args(a).current_dir(travail).status().map(|s| s.code().unwrap_or(1));
            let mut r = lancer(&a);
            // 0 : fini ou fermé. 1 : échec, version d'avant remise. Dans les deux cas, l'interface a rouvert AETHRYON
            // Desktop : s'il n'est pas là, elle a été arrêtée en route (plantage, antivirus), et la même mise à jour
            // est menée sans elle.
            let mene = matches!(r, Ok(0 | 1)) && self.env.systeme.desktop_ouvert().is_some();
            if self.mise_a_jour() && !mene && installation_existante(&self.env).is_some() {
                a.extend(["--silencieux".into(), "--relancer".into()]);
                r = lancer(&a);
            }
            match r {
                Ok(code @ 0..=3) => Ok(code),
                Ok(code) => Err((code, format!("L'interface d'AETHRYON Setup s'est arrêtée (code {code}). Relance le setup ; si cela recommence, télécharge-le de nouveau."))),
                Err(e) => Err((4, format!("L'interface d'AETHRYON Setup ne démarre pas ({e}). Un antivirus l'a peut-être bloquée."))),
            }
        }
    }

    pub fn principal() -> i32 {
        let mut l = Lancement { args: std::env::args().skip(1).collect(), env: aethryon_setup_moteur::windows::environnement(), desktop: None };
        let exe = std::env::current_exe().unwrap_or_default();

        // 1. Copie de maintenance : se relancer depuis %TEMP%.
        if !l.a("--relance") && dans_dossier_installation(&exe) {
            let dossier = std::env::temp_dir().join(format!("AETHRYON-Setup-relance-{}", std::process::id()));
            let copie = dossier.join("AETHRYON-Setup.exe");
            if std::fs::create_dir_all(&dossier).is_ok() && std::fs::copy(&exe, &copie).is_ok() {
                let mut a = l.args.clone();
                a.push("--relance".into());
                a.push("--amorce-origine".into());
                a.push(exe.display().to_string());
                if Command::new(&copie).args(&a).spawn().is_ok() {
                    return 0;
                }
            }
            if !l.silencieux() {
                message("AETHRYON Setup n'a pas pu se préparer dans le dossier temporaire de Windows.");
            }
            return 6;
        }

        let code = l.mener(&exe).unwrap_or_else(|(code, texte)| {
            if !l.silencieux() && !texte.is_empty() {
                message(&texte);
            }
            if l.rouvrir_a_la_fin() {
                l.rouvrir();
            }
            code
        });
        if let (true, Some(d)) = (l.a("--relance"), exe.parent()) {
            effacement_differe(d);
        }
        code
    }
}
