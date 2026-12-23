// La nuit de l'accueil, peinte point par point (sans bibliothèque, sans image) : ciel tramé, étoiles, lune, forêt de
// sapins, sol, neige en saison. Fonction PURE : mêmes entrées, mêmes points. Scene.tsx la pose à l'écran, un point du
// dessin valant un nombre entier de pixels.

export interface PaletteScene {
  ciel: string[]; etoile: string; etoileVive: string; lune: string; lune2: string; halo: string;
  loin: string; bois: string; boisClair: string; tronc: string; sol: string; fond: string; neige: string;
}
export interface OptionsScene {
  palette: PaletteScene;
  /** Neige sur les branches et le sol. */
  neige: boolean;
  /** Centre et rayon de la lune, en points. */
  lune: { x: number; y: number; r: number };
  /** Colonnes laissées libres (le champ et son contenu) : pas de grand sapin devant. */
  clairiere: [number, number];
  /** Petite fenêtre : une branche passe devant la lune, à tant de points du bas. */
  branche?: { bas: number; encre: string };
  graine?: number;
}

/** « #RRGGBB » → entier ABGR (ordre d'ImageData sur les PC). */
export const encre = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
};
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const seuil = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]!;

/** Générateur pseudo-aléatoire (mulberry32) : la scène est la même à chaque ouverture. */
export function hasard(graine: number): () => number {
  let g = graine | 0;
  return () => {
    g = (g + 0x6d2b79f5) | 0;
    let t = Math.imul(g ^ (g >>> 15), 1 | g);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Point = (x: number, y: number, v: number) => void;
const pose = (t: Uint32Array, w: number, h: number): Point => (x, y, v) => { if (x >= 0 && y >= 0 && x < w && y < h) t[y * w + x] = v; };

/** Un sapin : des étages en dents de scie, la neige au bout des branches. */
function sapin(pt: Point, cx: number, base: number, H: number, c: { bois: number; boisClair: number; tronc: number; neige: number }, neige: boolean): void {
  const etage = Math.max(3, Math.round(H / 4.6));
  for (let j = 0; j < H; j++) {
    const e = Math.floor(j / etage), k = j % etage;
    const demi = Math.floor(e * etage * 0.34 + k * 0.78);
    for (let dx = -demi; dx <= demi; dx++) {
      const bout = k >= etage - 2 && Math.abs(dx) >= demi - 1;
      pt(cx + dx, base - H + j, neige && (bout || (j < 3 && dx <= 0) || (k <= 1 && e > 0 && dx < -demi * 0.3)) ? c.neige : dx < -demi * 0.25 && ((dx + j) & 1) === 0 ? c.boisClair : c.bois);
    }
  }
  for (let j = 0; j < 2; j++) pt(cx, base + j, c.tronc);
}

export type PaletteFrise = Pick<PaletteScene, "loin" | "bois" | "boisClair" | "tronc" | "sol" | "neige">;
/** La lisière au bas des autres pages, sur fond transparent : une forêt lointaine, quelques sapins, le sol. */
export function peindreFrise(w: number, h: number, palette: PaletteFrise, neige: boolean, graine = 77): Uint32Array {
  const t = new Uint32Array(w * h), pt = pose(t, w, h), al = hasard(graine);
  const c = Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, encre(v)])) as Record<keyof PaletteFrise, number>;
  const sol = (x: number) => h - 4 - Math.round(1.6 * Math.sin(x / 47 + 2.1) + Math.sin(x / 19));
  for (let x = -2; x < w + 4; x += 3 + Math.floor(al() * 3)) {
    const H = 5 + Math.floor(al() * 6), base = sol(x) - 1;
    for (let j = 0; j < H; j++) for (let dx = -Math.floor(j / 2.6); dx <= Math.floor(j / 2.6); dx++) pt(x + dx, base - H + j, c.loin);
    for (let y = base; y < h; y++) for (let dx = -3; dx <= 3; dx++) pt(x + dx, y, c.loin);
  }
  // Des bouquets, pas une haie : la lisière s'ouvre et se referme.
  for (let x = 4; x < w; x += 6 + Math.floor(al() * 9)) {
    const bouquet = Math.sin(x / 38 + 0.6) + Math.sin(x / 91);
    if (bouquet < 0.1) continue;
    sapin(pt, x, sol(x) + 1, Math.round((h * 0.34 + h * 0.2 * bouquet) * (0.8 + al() * 0.35)), c, neige);
  }
  for (let x = 0; x < w; x++) for (let y = sol(x); y < h; y++) pt(x, y, y - sol(x) < (neige ? 2 : 1) ? (neige ? c.neige : c.sol) : c.loin);
  return t;
}

/** La branche où la chouette se pose : du bord droit jusqu'après la lune, droite sous ses pattes, avec des aiguilles. */
function brancher(pt: Point, w: number, y: number, bois: number, c: { bois: number; neige: number }, neige: boolean): void {
  const x0 = Math.round(w * 0.26);
  for (let x = x0; x < w; x++) {
    const k = (x - x0) / (w - x0), haut = y - Math.round(Math.max(0, k - 0.62) ** 2 * 60), e = k < 0.16 ? 1 : k < 0.66 ? 2 : 3;
    for (let j = 0; j < e; j++) pt(x, haut + j, bois);
    if (neige && k > 0.03 && (x * 7) % 11 > 2) pt(x, haut - 1, c.neige);
    if (x % 6 === 3) for (let j = 0; j < 4; j++) { pt(x - j - 1, haut + e + j, c.bois); if (j < 3) pt(x - j - 3, haut + e + j, c.bois); }
  }
}

