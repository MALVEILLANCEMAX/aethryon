//! Transferts (`R\transferts\<id>.json`, contrat §6). Écrits par l'hôte Native Messaging (lancé par le navigateur)
//! et par le Desktop, qui relie un transfert à l'entrée de l'index quand le fichier attendu arrive (`pret`).
//! 3.8.1 (contrat §12, proposé) : le Desktop écrit aussi les transferts de SES conversions (« Coller un lien »,
//! « Envoyer vers › Premiere Pro » relayé par l'extension), avec trois champs facultatifs : `origine`, `premiere`
//! (import demandé au panneau) et `code` (code stable d'une erreur).
//! 3.0 : les transferts sont l'HISTORIQUE des conversions ([`HISTORIQUE_MAX`] au plus, supprimées par l'utilisateur), avec
//! le moteur employé, la page d'une conversion lancée dans le Desktop (« Réessayer »), sa durée, sa taille et sa
//! miniature (`R\transferts\<id>.jpg`).
//! Validation stricte de ce qui vient du navigateur : identifiant court, nom de fichier sans chemin, états et formats en
//! liste fermée, aucun jeton ni adresse (les champs réservés au Desktop sont vidés).

use crate::atomique;
use crate::bibliotheque::{EtatMedia, Index};
use crate::horloge::{self, Instant};
use crate::noms;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::time::SystemTime;

pub const ETATS: [&str; 5] = ["attente", "telechargement", "conversion", "pret", "erreur"];
pub const FORMATS: [&str; 2] = ["mp4", "mp3"];
pub const TITRE_MAX: usize = 300;
/// 3.8.1 : qui a demandé la conversion.
pub const ORIGINES: [&str; 2] = ["desktop", "extension"];
/// 3.8.1 : import dans Premiere Pro demandé par le Desktop, puis son résultat RÉEL (commande `importer`, §5).
pub const ETATS_PREMIERE: [&str; 5] = ["demande", "importe", "non-connecte", "sans-projet", "echec"];
/// 3.0 : conversions gardées dans l'historique.
pub const HISTORIQUE_MAX: usize = 200;

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Transfert {
    pub schema: u32,
    pub id: String,
    #[serde(default)]
    pub titre: Option<String>,
    #[serde(default)]
    pub plateforme: Option<String>,
    #[serde(default)]
    pub format: Option<String>,
    pub etat: String,
    #[serde(default)]
    pub progression: Option<f64>,
    #[serde(default)]
    pub fichier_attendu: Option<String>,
    #[serde(default)]
    pub chemin: Option<String>,
    #[serde(default)]
    pub erreur: Option<String>,
    pub maj_le: String,
    /// 3.8.1 : `desktop` ou `extension` (absent : transfert annoncé par l'extension, contrat §6).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub origine: Option<String>,
    /// 3.8.1 : import dans Premiere Pro ([`ETATS_PREMIERE`]) ; absent : rien de demandé.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub premiere: Option<String>,
    /// 3.8.1 : code stable d'une erreur (`non_relie`, `quota_exceeded`…), à côté du message `erreur`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    /// Nocturne : octets du fichier déjà reçus par le Desktop (conversion qu'il télécharge lui-même), total annoncé par
    /// le serveur, débit MESURÉ sur les dernières secondes (octets par seconde) et pause demandée dans Transferts.
    /// Absents : inconnus (jamais estimés).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recus: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vitesse: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pause: Option<bool>,
    /// 1.5.0-beta.5 : fichier reçu, mais dans un dossier de secours (pourquoi, et où) ; ce n'est pas une erreur.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub avis: Option<String>,
    /// 3.0 : qui a converti, `pc` (cet ordinateur) ou `serveur`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub moteur: Option<String>,
    /// 3.0 : page de la vidéo, pour « Réessayer » : seulement si la conversion a été lancée dans le Desktop.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lien: Option<String>,
    /// 3.0 : durée de la vidéo (secondes).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duree: Option<f64>,
    /// 3.0 : nom de la miniature, à côté du transfert (`<id>.jpg`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub miniature: Option<String>,
    /// 3.0 : octets du fichier final.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub taille: Option<u64>,
    /// 3.0 : demande de la conversion (`majLe` suit chaque changement).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cree_le: Option<String>,
}

