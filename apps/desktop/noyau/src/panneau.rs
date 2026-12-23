//! Panneau AETHRYON de Premiere Pro (extension CEP) : constaté, jamais modifié. AETHRYON Setup l'installe et le répare.

use crate::chemins::Emplacements;
use serde::Serialize;

/// Panneau AETHRYON v2 : extension CEP qu'AETHRYON Setup installe (`Emplacements::extension_cep`). Le Desktop la
/// constate seulement (dossier et `CSXS/manifest.xml`) ; il ne l'installe ni ne la modifie.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PanneauCep {
    pub dossier: String,
    /// `ExtensionBundleVersion` du manifeste (`2.0.1`) ; `None` s'il est illisible.
    pub version: Option<String>,
    /// Texte affiché tel quel : « Panneau AETHRYON 2.0.1 installé ».
    pub libelle: String,
}

/// Panneau CEP réellement installé pour cet utilisateur, ou `None` (dossier ou `CSXS/manifest.xml` absent).
pub fn detecter_panneau_cep(emp: &Emplacements) -> Option<PanneauCep> {
    let dossier = emp.extension_cep();
    let xml = std::fs::read(dossier.join("CSXS").join("manifest.xml")).ok()?;
    let version = version_manifeste_cep(&String::from_utf8_lossy(&xml));
    let libelle = match &version {
        Some(v) => format!("Panneau AETHRYON {v} installé"),
        None => "Panneau AETHRYON installé (version illisible)".into(),
    };
    Some(PanneauCep { dossier: dossier.to_string_lossy().into_owned(), version, libelle })
}

/// `ExtensionBundleVersion` de l'élément `<ExtensionManifest …>` (commentaires XML ignorés, guillemets simples ou
/// doubles). Valeur bornée : 32 caractères parmi chiffres, lettres, `.`, `-`, `+`.
pub fn version_manifeste_cep(xml: &str) -> Option<String> {
    attribut_manifeste_cep(xml, "ExtensionBundleVersion")
}

/// Un attribut de l'élément `<ExtensionManifest …>` (`ExtensionBundleId`, `ExtensionBundleVersion`), mêmes règles que
/// [`version_manifeste_cep`] : commentaires ignorés, valeur bornée (32 caractères parmi chiffres, lettres, `.-+`).
pub fn attribut_manifeste_cep(xml: &str, nom: &str) -> Option<String> {
    let mut texte = String::with_capacity(xml.len());
    let mut reste = xml;
    while let Some(i) = reste.find("<!--") {
        texte.push_str(&reste[..i]);
        reste = reste[i..].find("-->").map(|j| &reste[i + j + 3..]).unwrap_or("");
    }
    texte.push_str(reste);
    let debut = texte.find("<ExtensionManifest")?;
    let balise = &texte[debut..];
    let balise = &balise[..balise.find('>')?];
    let mut morceau = balise;
    let valeur = loop {
        let i = morceau.find(nom)?;
        // Le nom entier seulement (« ExtensionBundleId » ne vaut pas pour « xExtensionBundleId »).
        let avant_ok = morceau[..i].chars().last().is_none_or(|c| c.is_whitespace());
        let apres = morceau[i + nom.len()..].trim_start();
        if avant_ok {
            if let Some(v) = apres.strip_prefix('=') {
                break v.trim_start();
            }
        }
        morceau = apres;
    };
    let q = valeur.chars().next().filter(|c| *c == '"' || *c == '\'')?;
    let v = &valeur[1..];
    let v = &v[..v.find(q)?];
    (!v.is_empty() && v.len() <= 32 && v.chars().all(|c| c.is_ascii_alphanumeric() || ".-+".contains(c))).then(|| v.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    /// Le manifeste RÉEL de l'extension CEP 2.0.1 (en-tête commenté compris), tel qu'AETHRYON Setup le pose.
    const MANIFESTE_201: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"no\"?>\n<!--\n  AETHRYON pour Premiere Pro v2 : coque CEP. <ExtensionManifest ExtensionBundleVersion=\"0.0.0\"> dans un commentaire.\n-->\n<ExtensionManifest xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\" ExtensionBundleId=\"fr.aethryon.premiere\" ExtensionBundleVersion=\"2.0.1\" ExtensionBundleName=\"AETHRYON\" Version=\"12.0\">\n  <ExtensionList><Extension Id=\"fr.aethryon.premiere.panneau\" Version=\"2.0.1\"/></ExtensionList>\n</ExtensionManifest>\n";

    /// Pose le panneau comme AETHRYON Setup : `%APPDATA%\Adobe\CEP\extensions\fr.aethryon.premiere\CSXS\manifest.xml`.
    fn poser(emp: &Emplacements, manifeste: &str) {
        let csxs = emp.extension_cep().join("CSXS");
        std::fs::create_dir_all(&csxs).unwrap();
        std::fs::write(csxs.join("manifest.xml"), manifeste).unwrap();
    }

    #[test]
    fn panneau_installe_illisible_ou_absent() {
        let d = tempfile::tempdir().unwrap();
        let emp = Emplacements::sous(d.path());
        assert_eq!(emp.extension_cep(), d.path().join("Roaming").join("Adobe").join("CEP").join("extensions").join("fr.aethryon.premiere"));
        assert_eq!(detecter_panneau_cep(&emp), None);
        poser(&emp, MANIFESTE_201);
        let p = detecter_panneau_cep(&emp).unwrap();
        assert_eq!((p.version.as_deref(), p.libelle.as_str()), (Some("2.0.1"), "Panneau AETHRYON 2.0.1 installé"));
        assert_eq!(Path::new(&p.dossier), emp.extension_cep());
        // Manifeste illisible : présent, version inconnue (jamais inventée).
        poser(&emp, "<ExtensionManifest ExtensionBundleId=\"fr.aethryon.premiere\">");
        let p = detecter_panneau_cep(&emp).unwrap();
        assert_eq!((p.version, p.libelle.as_str()), (None, "Panneau AETHRYON installé (version illisible)"));
        std::fs::remove_dir_all(emp.extension_cep()).unwrap();
        assert_eq!(detecter_panneau_cep(&emp), None);
    }

    #[test]
    fn version_du_manifeste_cep() {
        assert_eq!(version_manifeste_cep(MANIFESTE_201).as_deref(), Some("2.0.1"), "le commentaire d'en-tête est ignoré");
        assert_eq!(version_manifeste_cep("<ExtensionManifest Version='12.0' ExtensionBundleVersion = '2.1.0-beta.1'>").as_deref(), Some("2.1.0-beta.1"));
        for x in ["", "<ExtensionManifest>", "<ExtensionManifest ExtensionBundleVersion=\"\">", "<ExtensionManifest ExtensionBundleVersion=2.0.1>", "<Autre ExtensionBundleVersion=\"2.0.1\">", "<ExtensionManifest ExtensionBundleVersion=\"2.0.1 ; rm\">"] {
            assert_eq!(version_manifeste_cep(x), None, "{x}");
        }
    }
}
