// Constantes de mouvement de la suppression animée (« liquid delete row »). Mesurées sur la référence
// dev_ya-delete-row.mp4 fournie par le propriétaire (720 × 900, 60 i/s), image par image, puis ajustées par moindres
// carrés (analyse : aethryon-livraison/liquid-delete/ANALYSE-VIDEO.md). Les instants sont comptés depuis le clic.
//
//   - la capsule naît SUR le carré de la corbeille et s'étend jusqu'au rectangle de la ligne : ses quatre bords suivent
//     la même courbe, sans rebond (bord droit ancré : il ne bouge que de l'écart corbeille → bord de la ligne) ;
//   - le contenu du fichier se floute et s'éteint en ~3 images ; « Annuler » arrive à +90 ms, le message à +160 ms,
//     avec 8 px de glissement vers la gauche ;
//   - à l'annulation, la même courbe en sens inverse (un peu plus longue), la matière s'estompant en même temps ;
//   - au retrait définitif, la capsule s'estompe et se floute en ~100 ms pendant que la place se referme ;
//   - l'espace des lignes (arrivée, départ) suit un ressort qui dépasse d'environ 7 % puis se pose.
//
// Ces valeurs règlent l'ANIMATION. La période pendant laquelle « Annuler » est possible est un choix de produit
// (DELAI_ANNULATION_MS), indépendant de la vidéo.

/** Entre le clic et la première image animée, il y a toujours une image (rendu React, puis premier tick) ; dans la
 *  vidéo, la première image après le clic montre déjà 22 % du chemin. Les mouvements déclenchés par un geste partent
 *  donc avec une image d'avance (retard négatif de Motion) : la courbe est la même, la latence est rattrapée. */
export const RATTRAPAGE = 1 / 60;

/** Courbe de la capsule (ajustée sur ses quatre bords ; écart quadratique 1,5·10⁻⁴) : très vive au départ, posée à la
 *  fin — 95 % du chemin en ~140 ms, 99 % en ~220 ms. */
export const COURBE_CAPSULE = [0.23, 1, 0.32, 1] as const;
const EASE_STANDARD = [0.4, 0, 0.2, 1] as const;
const EASE_SORTIE = [0.33, 1, 0.68, 1] as const; // « ease-out cubic »
const EASE_DOUX = [0, 0, 0.58, 1] as const;

/** Toutes les durées et tous les retards en secondes (unités de Motion). */
export const SUPPRESSION = {
  /** Clic → capsule posée sur toute la ligne (19 images). */
  expansion: { duree: 0.317, ease: COURBE_CAPSULE },
  /** Annuler → capsule revenue sur la corbeille (22 images) ; la matière s'estompe en 250 ms pendant ce retour. */
  retraction: { duree: 0.367, ease: COURBE_CAPSULE, fondu: 0.25, easeFondu: EASE_SORTIE },
  /** Le fichier s'efface sous la matière qui avance : 3 à 4 images ; flou de 4 px. */
  contenuSortie: { duree: 0.09, flou: 4, ease: EASE_SORTIE },
  /** Le fichier revient après l'annulation : à +90 ms, en 283 ms, flou 4 → 0. */
  contenuRetour: { retard: 0.09, duree: 0.283, flou: 4, ease: EASE_STANDARD },
  /** « Annuler » : à +90 ms, en 283 ms, flou 4 → 0, échelle 0,96 → 1. */
  annuler: { retard: 0.09, duree: 0.283, flou: 4, echelle: 0.96, ease: EASE_STANDARD },
  /** Le message : à +160 ms, en 150 ms, flou 5 → 0, 8 px de glissement vers la gauche. */
  message: { retard: 0.16, duree: 0.15, flou: 5, decalage: 8, ease: EASE_DOUX },
  /** À l'annulation, message et bouton partent les premiers : 2 images. */
  contenuCapsuleSortie: { duree: 0.06, flou: 4 },
  /** Retrait définitif : la capsule s'estompe et se floute (6 images). */
  disparition: { duree: 0.1, flou: 6, ease: EASE_STANDARD },
  /** Nouvelle ligne : son contenu arrive flou, à +50 ms, en 160 ms, de 6 px plus haut. */
  arrivee: { retard: 0.05, duree: 0.16, flou: 5, decalage: -6, ease: EASE_DOUX },
} as const;

/** Espace d'une ligne qui arrive ou qui part (et donc hauteur de la carte, qui suit d'elle-même). Ajusté sur la hauteur
 *  de la carte aux trois événements de la vidéo : k = 240, c ≈ 20,5 (m = 1), ζ ≈ 0,66, dépassement ≈ 7 % (5 px sur
 *  75), posé en ~420 ms. Le brief proposait 280–360 / 28–36 ; la référence est un peu plus souple. Le dépassement d'une
 *  ligne qui part est rendu par une marge négative passagère (une hauteur ne peut pas descendre sous zéro). */
export const RESSORT_ESPACE = { type: "spring", stiffness: 240, damping: 20.5, mass: 1, restDelta: 0.5, restSpeed: 2 } as const;

/** Compteur : l'ancien nombre s'efface en 70 ms (flou 3 px), le nouveau arrive en 170 ms après un court creux. */
export const COMPTEUR = { sortie: 0.07, entree: 0.17, retard: 0.05, flou: 3 } as const;

/** Mouvement réduit : pas de morphose, pas de flou, des fondus courts ; la logique ne change pas. */
export const CALME = { fondu: 0.1, sortie: 0.1 } as const;

/** Période d'annulation d'une suppression réversible (choix de produit, 5 à 8 s conseillées par le brief). */
export const DELAI_ANNULATION_MS = 6000;
/** Une période suspendue (focus clavier dans la capsule) repart avec au moins ce temps. */
export const DELAI_REPRISE_MIN_MS = 1500;