pub fn id_valide(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn texte_propre(s: &str, max: usize) -> String {
    s.chars().filter(|c| !c.is_control()).take(max).collect::<String>().trim().to_string()
}

impl Transfert {
    /// Vérifie et nettoie un transfert venu de l'extérieur (hôte Native Messaging). Message clair en cas de refus.
    pub fn valider(mut self) -> Result<Self, String> {
        if !id_valide(&self.id) {
            return Err("Identifiant de transfert refusé (lettres, chiffres, tirets, 64 caractères au plus).".into());
        }
        if !ETATS.contains(&self.etat.as_str()) {
            return Err(format!("État de transfert inconnu : « {} ».", texte_propre(&self.etat, 24)));
        }
        if let Some(f) = &self.format {
            if !FORMATS.contains(&f.as_str()) {
                return Err(format!("Format refusé : « {} » (mp4 ou mp3).", texte_propre(f, 12)));
            }
        }
        if let Some(p) = &self.plateforme {
            if p.is_empty() || p.len() > 24 || !p.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') {
                return Err("Plateforme refusée.".into());
            }
        }
        if let Some(p) = self.progression {
            if !p.is_finite() || !(0.0..=1.0).contains(&p) {
                return Err("Progression hors de 0 à 1.".into());
            }
        }
        if let Some(n) = &self.fichier_attendu {
            if !noms::est_nom_propre(n) || n.chars().count() > noms::NOM_MAX {
                return Err("Nom de fichier attendu refusé : un nom simple, sans dossier ni caractère interdit.".into());
            }
        }
        if self.origine.as_deref().is_some_and(|o| !ORIGINES.contains(&o)) || self.premiere.as_deref().is_some_and(|p| !ETATS_PREMIERE.contains(&p)) {
            return Err("Transfert mal formé.".into());
        }
        if let Some(c) = &self.code {
            if c.is_empty() || c.len() > 40 || !c.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
                return Err("Transfert mal formé.".into());
            }
        }
        // Octets et débit : bornés (10 Gio, 10 Gio/s) et cohérents ; sinon ignorés plutôt que refusés (simple affichage).
        const BORNE: u64 = 10 * 1024 * 1024 * 1024;
        if self.recus.is_some_and(|r| r > BORNE) || self.total.is_some_and(|t| t > BORNE) || self.recus.zip(self.total).is_some_and(|(r, t)| r > t) {
            (self.recus, self.total) = (None, None);
        }
        if self.vitesse.is_some_and(|v| v > BORNE) {
            self.vitesse = None;
        }
        self.titre = self.titre.map(|t| texte_propre(&t, TITRE_MAX)).filter(|t| !t.is_empty());
        self.erreur = self.erreur.map(|t| texte_propre(&t, TITRE_MAX)).filter(|t| !t.is_empty());
        (self.moteur, self.lien, self.duree, self.miniature, self.taille, self.cree_le) = Default::default();
        self.schema = 1;
        Ok(self)
    }

    pub fn termine(&self) -> bool {
        self.etat == "pret" || self.etat == "erreur"
    }
}

pub fn chemin_transfert(dossier: &Path, id: &str) -> Option<std::path::PathBuf> {
    id_valide(id).then(|| dossier.join(format!("{id}.json")))
}

pub fn ecrire(dossier: &Path, t: &Transfert) -> std::io::Result<()> {
    let chemin = chemin_transfert(dossier, &t.id).ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "identifiant refusé"))?;
    atomique::ecrire_json(&chemin, t, true)
}

/// Lit tous les transferts lisibles, du plus récent au plus ancien (les illisibles sont ignorés jusqu'au passage suivant).
pub fn lister(dossier: &Path) -> Vec<Transfert> {
    Lecteur::default().lister(dossier)
}

/// Liste relue sans rouvrir les fichiers inchangés (taille et date) : l'historique est relu toutes les deux secondes.
#[derive(Default)]
pub struct Lecteur {
    connus: HashMap<String, (u64, Option<SystemTime>, Option<Transfert>)>,
}

impl Lecteur {
    pub fn lister(&mut self, dossier: &Path) -> Vec<Transfert> {
        let mut vus = HashMap::new();
        for e in std::fs::read_dir(dossier).into_iter().flatten().flatten() {
            let nom = e.file_name().to_string_lossy().into_owned();
            let Ok(m) = e.metadata() else { continue };
            if atomique::est_temporaire(&nom) || !nom.ends_with(".json") {
                continue;
            }
            let (taille, date) = (m.len(), m.modified().ok());
            let t = match self.connus.remove(&nom) {
                Some((n, d, Some(t))) if n == taille && d == date => Some(t),
                _ => atomique::lire_json::<Transfert>(&e.path()).ok().filter(|t| id_valide(&t.id) && format!("{}.json", t.id) == nom),
            };
            vus.insert(nom, (taille, date, t));
        }
        self.connus = vus;
        let mut v: Vec<Transfert> = self.connus.values().filter_map(|(_, _, t)| t.clone()).collect();
        trier(&mut v);
        v
    }
}

/// Du plus récemment mis à jour au plus ancien.
pub fn trier(liste: &mut [Transfert]) {
    liste.sort_by(|a, b| b.maj_le.cmp(&a.maj_le).then_with(|| a.id.cmp(&b.id)));
}

