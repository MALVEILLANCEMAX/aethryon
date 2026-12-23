//! Emplacements du contrat §1. Sous Windows : configuration dans `%APPDATA%\AETHRYON`, racine des échanges `R` dans
//! `%LOCALAPPDATA%\AETHRYON`. Ailleurs (essais Linux) : `~/.config/aethryon` et `~/.local/share/aethryon`.

use std::io;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug)]
pub struct Emplacements {
    /// `%APPDATA%\AETHRYON` : `config.json` (contrat) et `desktop.json` (réglages propres au Desktop).
    pub config: PathBuf,
    /// `%LOCALAPPDATA%\AETHRYON`, appelée `R` dans le contrat.
    pub racine: PathBuf,
}

impl Emplacements {
    pub fn depuis_environnement() -> Option<Self> {
        #[cfg(windows)]
        {
            let appdata = std::env::var_os("APPDATA")?;
            let local = std::env::var_os("LOCALAPPDATA")?;
            Some(Self { config: PathBuf::from(appdata).join("AETHRYON"), racine: PathBuf::from(local).join("AETHRYON") })
        }
        #[cfg(not(windows))]
        {
            if let Some(base) = std::env::var_os("AETHRYON_BASE") {
                return Some(Self::sous(Path::new(&base)));
            }
            let home = PathBuf::from(std::env::var_os("HOME")?);
            Some(Self { config: home.join(".config/aethryon"), racine: home.join(".local/share/aethryon") })
        }
    }

    /// Arborescence complète sous un dossier donné (essais).
    pub fn sous(base: &Path) -> Self {
        Self { config: base.join("Roaming").join("AETHRYON"), racine: base.join("Local").join("AETHRYON") }
    }

    pub fn config_json(&self) -> PathBuf {
        self.config.join("config.json")
    }
    /// Réglages propres au Desktop (assistant terminé, chemin manuel de Premiere) : hors contrat, jamais lu par le panneau.
    pub fn prive_json(&self) -> PathBuf {
        self.config.join("desktop.json")
    }
    pub fn bibliotheque(&self) -> PathBuf {
        self.racine.join("bibliotheque")
    }
    pub fn index_json(&self) -> PathBuf {
        self.bibliotheque().join("index.json")
    }
    /// Suivi interne du Desktop (stabilité des tailles, date de disparition) : garde `index.json` conforme au contrat.
    pub fn suivi_json(&self) -> PathBuf {
        self.bibliotheque().join("suivi-desktop.json")
    }
    pub fn miniatures(&self) -> PathBuf {
        self.bibliotheque().join("miniatures")
    }
    pub fn miniature(&self, id: &str) -> PathBuf {
        self.miniatures().join(format!("{id}.jpg"))
    }
    pub fn etat(&self) -> PathBuf {
        self.racine.join("etat")
    }
    pub fn battement_desktop(&self) -> PathBuf {
        self.etat().join("desktop.json")
    }
    pub fn battement_panneau(&self) -> PathBuf {
        self.etat().join("panneau.json")
    }
    pub fn imports_json(&self) -> PathBuf {
        self.etat().join("imports.json")
    }
    /// Taille et position de la fenêtre principale (fenetre.rs).
    pub fn fenetre_json(&self) -> PathBuf {
        self.etat().join("fenetre.json")
    }
    /// Garde-fou des mises à jour (maj_desktop.rs) : version dont l'installation a été lancée.
    pub fn mise_a_jour_json(&self) -> PathBuf {
        self.etat().join("mise-a-jour.json")
    }
    pub fn a_traiter(&self) -> PathBuf {
        self.racine.join("commandes").join("a-traiter")
    }
    pub fn traitees(&self) -> PathBuf {
        self.racine.join("commandes").join("traitees")
    }
    pub fn transferts(&self) -> PathBuf {
        self.racine.join("transferts")
    }
    /// 3.0 : profil local (`profil/`) : nom et photo, jamais envoyés.
    pub fn profil(&self) -> PathBuf {
        self.racine.join("profil")
    }
    /// 3.0 : miniature d'une conversion, à côté de son transfert (effacée avec lui).
    pub fn miniature_transfert(&self, id: &str) -> PathBuf {
        self.transferts().join(format!("{id}.jpg"))
    }
    /// 3.0 : moteur de conversion du PC (`moteur/`) : versions d'yt-dlp et son cache. FFmpeg et QuickJS sont livrés avec
    /// l'application, dans `outils\` à côté d'aethryon-desktop.exe.
    pub fn moteur(&self) -> PathBuf {
        self.racine.join("moteur")
    }
    /// 3.0 : fichiers en cours de conversion, un dossier par transfert, effacé à la fin (et au démarrage suivant).
    pub fn travail(&self) -> PathBuf {
        self.racine.join("travail")
    }
    pub fn journaux(&self) -> PathBuf {
        self.racine.join("journaux")
    }
    /// Panneau AETHRYON v2 (extension CEP) tel qu'AETHRYON Setup l'installe :
    /// `%APPDATA%\Adobe\CEP\extensions\fr.aethryon.premiere` (dossier par utilisateur du Cookbook CEP, voisin de
    /// `config` sous `%APPDATA%`). Lu seulement : le Desktop ne l'écrit jamais.
    pub fn extension_cep(&self) -> PathBuf {
        self.cep().join("extensions").join(crate::ID_PANNEAU)
    }
    /// Dossier CEP de l'utilisateur, `%APPDATA%\Adobe\CEP` : ses `extensions\` (lus par Premiere Pro) et, à côté, les
    /// dossiers de préparation d'AETHRYON SmartCut (même volume que le panneau : la bascule est un renommage).
    pub fn cep(&self) -> PathBuf {
        self.config.parent().unwrap_or(&self.config).join("Adobe").join("CEP")
    }
    /// AETHRYON SmartCut (1.5.0) : dossier de travail `R\SmartCut` (`%LOCALAPPDATA%\AETHRYON\SmartCut`), celui de
    /// `installer.ps1` et du panneau : moteur, cache, exports, rapports, journaux, et le relevé d'AETHRYON Desktop.
    pub fn smartcut(&self) -> PathBuf {
        self.racine.join("SmartCut")
    }
    /// Moteur de SmartCut (Python embarqué, FFmpeg, modèles) : `R\SmartCut\moteur`.
    pub fn smartcut_moteur(&self) -> PathBuf {
        self.smartcut().join("moteur")
    }
    /// Panneau de SmartCut : `%APPDATA%\Adobe\CEP\extensions\fr.aethryon.smartcut`.
    pub fn smartcut_panneau(&self) -> PathBuf {
        self.cep().join("extensions").join(crate::smartcut::ID_PANNEAU)
    }
    /// Réglages du panneau SmartCut (`reglages.json`) : `%APPDATA%\AETHRYON\SmartCut`.
    pub fn smartcut_reglages(&self) -> PathBuf {
        self.config.join("SmartCut")
    }
    /// Manifeste Native Messaging (`fr.aethryon.desktop.json`).
    pub fn nm(&self) -> PathBuf {
        self.racine.join("nm")
    }
    pub fn manifeste_nm(&self) -> PathBuf {
        self.nm().join(format!("{}.json", crate::NOM_HOTE_NM))
    }
    /// DOSSIER GÉRÉ de l'extension navigateur (`R\extension`) : chargé une seule fois dans Chrome (« Charger
    /// l'extension non empaquetée »), puis remplacé d'un bloc à chaque mise à jour (maj_extension).
    pub fn extension_geree(&self) -> PathBuf {
        self.racine.join("extension")
    }
    /// Version précédente, gardée pour le retour arrière (`R\extension-precedente`).
    pub fn extension_precedente(&self) -> PathBuf {
        self.racine.join("extension-precedente")
    }
    /// Dossier frère où la nouvelle version est préparée avant la bascule (`R\extension-preparation-<pid>`).
    pub fn extension_preparation(&self, pid: u32) -> PathBuf {
        self.racine.join(format!("extension-preparation-{pid}"))
    }

