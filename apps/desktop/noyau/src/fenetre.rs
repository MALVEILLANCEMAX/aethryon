//! Taille et position de la fenêtre principale, retenues d'une fois sur l'autre (`R\etat\fenetre.json`), et ramenées à
//! l'écran quand l'écran a changé (portable débranché, résolution réduite).

use crate::atomique;
use serde::{Deserialize, Serialize};
use std::path::Path;

/// Première ouverture (pixels logiques).
pub const OUVERTURE: (f64, f64) = (1120.0, 760.0);
pub const MINIMUM: (f64, f64) = (860.0, 600.0);

/// Coin en pixels physiques, taille en pixels logiques (la même à l'œil, quel que soit l'écran).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Geometrie {
    pub x: i32,
    pub y: i32,
    pub largeur: f64,
    pub hauteur: f64,
    pub agrandie: bool,
}

/// Zone de travail d'un écran (pixels physiques, barre des tâches retirée) et facteur d'échelle.
#[derive(Clone, Copy, Debug)]
pub struct Ecran {
    pub x: i32,
    pub y: i32,
    pub largeur: u32,
    pub hauteur: u32,
    pub echelle: f64,
}

pub fn lire(fichier: &Path) -> Option<Geometrie> {
    atomique::lire_json::<Geometrie>(fichier).ok()
}

pub fn ecrire(fichier: &Path, g: &Geometrie) -> std::io::Result<()> {
    atomique::ecrire_json(fichier, g, true)
}

/// Où ouvrir la fenêtre, tout entière à l'écran. `ecrans` : l'écran principal d'abord. Rien de retenu, ou écran
/// disparu (le milieu de la barre de titre n'est plus sur aucun) : au centre de l'écran principal.
pub fn placer(retenue: Option<Geometrie>, ecrans: &[Ecran]) -> Option<Geometrie> {
    let milieu = |g: &Geometrie, e: &Ecran| (g.x as f64 + g.largeur * e.echelle / 2.0, g.y as f64 + 16.0 * e.echelle);
    let dedans = |g: &Geometrie, e: &Ecran| {
        let ((mx, my), (x, y)) = (milieu(g, e), (e.x as f64, e.y as f64));
        (x..x + e.largeur as f64).contains(&mx) && (y..y + e.hauteur as f64).contains(&my)
    };
    let ici = retenue.and_then(|g| ecrans.iter().find(|e| dedans(&g, e)).map(|e| (g, e)));
    let e = ici.map(|(_, e)| e).or(ecrans.first())?;
    let (l, h) = retenue.map_or(OUVERTURE, |g| (g.largeur, g.hauteur));
    let largeur = l.min(e.largeur as f64 / e.echelle).max(MINIMUM.0);
    let hauteur = h.min(e.hauteur as f64 / e.echelle).max(MINIMUM.1);
    // Place restante sur l'écran ; négative si le minimum n'y tient pas : le coin haut gauche reste alors visible.
    let libre = (e.largeur as f64 - largeur * e.echelle, e.hauteur as f64 - hauteur * e.echelle);
    let poser = |voulu: f64, debut: i32, libre: f64| (voulu - debut as f64).min(libre).max(0.0).round() as i32 + debut;
    let (x, y) = match ici {
        Some((g, _)) => (g.x as f64, g.y as f64),
        None => (e.x as f64 + libre.0 / 2.0, e.y as f64 + libre.1 / 2.0),
    };
    Some(Geometrie { x: poser(x, e.x, libre.0), y: poser(y, e.y, libre.1), largeur, hauteur, agrandie: retenue.is_some_and(|g| g.agrandie) })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 1920 × 1080 à 100 %, barre des tâches de 48 px en bas ; à sa gauche, 2560 × 1440 à 150 %.
    const PRINCIPAL: Ecran = Ecran { x: 0, y: 0, largeur: 1920, hauteur: 1032, echelle: 1.0 };
    const GAUCHE: Ecran = Ecran { x: -2560, y: 0, largeur: 2560, hauteur: 1368, echelle: 1.5 };

    fn g(x: i32, y: i32, largeur: f64, hauteur: f64) -> Geometrie {
        Geometrie { x, y, largeur, hauteur, agrandie: false }
    }

    #[test]
    fn premiere_ouverture_au_centre() {
        assert_eq!(placer(None, &[PRINCIPAL, GAUCHE]), Some(g(400, 136, 1120.0, 760.0)));
        assert_eq!(placer(None, &[]), None);
        // Portable 1366 × 768 à 100 % : hauteur ramenée à l'écran.
        assert_eq!(placer(None, &[Ecran { largeur: 1366, hauteur: 720, ..PRINCIPAL }]), Some(g(123, 0, 1120.0, 720.0)));
        // Le minimum ne tient pas (125 %) : coin haut gauche visible.
        assert_eq!(placer(None, &[Ecran { largeur: 1366, hauteur: 708, echelle: 1.25, ..PRINCIPAL }]), Some(g(0, 0, 1092.8, 600.0)));
    }

    #[test]
    fn retenue_telle_quelle_ou_ramenee_a_l_ecran() {
        for vue in [g(200, 100, 1300.0, 800.0), g(-2400, 60, 1200.0, 700.0)] {
            assert_eq!(placer(Some(vue), &[PRINCIPAL, GAUCHE]), Some(vue));
        }
        // Écran de gauche débranché : au centre du principal, à la même taille.
        assert_eq!(placer(Some(g(-2400, 60, 1200.0, 700.0)), &[PRINCIPAL]), Some(g(360, 166, 1200.0, 700.0)));
        // Réduite dans la barre des tâches (-32000) ou à moitié sortie : tout entière à l'écran.
        assert_eq!(placer(Some(g(-32000, -32000, 1120.0, 760.0)), &[PRINCIPAL]), Some(g(400, 136, 1120.0, 760.0)));
        assert_eq!(placer(Some(g(1200, 500, 1120.0, 760.0)), &[PRINCIPAL]), Some(g(800, 272, 1120.0, 760.0)));
        // Trop grande pour le nouvel écran, trop petite pour l'interface.
        assert_eq!(placer(Some(g(0, 0, 2400.0, 1300.0)), &[PRINCIPAL]), Some(g(0, 0, 1920.0, 1032.0)));
        assert_eq!(placer(Some(g(50, 50, 300.0, 200.0)), &[PRINCIPAL]), Some(g(50, 50, 860.0, 600.0)));
        // Agrandie : la taille d'avant est gardée pour le retour.
        let a = Geometrie { agrandie: true, ..g(200, 100, 1300.0, 800.0) };
        assert_eq!(placer(Some(a), &[PRINCIPAL]), Some(a));
    }

    #[test]
    fn fichier_relu_ou_ignore() {
        let t = tempfile::tempdir().unwrap();
        let f = t.path().join("etat").join("fenetre.json");
        assert_eq!(lire(&f), None);
        ecrire(&f, &g(1, 2, 900.0, 650.5)).unwrap();
        assert_eq!(lire(&f), Some(g(1, 2, 900.0, 650.5)));
        std::fs::write(&f, b"{\"x\":1}").unwrap();
        assert_eq!(lire(&f), None);
    }
}
