// Constantes de mouvement de la capsule de conversion (ConversionPill). Mesurées sur la référence agent-pill.mp4 fournie
// par le propriétaire (2026-10-29), image par image à 60 i/s :
//   - la largeur suit le texte en 150 à 200 ms, sans jamais dépasser sa cible, et reste centrée (les deux bords bougent
//     d'autant) ; la hauteur, elle, ne change jamais ;
//   - les textes se croisent SUR PLACE en ~100 ms : l'ancien reste où il était et la forme qui se resserre le coupe ;
//   - la grille de pixels change de motif toutes les ~100 à 130 ms, chaque cellule à son rythme ; aux changements
//     d'étape, la grille entière s'allume d'un coup puis repart dans la nouvelle couleur.

/** Ressort de la géométrie (largeur, hauteur). Le brief proposait 280–360 / 28–36 comme point de départ ; la vidéo est
 *  plus vive : ω = √(k/m) = 26,8 rad/s, et un amortissement au critique (2·√(k·m) = 53,7) donne 95 % du chemin en
 *  ~175 ms, sans rebond de la matière (relevé sur la pile d'essai : 0 px de dépassement, centre immobile). Motion
 *  reprend toujours depuis la position ET la vitesse courantes : une nouvelle cible pendant un mouvement ne fait
 *  jamais revenir la forme en arrière avant de repartir. */
export const RESSORT_FORME = { type: "spring", stiffness: 720, damping: 54, mass: 1 } as const;

/** Naissance et retrait : un peu plus lents (~380 ms), pour qu'on voie un volume prendre forme, pas une boîte tomber.
 *  ω = 17,3 rad/s ; 2·√300 = 34,6 → amortissement 35 : toujours sans dépassement. */
export const RESSORT_NAISSANCE = { type: "spring", stiffness: 300, damping: 35, mass: 1 } as const;

/** Textes : l'ancien s'en va en 140 ms (−4 px), le nouveau arrive en 220 ms (+6 px → 0), flou d'au plus 1,5 px PENDANT
 *  le passage seulement (au repos, aucun filtre sur le texte). */
export const TEXTE = { sortie: 0.14, entree: 0.22, monte: 6, descend: -4, flou: 1.5 } as const;

/** Pixels : une image de motif dure ~110 ms ; chaque cellule rejoint sa cible avec une constante de temps de 70 ms
 *  (un fondu, pas un clignement) ; chaque cellule a son propre retard, jusqu'à 45 ms, pour que la grille ne change
 *  jamais d'un bloc (ce qui ferait un GIF basse résolution). */
export const PIXELS = { image: 0.11, tau: 0.07, retardMax: 0.045, flash: 0.12, accent: 0.24 } as const;

/** Géométrie au repos, en px CSS, d'après la vidéo (884 px de large, ~2,2 px par px CSS) : capsule de 74 px sous la
 *  bande, raccords concaves de ~15 px, coins du bas de ~23 px ; texte de contexte 13 px, statut 17 px. */
export const FORME = { hauteur: 74, epaule: 15, coin: 23, marge: 22, margeEtroite: 16, min: 216, depliee: 150 } as const;
