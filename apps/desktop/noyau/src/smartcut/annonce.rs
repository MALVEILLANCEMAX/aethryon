//! Annonce publiée avec le paquet : `downloads/smartcut/latest.json`, à l'adresse FIGÉE `URL_ANNONCE`, schéma EXACT de
//! `downloads/desktop/latest.json` (web/scripts/latest-desktop.py) :
//! `{"version","file","sha256","size","released","notes"}`, et rien d'autre.
//! - `version` : version de SmartCut (`0.2.0`, ou `0.2.0-beta.N`), comparée à `ExtensionBundleVersion` du panneau ;
//! - `file` : `AETHRYON-SmartCut-<x.y.z>[-beta[.N]].zip`, dans le MÊME dossier du site (jamais une adresse), et de
//!   même version que `version` ;
//! - `sha256` (64 chiffres hexadécimaux minuscules), `size` (1 octet à `Bornes::archive`), `released` (AAAA-MM-JJ),
//!   `notes` (30 lignes au plus, 8 gardées, nettoyées).

use serde::Serialize;
use std::cmp::Ordering;

/// `latest.json` de SmartCut, vérifié champ par champ.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Annonce {
    pub version: String,
    pub fichier: String,
    pub sha256: String,
    pub taille: u64,
    pub publiee: String,
    pub notes: Vec<String>,
}

impl Annonce {
    /// Dossier racine de l'archive : le nom du fichier sans `.zip` (smartcut/paquet/construire.py, `NOM`).
    pub fn racine(&self) -> &str {
        self.fichier.strip_suffix(".zip").unwrap_or(&self.fichier)
    }
    /// Version comparable au manifeste du panneau (`0.2.0-beta.3` → `0.2.0`).
    pub fn version_panneau(&self) -> &str {
        noyau_version(&self.version)
    }
}

const CHAMPS: [&str; 6] = ["version", "file", "sha256", "size", "released", "notes"];

/// `x.y.z`, trois nombres de 1 à 5 chiffres.
fn triplet(v: &str) -> bool {
    let p: Vec<&str> = v.split('.').collect();
    p.len() == 3 && p.iter().all(|x| (1..=5).contains(&x.len()) && x.bytes().all(|c| c.is_ascii_digit()))
}

/// `x.y.z` ou `x.y.z-beta.N` (même règle que latest-desktop.py).
pub fn version_valide(v: &str) -> bool {
    match v.split_once('-') {
        None => triplet(v),
        Some((n, pre)) => triplet(n) && pre.strip_prefix("beta.").is_some_and(|x| (1..=5).contains(&x.len()) && x.bytes().all(|c| c.is_ascii_digit())),
    }
}

/// Partie numérique d'une version (`0.2.0-beta.3` → `0.2.0`).
pub fn noyau_version(v: &str) -> &str {
    v.split_once('-').map(|(n, _)| n).unwrap_or(v)
}

/// Version du nom de fichier : `AETHRYON-SmartCut-0.2.0-beta.zip` → `0.2.0` (nom imposé, sinon `None`).
pub fn version_du_fichier(f: &str) -> Option<&str> {
    let reste = f.strip_prefix("AETHRYON-SmartCut-")?.strip_suffix(".zip")?;
    let (n, pre) = reste.split_once('-').map(|(n, p)| (n, Some(p))).unwrap_or((reste, None));
    let suffixe_ok = match pre {
        None => true,
        Some("beta") => true,
        Some(p) => p.strip_prefix("beta.").is_some_and(|x| (1..=5).contains(&x.len()) && x.bytes().all(|c| c.is_ascii_digit())),
    };
    (triplet(n) && suffixe_ok).then_some(n)
}

/// Compare deux versions de manifeste CEP (nombres séparés par des points) ; `None` si l'une est illisible.
pub fn comparer(a: &str, b: &str) -> Option<Ordering> {
    aethryon_archive_extension::comparer_versions(noyau_version(a), noyau_version(b))
}

fn date_valide(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' || !s.bytes().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit()) {
        return false;
    }
    let m: u32 = s[5..7].parse().unwrap_or(0);
    let j: u32 = s[8..10].parse().unwrap_or(0);
    (1..=12).contains(&m) && (1..=31).contains(&j)
}

/// Texte d'une note : sans caractère de contrôle, espaces repliés, 240 caractères au plus.
fn nettoyer(n: &str) -> String {
    let t: String = n.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    t.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(240).collect()
}

