//! Profil local (3.0) : un nom et une image, sur ce PC seulement (`R\\profil\\`), jamais envoyés. L'image est toujours
//! redessinée par le cœur en PNG de 256 × 256 : aucun octet reçu de l'interface n'est écrit tel quel.

use crate::atomique;
use crate::chemins::Emplacements;
use base64::Engine;
use image::ImageFormat;
use serde::{Deserialize, Serialize};
use std::io::Cursor;
use std::path::PathBuf;

const PREFIXE: &str = "data:image/png;base64,";
pub const COTE: u32 = 256;
/// Un PNG de 256 × 256 sans compression pèse 262 Ko : au-delà de 600 Ko, ce n'est pas ce que l'interface prépare.
const TAILLE_MAX: usize = 600 * 1024;
const NOM_MAX: usize = 40;

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Profil {
    pub nom: Option<String>,
    /// PNG de 256 × 256, `data:image/png;base64,…`.
    pub image: Option<String>,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Fichier {
    nom: Option<String>,
}

fn json(emp: &Emplacements) -> PathBuf {
    emp.profil().join("profil.json")
}
fn png(emp: &Emplacements) -> PathBuf {
    emp.profil().join("image.png")
}

/// Une ligne, sans caractère de contrôle, 40 caractères au plus ; vide : pas de nom.
fn nettoyer_nom(nom: &str) -> Option<String> {
    let mots: String = nom.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let net: String = mots.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(NOM_MAX).collect();
    let net = net.trim_end().to_string();
    (!net.is_empty()).then_some(net)
}

/// Décode, vérifie (PNG, 256 × 256) et redessine l'image reçue.
fn verifier_image(image: &str) -> Result<Vec<u8>, String> {
    let refus = || "Cette image n'a pas pu être lue.".to_string();
    let b64 = image.strip_prefix(PREFIXE).ok_or_else(refus)?;
    if b64.len() > TAILLE_MAX * 4 / 3 + 4 {
        return Err("Cette image est trop lourde.".into());
    }
    let octets = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|_| refus())?;
    let mut lecteur = image::ImageReader::with_format(Cursor::new(&octets), ImageFormat::Png);
    let mut limites = image::Limits::default();
    limites.max_image_width = Some(COTE);
    limites.max_image_height = Some(COTE);
    lecteur.limits(limites);
    let img = lecteur.decode().map_err(|_| refus())?;
    if (img.width(), img.height()) != (COTE, COTE) {
        return Err(refus());
    }
    let mut sortie = Cursor::new(Vec::new());
    img.to_rgba8().write_to(&mut sortie, ImageFormat::Png).map_err(|_| refus())?;
    Ok(sortie.into_inner())
}

pub fn lire(emp: &Emplacements) -> Profil {
    let nom = atomique::lire_json::<Fichier>(&json(emp)).ok().and_then(|f| f.nom).and_then(|n| nettoyer_nom(&n));
    let image = std::fs::read(png(emp)).ok().filter(|o| o.len() <= TAILLE_MAX && o.starts_with(b"\x89PNG\r\n\x1a\n"));
    Profil { nom, image: image.map(|o| format!("{PREFIXE}{}", base64::engine::general_purpose::STANDARD.encode(o))) }
}

/// `None` : inchangé. Un nom vide retire le nom.
pub fn enregistrer(emp: &Emplacements, nom: Option<&str>, image: Option<&str>) -> Result<Profil, String> {
    let echec = |e: std::io::Error| format!("Ton profil n'a pas pu être enregistré ({}).", crate::flux::raison_io(&e));
    // L'image d'abord : une image refusée ne laisse aucun changement derrière elle.
    let image = image.map(verifier_image).transpose()?;
    if let Some(o) = image {
        atomique::ecrire(&png(emp), &o).map_err(echec)?;
    }
    if let Some(n) = nom {
        atomique::ecrire_json(&json(emp), &Fichier { nom: nettoyer_nom(n) }, true).map_err(echec)?;
    }
    Ok(lire(emp))
}

pub fn retirer_image(emp: &Emplacements) -> Result<Profil, String> {
    match std::fs::remove_file(png(emp)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("La photo n'a pas pu être retirée ({}).", crate::flux::raison_io(&e))),
        _ => Ok(lire(emp)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png_de(cote: u32) -> String {
        let mut o = Cursor::new(Vec::new());
        image::RgbaImage::from_pixel(cote, cote, image::Rgba([194, 160, 102, 255])).write_to(&mut o, ImageFormat::Png).unwrap();
        format!("{PREFIXE}{}", base64::engine::general_purpose::STANDARD.encode(o.into_inner()))
    }

    #[test]
    fn nom_et_image_gardes_puis_retires() {
        let d = tempfile::tempdir().unwrap();
        let emp = Emplacements::sous(d.path());
        assert_eq!(lire(&emp), Profil::default());
        let p = enregistrer(&emp, Some("  Élodie \n  Martin "), None).unwrap();
        assert_eq!(p, Profil { nom: Some("Élodie Martin".into()), image: None });
        let p = enregistrer(&emp, None, Some(&png_de(256))).unwrap();
        assert_eq!(p.nom.as_deref(), Some("Élodie Martin"), "le nom reste");
        assert!(p.image.as_deref().unwrap().starts_with(PREFIXE));
        assert_eq!(lire(&emp), p);
        assert_eq!(retirer_image(&emp).unwrap(), Profil { nom: Some("Élodie Martin".into()), image: None });
        assert_eq!(retirer_image(&emp).unwrap().image, None, "retirer deux fois ne gêne pas");
        assert_eq!(enregistrer(&emp, Some("   "), None).unwrap().nom, None);
        assert_eq!(nettoyer_nom(&"é".repeat(90)).unwrap().chars().count(), NOM_MAX);
    }

    #[test]
    fn image_refusee_sans_rien_changer() {
        let d = tempfile::tempdir().unwrap();
        let emp = Emplacements::sous(d.path());
        let lourde = format!("{PREFIXE}{}", "A".repeat(TAILLE_MAX * 2));
        let faux = format!("{PREFIXE}{}", base64::engine::general_purpose::STANDARD.encode(b"<svg onload=alert(1)>"));
        for m in ["", "data:image/svg+xml;base64,AAAA", "https://exemple.fr/a.png", "data:image/png;base64,***", &png_de(64), &png_de(300), &lourde, &faux] {
            assert!(enregistrer(&emp, Some("Nom"), Some(m)).is_err(), "{}", &m[..m.len().min(40)]);
        }
        assert_eq!(lire(&emp), Profil::default());
    }
}
