// La silhouette de la capsule : UN seul chemin SVG qui sort du bord de l'ancrage (le bas du champ de lien), avec deux
// raccords concaves, deux flancs, deux larges coins arrondis et une base. Elle ne connaît ni les formats ni les jobs :
// seulement une largeur et une hauteur (des MotionValues animées par la capsule) et la largeur de son ancrage.
import { motion, useTransform, type MotionValue } from "motion/react";
import { FORME } from "./motion.ts";

/** Recouvrement vers le haut, dans l'ancrage : le chemin passe SUR le liseré du champ entre les deux raccords, si bien
 *  que champ et capsule ne font qu'une matière (1 px de liseré + un quart de pixel contre la couture d'anticrénelage). */
const RECOUVRE = 1.25;

/** Rayons effectifs : quand la capsule est encore petite (naissance, retrait), les raccords et les coins rétrécissent
 *  avec elle — un raccord plus grand que la moitié de la hauteur croiserait le coin du bas et retournerait le chemin. */
function rayons(w: number, h: number) {
  const s = Math.max(0, Math.min(FORME.epaule, h * 0.5, w * 0.25));
  const r = Math.max(0, Math.min(FORME.coin, h - s, w * 0.5));
  return { s, r };
}

/* ── le calcul des raccords ────────────────────────────────────────────────────────────────────────────────────────
   Origine : le bord bas de l'ancrage (y = 0), axe y vers le bas. L = cx − w/2, R = cx + w/2, H = h.
   Un raccord concave relie l'horizontale de l'ancrage (y = 0) au flanc vertical (x = L) : c'est un quart de cercle de
   rayon s CENTRÉ HORS de la forme, en (L − s, s). Il part tangent à l'horizontale en (L − s, 0) et arrive tangent au
   flanc en (L, s) : aucun angle, aucun pixel de fond à la jonction. Les coins du bas sont des quarts de cercle convexes
   de rayon r centrés DANS la forme, en (L + r, H − r) et (R − r, H − r).
   Drapeaux d'arc SVG : un raccord se parcourt dans le sens inverse des coins (sweep 0 contre 1), parce que sa courbure
   est opposée — c'est ce qui le rend concave. */
export function cheminCorps(cx: number, w: number, h: number): string {
  if (w <= 0.5 || h <= 0.5) return "";
  const { s, r } = rayons(w, h);
  const L = cx - w / 2, R = cx + w / 2, H = h;
  return [
    `M${L - s} ${-RECOUVRE}`, `H${R + s}`, `V0`,
    `A${s} ${s} 0 0 0 ${R} ${s}`,           // raccord droit, concave
    `V${H - r}`, `A${r} ${r} 0 0 1 ${R - r} ${H}`, // coin bas droit
    `H${L + r}`, `A${r} ${r} 0 0 1 ${L} ${H - r}`, // coin bas gauche
    `V${s}`, `A${s} ${s} 0 0 0 ${L - s} 0`, // raccord gauche, concave
    "Z",
  ].join(" ");
}

/** Le liseré qui prolonge celui du champ. Tracé un demi-pixel À L'INTÉRIEUR de la matière, comme une bordure CSS : il
 *  commence exactement sur la ligne du liseré du champ (y = −0,5, son milieu), donc la jonction ne fait pas de marche.
 *  Le décalage d'un demi-pixel agrandit les raccords (centre identique, rayon s + 0,5) et réduit les coins (r − 0,5). */
export function cheminContour(cx: number, w: number, h: number): string {
  if (w <= 1 || h <= 1) return "";
  const { s, r } = rayons(w, h);
  const L = cx - w / 2, R = cx + w / 2, H = h;
  const ri = Math.max(0, r - 0.5), se = s + 0.5;
  return [
    `M${L - s} -0.5`, `A${se} ${se} 0 0 1 ${L + 0.5} ${s}`,
    `V${H - r}`, `A${ri} ${ri} 0 0 0 ${L + r} ${H - 0.5}`,
    `H${R - r}`, `A${ri} ${ri} 0 0 0 ${R - 0.5} ${H - r}`,
    `V${s}`, `A${se} ${se} 0 0 1 ${R + s} -0.5`,
  ].join(" ");
}

/**
 * La forme, dessinée sur toute la largeur de l'ancrage (le centre reste fixe : seuls les bords bougent, d'autant à
 * gauche qu'à droite). Le chemin est recalculé à partir des MotionValues à chaque image d'un mouvement, sans rendu React ;
 * immobile, il ne coûte rien. L'ombre suit la silhouette réelle (drop-shadow lit l'alpha du dessin) : aucun rectangle
 * invisible ne se trahit autour.
 */
export function PillShape({ largeurAncrage, w, h }: { largeurAncrage: number; w: MotionValue<number>; h: MotionValue<number> }) {
  const cx = largeurAncrage / 2;
  const corps = useTransform(() => cheminCorps(cx, w.get(), h.get()));
  const contour = useTransform(() => cheminContour(cx, w.get(), h.get()));
  return (
    <svg className="cp-forme" width={largeurAncrage} height={FORME.depliee + FORME.hauteur + 40} overflow="visible" aria-hidden="true" focusable="false">
      <motion.path className="cp-forme-matiere" d={corps} />
      <motion.path className="cp-forme-lisere" d={contour} />
    </svg>
  );
}