/// `latest.json` → annonce vérifiée, sinon un refus lisible. `taille_max` : borne de l'archive.
pub fn lire(octets: &[u8], taille_max: u64) -> Result<Annonce, String> {
    if octets.len() > 64 * 1024 {
        return Err("latest.json trop long.".into());
    }
    let Ok(serde_json::Value::Object(o)) = serde_json::from_slice::<serde_json::Value>(crate::atomique::sans_bom(octets)) else {
        return Err("latest.json illisible.".into());
    };
    if let Some(k) = o.keys().find(|k| !CHAMPS.contains(&k.as_str())) {
        return Err(format!("latest.json : champ inattendu « {} ».", k.chars().filter(|c| !c.is_control()).take(40).collect::<String>()));
    }
    let refus = |c: &str| Err(format!("latest.json : champ « {c} » invalide."));
    let s = |k: &str| o.get(k).and_then(|v| v.as_str());
    let Some(version) = s("version").filter(|v| version_valide(v)) else { return refus("version") };
    let Some(fichier) = s("file").filter(|f| version_du_fichier(f) == Some(noyau_version(version))) else { return refus("file") };
    let Some(sha256) = s("sha256").filter(|h| h.len() == 64 && h.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))) else { return refus("sha256") };
    let Some(taille) = o.get("size").and_then(|v| v.as_u64()).filter(|t| (1..=taille_max).contains(t)) else { return refus("size") };
    let Some(publiee) = s("released").filter(|d| date_valide(d)) else { return refus("released") };
    let Some(notes) = o.get("notes").and_then(|v| v.as_array()).filter(|n| n.len() <= 30 && n.iter().all(|x| x.is_string())) else { return refus("notes") };
    Ok(Annonce {
        version: version.into(),
        fichier: fichier.into(),
        sha256: sha256.into(),
        taille,
        publiee: publiee.into(),
        notes: notes.iter().filter_map(|x| x.as_str()).map(nettoyer).filter(|n| !n.is_empty()).take(8).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// L'annonce RÉELLE préparée pour le site.
    pub const REELLE: &str = r#"{
  "version": "0.2.0",
  "file": "AETHRYON-SmartCut-0.2.0-beta.zip",
  "sha256": "3779747136445a9bd155f8e9a801c0a5834d5b3fc96d2460de70f51a94b211d9",
  "size": 112573232,
  "released": "2026-11-04",
  "notes": [
    "Première bêta publique : SmartCut monte ta séquence dans Premiere Pro et en crée une nouvelle ; l'originale ne change jamais.",
    "Quatre modes : Silence Cut, Voice Cut, Gaming Cut (parole, action et kills VALORANT, en bêta) et Custom.",
    "Revue avant création : la frise en trois couloirs, la raison de chaque coupe, Garder ou Couper en un clic.",
    "Tout se fait sur ton PC, sans compte ni réseau ; un essai intégré vérifie ton Premiere avant la première création."
  ]
}
"#;

    #[test]
    fn annonce_reelle_acceptee() {
        let a = lire(REELLE.as_bytes(), 256 * 1024 * 1024).unwrap();
        assert_eq!((a.version.as_str(), a.fichier.as_str(), a.taille, a.publiee.as_str()), ("0.2.0", "AETHRYON-SmartCut-0.2.0-beta.zip", 112_573_232, "2026-11-04"));
        assert_eq!(a.racine(), "AETHRYON-SmartCut-0.2.0-beta");
        assert_eq!(a.version_panneau(), "0.2.0");
        assert_eq!(a.notes.len(), 4);
    }

    #[test]
    fn schema_exact_et_noms_imposes() {
        let base: serde_json::Value = serde_json::from_str(REELLE).unwrap();
        let avec = |k: &str, v: serde_json::Value| {
            let mut x = base.clone();
            x[k] = v;
            serde_json::to_vec(&x).unwrap()
        };
        let max = 256 * 1024 * 1024;
        for f in [
            "../AETHRYON-SmartCut-0.2.0-beta.zip",
            "https://ailleurs.example/AETHRYON-SmartCut-0.2.0-beta.zip",
            "AETHRYON-SmartCut-0.2.0-beta.zip.exe",
            "AETHRYON-SmartCut-0.2-beta.zip",
            "AETHRYON-SmartCut-0.2.0-rc.zip",
            "aethryon-smartcut-0.2.0.zip",
            "AETHRYON-SmartCut-0.3.0-beta.zip",
            "Installer.cmd",
        ] {
            assert!(lire(&avec("file", f.into()), max).unwrap_err().contains("« file »"), "{f}");
        }
        for (ok, f) in [(true, "AETHRYON-SmartCut-0.2.0.zip"), (true, "AETHRYON-SmartCut-0.2.0-beta.2.zip")] {
            assert_eq!(lire(&avec("file", f.into()), max).is_ok(), ok, "{f}");
        }
        assert!(lire(&avec("version", "0.2".into()), max).unwrap_err().contains("« version »"));
        assert!(lire(&avec("version", "0.2.0-rc.1".into()), max).unwrap_err().contains("« version »"));
        assert!(lire(&avec("sha256", "A".repeat(64).into()), max).unwrap_err().contains("« sha256 »"));
        assert!(lire(&avec("size", 0.into()), max).unwrap_err().contains("« size »"));
        assert!(lire(&avec("size", (max + 1).into()), max).unwrap_err().contains("« size »"));
        assert!(lire(&avec("released", "04/11/2026".into()), max).unwrap_err().contains("« released »"));
        assert!(lire(&avec("notes", "une note".into()), max).unwrap_err().contains("« notes »"));
        assert!(lire(&avec("url", "https://ailleurs.example/x.zip".into()), max).unwrap_err().contains("champ inattendu"));
        let mut sans = base.clone();
        sans.as_object_mut().unwrap().remove("sha256");
        assert!(lire(&serde_json::to_vec(&sans).unwrap(), max).is_err());
        assert!(lire(b"pas du json", max).unwrap_err().contains("illisible"));
        assert!(lire(&vec![b' '; 70 * 1024], max).unwrap_err().contains("trop long"));
    }

    #[test]
    fn versions() {
        assert_eq!(comparer("0.2.1", "0.2.0"), Some(Ordering::Greater));
        assert_eq!(comparer("0.2.0-beta.4", "0.2.0"), Some(Ordering::Equal));
        assert_eq!(comparer("0.10.0", "0.9.9"), Some(Ordering::Greater));
        assert_eq!(comparer("x", "0.2.0"), None);
        assert_eq!(version_du_fichier("AETHRYON-SmartCut-1.0.0.zip"), Some("1.0.0"));
    }
}