    pub fn creer_arborescence(&self) -> io::Result<()> {
        for d in [
            self.config.clone(),
            self.miniatures(),
            self.etat(),
            self.a_traiter(),
            self.traitees(),
            self.transferts(),
            self.journaux(),
        ] {
            std::fs::create_dir_all(d)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arborescence_du_contrat() {
        let d = tempfile::tempdir().unwrap();
        let e = Emplacements::sous(d.path());
        e.creer_arborescence().unwrap();
        let r = &e.racine;
        assert!(r.ends_with("AETHRYON"));
        assert_eq!(e.index_json(), r.join("bibliotheque").join("index.json"));
        assert_eq!(e.miniature("abc"), r.join("bibliotheque").join("miniatures").join("abc.jpg"));
        assert_eq!(e.battement_desktop(), r.join("etat").join("desktop.json"));
        assert_eq!(e.battement_panneau(), r.join("etat").join("panneau.json"));
        assert_eq!(e.imports_json(), r.join("etat").join("imports.json"));
        assert!(e.a_traiter().ends_with("commandes/a-traiter") || e.a_traiter().ends_with("commandes\\a-traiter"));
        assert!(e.traitees().is_dir() && e.transferts().is_dir() && e.journaux().is_dir());
        assert_eq!(e.miniature_transfert("desk-1"), r.join("transferts").join("desk-1.jpg"));
        assert_eq!((e.moteur(), e.travail()), (r.join("moteur"), r.join("travail")));
        assert!(e.config_json().ends_with("config.json"));
        assert!(e.manifeste_nm().ends_with("fr.aethryon.desktop.json"));
        assert_eq!(e.extension_geree(), r.join("extension"));
        assert_eq!(e.extension_precedente(), r.join("extension-precedente"));
        assert_eq!(e.extension_preparation(7), r.join("extension-preparation-7"));
        // AETHRYON SmartCut : mêmes dossiers qu'installer.ps1 (panneau sous %APPDATA%, moteur sous %LOCALAPPDATA%).
        let cep = d.path().join("Roaming").join("Adobe").join("CEP");
        assert_eq!(e.cep(), cep);
        assert_eq!(e.extension_cep(), cep.join("extensions").join("fr.aethryon.premiere"));
        assert_eq!(e.smartcut_panneau(), cep.join("extensions").join("fr.aethryon.smartcut"));
        assert_eq!(e.smartcut_moteur(), r.join("SmartCut").join("moteur"));
        assert_eq!(e.smartcut_reglages(), e.config.join("SmartCut"));
    }
}