export function peindre(w: number, h: number, o: OptionsScene): Uint32Array {
  const t = new Uint32Array(w * h);
  const al = hasard(o.graine ?? 1225);
  const p = o.palette;
  const c = { ...Object.fromEntries(Object.entries(p).filter(([k]) => k !== "ciel").map(([k, v]) => [k, encre(v as string)])), ciel: p.ciel.map(encre) } as unknown as Record<Exclude<keyof PaletteScene, "ciel">, number> & { ciel: number[] };
  const pt = pose(t, w, h);

  // Ciel : des bandes, tramées seulement là où elles se rejoignent.
  const n = c.ciel.length - 1;
  for (let y = 0; y < h; y++) {
    const v = Math.min(n - 0.001, (y / (h * 0.86)) * n), b = Math.floor(v), f = (v - b - 0.5) * 1.9 + 0.5;
    for (let x = 0; x < w; x++) t[y * w + x] = c.ciel[f > seuil(x, y) ? b + 1 : b]!;
  }
  // Étoiles
  const { x: lx, y: ly, r } = o.lune;
  for (let i = Math.round((w * h) / 520); i > 0; i--) {
    const x = Math.floor(al() * w), y = Math.floor(al() ** 1.5 * h * 0.72), sorte = al();
    if (Math.hypot(x - lx, y - ly) < r + 5) continue;
    if (o.branche && y < 14 && (x > w - 30 || x < 48)) continue; // le nom et les boutons de la petite fenêtre
    pt(x, y, sorte > 0.78 ? c.etoileVive : c.etoile);
    if (sorte > 0.965) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) pt(x + dx, y + dy, c.etoile);
  }
  // Lune : halo tramé, disque, cratères, bord bas ombré
  const crateres = [[-0.42, -0.3, 0.2], [0.3, 0.38, 0.17], [0.5, -0.18, 0.11], [-0.2, 0.5, 0.12], [0.1, -0.55, 0.1]] as const;
  for (let y = Math.floor(ly - r - 9); y <= ly + r + 9; y++) {
    for (let x = Math.floor(lx - r - 9); x <= lx + r + 9; x++) {
      const dx = x + 0.5 - lx, dy = y + 0.5 - ly, d = Math.hypot(dx, dy);
      if (d > r) { if (d < r + 9 && (1 - (d - r) / 9) * 0.62 > seuil(x, y)) pt(x, y, c.halo); continue; }
      const creux = crateres.some(([a, b, k]) => Math.hypot(dx / r - a, dy / r - b) < k);
      const ombre = (dx + dy) / r - 0.62;
      pt(x, y, creux || (ombre > 0 && ombre * 1.6 > seuil(x, y)) ? c.lune2 : c.lune);
    }
  }
  const sol = (x: number) => h - 7 - Math.round(2.4 * Math.sin(x / 41 + 0.9) + 1.4 * Math.sin(x / 17));

  // Forêt lointaine, sur toute la largeur
  for (let x = -2; x < w + 4; x += 3 + Math.floor(al() * 3)) {
    const H = 6 + Math.floor(al() * 7), base = sol(x) - 1 - Math.floor(al() * 2);
    for (let j = 0; j < H; j++) for (let dx = -Math.floor(j / 2.6); dx <= Math.floor(j / 2.6); dx++) pt(x + dx, base - H + j, c.loin);
    for (let y = base; y < h; y++) for (let dx = -3; dx <= 3; dx++) pt(x + dx, y, c.loin);
  }
  // Grands sapins : de part et d'autre de la clairière, plus hauts vers les bords
  const [g0, g1] = o.clairiere;
  const arbres: [number, number, number][] = [];
  for (let x = 3; x < w; x += 7 + Math.floor(al() * 7)) {
    if (x > g0 && x < g1) continue;
    const loin = x <= g0 ? (g0 - x) / Math.max(1, g0) : (x - g1) / Math.max(1, w - g1);
    arbres.push([x, sol(x) + 1 + Math.floor(al() * 2), Math.round((h * 0.2 + h * 0.34 * loin) * (0.8 + al() * 0.4))]);
  }
  for (const [x, b, H] of arbres.sort((a, b2) => a[1] - b2[1])) sapin(pt, x, b, H, c, o.neige);
  // Sol : une ligne claire, puis il se fond dans la page
  for (let x = 0; x < w; x++) {
    const y0 = sol(x);
    for (let y = y0; y < h; y++) {
      const k = y - y0;
      pt(x, y, k < (o.neige ? 2 : 1) ? (o.neige ? c.neige : c.sol) : k < 6 && (1 - k / 6) * (o.neige ? 0.8 : 0.55) > seuil(x, y) ? c.sol : c.fond);
    }
  }
  if (o.branche) brancher(pt, w, h - o.branche.bas, encre(o.branche.encre), c, o.neige);
  return t;
}
