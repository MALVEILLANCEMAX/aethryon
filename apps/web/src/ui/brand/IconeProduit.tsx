// Icônes des produits AETHRYON, « Pixel Atelier » (2026-11-17, demande du propriétaire : « une famille d'icônes créée
// spécifiquement pour Aethryon […] pixel art minimaliste et raffiné, formes lisibles à petite taille »). Elles remplacent
// les tuiles gravées (TuileProduit.tsx, gardée seulement pour l'essai de parité d'AETHRYON Desktop, qui a sa copie).
//
// Une grammaire : grille de 14 × 14 points, une silhouette pleine à la couleur du texte (le thème la donne : ivoire sur
// l'obsidienne, encre sur l'ivoire), et UN détail d'or, celui qui dit à quoi sert le produit. Pas de tuile, pas de relief :
// le pixel est la matière, comme la chouette. Aucune marque tierce (docs/MARQUES.md) : ni logo de navigateur, ni pomme,
// ni logo de Discord ou d'Adobe ; le nom reste écrit à côté.
//
// Netteté : une icône pixel ne s'agrandit que par nombres entiers. La taille demandée est arrondie au multiple de 14 le
// plus proche (26 → 28, 40 → 42, 72 → 70) : chaque point fait 2, 3 ou 5 px, jamais 2,86. Atelier et planches de
// comparaison faite hors du dépôt.
import { cn } from "../../lib/cn.ts";
import type { Produit } from "./TuileProduit.tsx";

// « # » la forme, « o » le détail d'or, « + » la demi-teinte, « . » vide.
/** Les produits, plus « aide » (la bouée du centre d'aide). */
export type SujetIcone = Produit | "aide";

const GRILLES: Record<SujetIcone, readonly string[]> = {
  // une pièce de puzzle ; l'or : le tenon de droite, celui qui s'emboîte (l'extension se branche au navigateur)
  extension: [
    "..............",
    ".....##.......",
    "....####......",
    "....####......",
    ".....##.......",
    ".#########....",
    ".#########....",
    ".#########.oo.",
    ".##########ooo",
    ".##########ooo",
    ".#########.oo.",
    ".#########....",
    ".#########....",
    ".#########....",
  ],
  // une timeline de montage à deux pistes ; l'or : la tête de lecture
  premiere: [
    "......ooo.....",
    ".......o......",
    ".......o......",
    ".####.#o####..",
    ".####.#o####..",
    ".####.#o####..",
    ".......o......",
    ".......o......",
    ".######o#.###.",
    ".######o#.###.",
    ".######o#.###.",
    ".......o......",
    ".......o......",
    "..............",
  ],
  // deux ondes sonores ; l'or : deux pointes qui se rejoignent, le silence se referme
  smartcut: [
    "..............",
    "..............",
    ".#..........#.",
    ".#..........#.",
    ".##........##.",
    "###.o....o.###",
    "###.oo..oo.###",
    "###.oo..oo.###",
    "###.o....o.###",
    ".##........##.",
    ".#..........#.",
    ".#..........#.",
    "..............",
    "..............",
  ],
  // un téléphone ; l'or : le fichier qui arrive (flèche), la photo en demi-teinte
  iphone: [
    "...########...",
    "..##########..",
    "..#........#..",
    "..#...oo...#..",
    "..#...oo...#..",
    "..#...oo...#..",
    "..#..oooo..#..",
    "..#...oo...#..",
    "..#........#..",
    "..#.++++++.#..",
    "..#........#..",
    "..##########..",
    "..####..####..",
    "...########...",
  ],
  // une bulle de conversation qui regarde : les yeux d'or de la chouette (le bot)
  discord: [
    "..............",
    "..##########..",
    ".############.",
    ".############.",
    ".###oo##oo###.",
    ".###oo##oo###.",
    ".############.",
    ".############.",
    "..##########..",
    "..###.........",
    "..##..........",
    "..#...........",
    "..............",
    "..............",
  ],
  // une boîte à outils ; l'or : le fermoir
  tools: [
    "..............",
    ".....####.....",
    ".....#..#.....",
    ".############.",
    ".############.",
    ".############.",
    "..............",
    ".#####oo#####.",
    ".#####oo#####.",
    ".############.",
    ".############.",
    ".############.",
    ".############.",
    "..............",
  ],
  // une fenêtre de navigateur ; l'or : le premier témoin
  web: [
    "..............",
    ".############.",
    ".#o#+#+######.",
    ".############.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".############.",
    "..............",
    "..............",
  ],
  // un écran d'ordinateur ; l'or : son pied
  desktop: [
    "..............",
    ".############.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".#..........#.",
    ".############.",
    "......oo......",
    "......oo......",
    "....######....",
    "..............",
    "..............",
  ],
  // une bouée ; l'or : ses quatre bandes (le centre d'aide)
  aide: [
    "..............",
    ".....oooo.....",
    "...##oooo##...",
    "..###....###..",
    "..##......##..",
    ".oo........oo.",
    ".oo........oo.",
    ".oo........oo.",
    ".oo........oo.",
    "..##......##..",
    "..###....###..",
    "...##oooo##...",
    ".....oooo.....",
    "..............",
  ],
};

type Bande = { x: number; y: number; w: number; t: "#" | "o" | "+" };
/** Rectangles fusionnés par rangée et par teinte (moins de nœuds). */
function bandes(g: readonly string[]): Bande[] {
  const r: Bande[] = [];
  g.forEach((ligne, y) => {
    let x = 0;
    while (x < ligne.length) {
      const c = ligne[x]!;
      if (c === ".") { x++; continue; }
      let w = 1;
      while (ligne[x + w] === c) w++;
      r.push({ x, y, w, t: c as Bande["t"] });
      x += w;
    }
  });
  return r;
}
const BANDES = Object.fromEntries(Object.entries(GRILLES).map(([k, g]) => [k, bandes(g)])) as Record<SujetIcone, Bande[]>;

/** Taille rendue : le multiple de 14 le plus proche de la taille demandée (au moins 14). */
export const tailleNette = (size: number) => 14 * Math.max(1, Math.round(size / 14));

export function IconeProduit({ produit, size = 42, label, className }: { produit: SujetIcone; size?: number; label?: string; className?: string }) {
  const t = tailleNette(size);
  return (
    <svg viewBox="0 0 14 14" width={t} height={t} shapeRendering="crispEdges" className={cn("icone-produit", className)} data-icone={produit}
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      {BANDES[produit].map((b) => (
        <rect key={`${b.x}-${b.y}`} x={b.x} y={b.y} width={b.w} height={1} className={b.t === "o" ? "ip-or" : b.t === "+" ? "ip-demi" : "ip-forme"} />
      ))}
    </svg>
  );
}