/// Retire un transfert et sa miniature de l'historique ; jamais le fichier converti.
pub fn retirer(dossier: &Path, id: &str) -> std::io::Result<()> {
    let chemin = chemin_transfert(dossier, id).ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "identifiant refusé"))?;
    std::fs::remove_file(&chemin)?;
    let _ = std::fs::remove_file(chemin.with_extension("jpg"));
    Ok(())
}

/// Au-delà de [`HISTORIQUE_MAX`], retire les plus anciens transferts terminés. `liste` : triée ([`trier`]).
pub fn borner(dossier: &Path, liste: &mut Vec<Transfert>) {
    while liste.len() > HISTORIQUE_MAX {
        let Some(i) = liste.iter().rposition(Transfert::termine) else { return };
        let _ = retirer(dossier, &liste.remove(i).id);
    }
}

/// Relie les transferts non terminés aux médias arrivés et disponibles : même chemin si le Desktop a enregistré le fichier
/// lui-même, sinon même nom (casse ignorée). Renvoie les transferts modifiés (à réécrire) ; l'origine du média est
/// complétée dans l'index.
pub fn relier(transferts: &[Transfert], index: &mut Index, t: Instant) -> Vec<Transfert> {
    let mut modifies = Vec::new();
    for tr in transferts.iter().filter(|x| !x.termine()) {
        let Some(attendu) = &tr.fichier_attendu else { continue };
        let (attendu, exact) = (attendu.to_lowercase(), tr.chemin.as_deref().map(noms::id_media));
        let Some(m) = index.medias.iter_mut().find(|m| {
            m.etat == EtatMedia::Disponible
                && match &exact {
                    Some(id) => m.id == *id,
                    None => m.chemin.rsplit(['\\', '/']).next().map(|n| n.to_lowercase() == attendu).unwrap_or(false),
                }
        }) else {
            continue;
        };
        let mut n = tr.clone();
        n.etat = "pret".into();
        n.progression = Some(1.0);
        n.chemin = Some(m.chemin.clone());
        n.maj_le = horloge::iso(t);
        if m.origine.plateforme == "local" {
            if let Some(p) = &tr.plateforme {
                m.origine.plateforme = p.clone();
                m.origine.titre = tr.titre.clone();
            }
        }
        modifies.push(n);
    }
    modifies
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bibliotheque::{Media, Origine, TypeMedia};
    use serde_json::json;

    fn tr(v: serde_json::Value) -> Result<Transfert, String> {
        serde_json::from_value::<Transfert>(v).map_err(|e| e.to_string())?.valider()
    }

    #[test]
    fn validation_stricte() {
        let ok = tr(json!({"schema": 1, "id": "job-42", "titre": "Coucher\u{0007} de soleil", "plateforme": "youtube", "format": "mp4",
            "etat": "telechargement", "progression": 0.64, "fichierAttendu": "Coucher de soleil.mp4", "majLe": "2026-10-18T03:00:00Z"})).unwrap();
        assert_eq!(ok.titre.as_deref(), Some("Coucher de soleil"));
        assert!(tr(json!({"schema": 1, "id": "../x", "etat": "attente", "majLe": ""})).is_err());
        assert!(tr(json!({"schema": 1, "id": "a", "etat": "fini", "majLe": ""})).is_err());
        assert!(tr(json!({"schema": 1, "id": "a", "etat": "attente", "format": "exe", "majLe": ""})).is_err());
        assert!(tr(json!({"schema": 1, "id": "a", "etat": "attente", "progression": 1.5, "majLe": ""})).is_err());
        assert!(tr(json!({"schema": 1, "id": "a", "etat": "attente", "fichierAttendu": "..\\..\\Windows\\x.mp4", "majLe": ""})).is_err());
        assert!(tr(json!({"schema": 1, "id": "a", "etat": "attente", "fichierAttendu": "C:\\x.mp4", "majLe": ""})).is_err());
        assert!(tr(json!({"schema": 1, "id": "a", "etat": "attente", "plateforme": "YouTube!", "majLe": ""})).is_err());
    }

    #[test]
    fn ecriture_liste_liaison_effacement() {
        let d = tempfile::tempdir().unwrap();
        let t0 = horloge::lire("2026-10-18T03:00:00Z").unwrap();
        let a = tr(json!({"schema": 1, "id": "a1", "titre": "Le Passage", "plateforme": "youtube", "format": "mp4", "etat": "telechargement",
            "progression": 0.5, "fichierAttendu": "AETHRYON — Le Passage.MP4", "majLe": "2026-10-18T03:00:00Z"})).unwrap();
        ecrire(d.path(), &a).unwrap();
        std::fs::write(d.path().join("illisible.json"), b"{").unwrap();
        std::fs::write(d.path().join("autre.json"), serde_json::to_vec(&json!({"schema":1,"id":"pas-le-meme","etat":"attente","majLe":""})).unwrap()).unwrap();
        let l = lister(d.path());
        assert_eq!(l.len(), 1, "le nom du fichier doit correspondre à l'identifiant");
        let mut index = Index::default();
        index.medias.push(Media {
            id: "x".repeat(40), chemin: "C:\\M\\AETHRYON — Le Passage.mp4".into(), nom: "AETHRYON — Le Passage".into(), ext: "mp4".into(),
            type_media: TypeMedia::Video, taille: 1, ajoute_le: String::new(), modifie_le: String::new(), duree: None, largeur: None,
            hauteur: None, ips: None, codec_video: None, codec_audio: None, miniature: None, etat: EtatMedia::Disponible, erreur: None,
            premiere_compatible: None, origine: Origine::default(),
        });
        let m = relier(&l, &mut index, t0);
        assert_eq!(m.len(), 1);
        assert_eq!(m[0].etat, "pret");
        assert_eq!(m[0].chemin.as_deref(), Some("C:\\M\\AETHRYON — Le Passage.mp4"));
        assert_eq!(index.medias[0].origine.plateforme, "youtube");
        assert_eq!(index.medias[0].origine.titre.as_deref(), Some("Le Passage"));
        ecrire(d.path(), &m[0]).unwrap();
        assert!(relier(&lister(d.path()), &mut index, t0).is_empty(), "déjà prêt");
        // Fichier enregistré par le Desktop : relié par son chemin exact, pas par un fichier du même nom ailleurs.
        let exact = |chemin: &str| Transfert { etat: "conversion".into(), chemin: Some(chemin.into()), ..a.clone() };
        index.medias[0].id = noms::id_media(&index.medias[0].chemin);
        assert!(relier(&[exact("D:\\Autre\\AETHRYON — Le Passage.mp4")], &mut index, t0).is_empty());
        assert_eq!(relier(&[exact("C:\\M\\AETHRYON — Le Passage.mp4")], &mut index, t0)[0].etat, "pret");
        std::fs::write(d.path().join("a1.jpg"), b"jpg").unwrap();
        retirer(d.path(), "a1").unwrap();
        assert!(lister(d.path()).is_empty() && !d.path().join("a1.jpg").exists() && retirer(d.path(), "..\\a1").is_err());
    }

    #[test]
    fn historique_borne_et_relu_sans_rouvrir() {
        let d = tempfile::tempdir().unwrap();
        let un = |i: usize, etat: &str| Transfert { schema: 1, id: format!("t{i:03}"), etat: etat.into(), maj_le: format!("2026-12-{:02}T{:02}:00:00Z", 1 + i / 24, i % 24), ..Transfert::default() };
        for i in 0..205 {
            // Le plus ancien n'est pas terminé : il reste.
            ecrire(d.path(), &un(i, if i == 0 { "attente" } else { "pret" })).unwrap();
        }
        std::fs::write(d.path().join("t001.jpg"), b"jpg").unwrap();
        let mut l = lister(d.path());
        assert_eq!((l.len(), l[0].id.as_str(), l[204].id.as_str()), (205, "t204", "t000"));
        borner(d.path(), &mut l);
        assert_eq!((l.len(), l[198].id.as_str(), l[199].id.as_str()), (HISTORIQUE_MAX, "t006", "t000"));
        assert_eq!(lister(d.path()), l);
        assert!(!d.path().join("t001.jpg").exists());
        // Fichier changé : relu ; inchangé : gardé ; retiré : oublié.
        let mut lecteur = Lecteur::default();
        lecteur.lister(d.path());
        std::fs::write(d.path().join("t204.json"), b"{").unwrap();
        ecrire(d.path(), &Transfert { titre: Some("Changé".into()), ..un(203, "pret") }).unwrap();
        retirer(d.path(), "t202").unwrap();
        let l = lecteur.lister(d.path());
        assert_eq!((l.len(), l[0].id.as_str(), l[0].titre.as_deref(), l[1].id.as_str()), (HISTORIQUE_MAX - 2, "t203", Some("Changé"), "t201"));
        // Champs du Desktop : jamais acceptés du navigateur.
        let t = tr(json!({"schema": 1, "id": "a", "etat": "attente", "majLe": "", "moteur": "pc", "lien": "https://exemple.org/", "duree": 3.0, "miniature": "..\\x.jpg", "taille": 1, "creeLe": "x"})).unwrap();
        assert_eq!(t, Transfert { schema: 1, id: "a".into(), etat: "attente".into(), ..Transfert::default() });
    }
}
