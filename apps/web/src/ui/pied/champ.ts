// Champ de points du pied de page : le modèle, sans DOM (essais : web/tests/champ.test.ts). Le comportement reprend celui
// du footer de bencho.dev, observé et mesuré le 2026-10-29 ; le code est
// écrit pour AETHRYON, rien n'est recopié, et le relief est un autre dessin.
//
// Rien ne se déplace : chaque cellule d'une grille fixe est un point (au repos) ou un caractère (quand une intensité la
// touche). Trois sources d'intensité : le disque du survol, le sillage du geste (qui s'éteint seul) et les ondes des clics
// (un anneau qui s'élargit en ralentissant, puis s'efface). Tout est réglé en secondes, jamais en images : le rythme est
// le même à 30, 60 ou 120 images par seconde.

/** Réglages. Les valeurs de mouvement sont celles relevées sur la référence ; chaque commentaire dit ce qu'elles font. */
export const CHAMP = {
  /** Taille des caractères (px) ; la cellule en découle : 0,62 × 0,82 de la taille, soit 9,92 × 13,12 px. */
  police: 16,
  largeur: 0.62,
  hauteur: 0.82,
  /** Du plus léger au plus dense. Le niveau 1 (« . ») reste un point : un caractère n'apparaît qu'à partir de « : ». */
  rampe: " .:-=+*#%@",
  /** En dessous, une cellule reste un point (et ne scintille pas). */
  seuil: 0.04,
  /** Rayon du disque de survol et des tampons du sillage (px) ; un tampon tous les tiers de rayon le long d'un geste. */
  pinceau: 44,
  /** Intensité au centre du disque de survol, et celle qu'ajoute un tampon du sillage. */
  survol: 0.95,
  tampon: 0.5,
  /** Le survol s'allume et s'éteint avec une constante de temps de ~0,18 s (il reste 0,4 % de l'écart au bout d'1 s). */
  survolReste: 0.004,
  /** Le sillage s'éteint avec une constante de temps de 0,4 s ; sous 0,003, il est coupé. */
  sillageTau: 0.4,
  sillageCoupe: 0.003,
  /** Onde d'un clic : vit 2,2 s ; rayon de 8 à 328 px en sortie cubique (436 px/s au départ, 130 px/s à 1 s) ; anneau
   *  gaussien de 24 px (≈ 40 px à mi-hauteur), coupé à 2,5 épaisseurs ; amplitude 0,6, montée sur le premier sixième de
   *  sa vie (0,37 s), puis descente quadratique. Visible de ~0,1 s à ~1 s selon la densité du relief. */
  onde: { duree: 2.2, depart: 8, portee: 320, epaisseur: 24, coupe: 2.5, amplitude: 0.6, montee: 1 / 6 },
  /** Au plus tant d'ondes à la fois (les plus anciennes cèdent la place) : des clics en rafale restent bornés. */
  ondesMax: 16,
  /** Part de l'intensité qui suit le relief : les points denses réagissent plus que les points clairsemés. */
  relief: 0.45,
  /** Scintillement : un nouveau tirage toutes les 70 ms, ± 0,8 niveau, seulement là où c'est actif. */
  scintille: 0.07,
  ampleur: 1.6,
  /** Pas de temps maximal (s) : une image en retard ne fait jamais sauter l'onde. */
  pasMax: 0.05,
  /** Densité sous laquelle une cellule reste vide (le ciel). */
  vide: 0.06,
  /** Rayon d'un point au repos : 0,44 × la plus petite dimension de la cellule × √densité, 0,6 px au moins. */
  point: 0.44,
  pointMin: 0.6,
} as const;

const borne = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Ligne d'horizon du relief, en fraction de la hauteur depuis le haut (≈ 0,32 à 0,72) : deux longues houles et une ride. */
function horizon(x: number): number {
  return 0.52 + 0.12 * Math.sin(x * 0.0047 + 2.2) + 0.055 * Math.sin(x * 0.0123 - 0.6) + 0.025 * Math.sin(x * 0.031 + 1.1);
}

/** Densité du relief (0 à 1) au point (x, y) d'un champ de hauteur h : nulle au-dessus de l'horizon, pleine plus bas, avec
 *  un grain léger. `echelle` resserre le dessin sur un écran étroit (on voit le relief d'un champ de 1000 px, sans scale()). */
export function relief(x: number, y: number, h: number, echelle = 1): number {
  const X = x * echelle;
  const r = borne(0.5 + (y - h * horizon(X)) / (h * 0.36), 0, 1);
  return r ** 1.35 * (0.82 + 0.18 * Math.sin(X * 0.039 + y * 0.052 + 0.7));
}

/** Rayon de l'onde (px) à t secondes : sortie cubique, de 8 à 328 px en 2,2 s. */
export function rayonOnde(t: number): number {
  const o = CHAMP.onde, u = borne(t / o.duree, 0, 1);
  return o.depart + o.portee * (1 - (1 - u) ** 3);
}

/** Amplitude de l'onde à t secondes : montée linéaire jusqu'à 0,37 s, puis descente quadratique jusqu'à 0 à 2,2 s. */
export function amplitudeOnde(t: number): number {
  const o = CHAMP.onde, u = borne(t / o.duree, 0, 1);
  return o.amplitude * (1 - u) ** 2 * Math.min(1, u / o.montee);
}

/** Tirage reproductible dans [0, 1) pour (cellule, tirage) : le scintillement n'appelle jamais Math.random. */
export function tirage(i: number, k: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export interface Cellules {
  n: number; colonnes: number; rangees: number;
  /** Largeur et hauteur d'une cellule (px). */
  cl: number; ch: number;
  /** Centre de la première rangée (px) : les rangées descendent de `ch` en `ch`, la dernière affleure le bas. */
  y0: number;
  x: Float32Array; y: Float32Array; base: Float32Array;
}

/** Grille en quinconce (une rangée sur deux décalée d'une demi-cellule) qui couvre un champ de `l` × `h` px. */
export function grille(l: number, h: number): Cellules {
  const cl = CHAMP.police * CHAMP.largeur, ch = CHAMP.police * CHAMP.hauteur;
  const colonnes = Math.ceil(l / cl) + 1, rangees = Math.ceil(h / ch) + 1, n = colonnes * rangees;
  const y0 = h - (rangees - 0.5) * ch;
  const echelle = Math.max(1, 1000 / Math.max(1, l));
  const x = new Float32Array(n), y = new Float32Array(n), base = new Float32Array(n);
  for (let r = 0; r < rangees; r++) {
    const cy = y0 + r * ch;
    for (let c = 0; c < colonnes; c++) {
      const i = r * colonnes + c, cx = (c + (r & 1) * 0.5) * cl, b = relief(cx, cy, h, echelle);
      x[i] = cx; y[i] = cy; base[i] = b < CHAMP.vide ? 0 : b;
    }
  }
  return { n, colonnes, rangees, cl, ch, y0, x, y, base };
}

/** Une onde vue à l'instant du dessin : centre, rayon, amplitude. */
export interface OndeVue { x: number; y: number; r: number; a: number }

/** L'état du champ : grille, sillage, ondes, survol, tirage du scintillement. `avancer` le fait vivre ; `niveau` dit,
 *  pour une cellule, si elle reste un point (0) ou quel caractère de la rampe elle montre (2 à 9). */
export class Champ {
  c: Cellules;
  sillage: Float32Array;
  ondes: { x: number; y: number; t: number }[] = [];
  survol = { x: 0, y: 0, dedans: false, niveau: 0 };
  tirage = 0;
  private dernier: { x: number; y: number } | null = null;
  private horloge = 0;

  constructor(l: number, h: number) {
    this.c = grille(l, h);
    this.sillage = new Float32Array(this.c.n);
  }

  /** Nouvelles dimensions : nouvelle grille, sillage effacé ; les ondes en cours continuent. */
  redimensionner(l: number, h: number): void {
    this.c = grille(l, h);
    this.sillage = new Float32Array(this.c.n);
    this.dernier = null;
  }

  /** Le pointeur bouge : un tampon tous les tiers de rayon depuis la dernière position, pour qu'un geste rapide laisse
   *  un sillage continu ; le disque du survol suit le pointeur. */
  bouger(x: number, y: number): void {
    const d = this.dernier ?? { x, y };
    const pas = Math.max(1, Math.ceil(Math.hypot(x - d.x, y - d.y) / (CHAMP.pinceau / 3)));
    for (let k = 1; k <= pas; k++) this.tamponner(d.x + ((x - d.x) * k) / pas, d.y + ((y - d.y) * k) / pas);
    this.dernier = { x, y };
    this.survol.x = x;
    this.survol.y = y;
    this.survol.dedans = true;
  }

  /** Le pointeur quitte le champ : le disque s'éteint, le sillage finit de s'effacer. */
  sortir(): void {
    this.survol.dedans = false;
    this.dernier = null;
  }

  /** Un clic (ou un toucher) : une onde part de ce point. */
  toucher(x: number, y: number): void {
    this.ondes.push({ x, y, t: 0 });
    if (this.ondes.length > CHAMP.ondesMax) this.ondes.splice(0, this.ondes.length - CHAMP.ondesMax);
  }

  /** Avance de `dt` secondes (borné à 50 ms). Rend vrai tant qu'il reste quelque chose à animer. */
  avancer(dt: number): boolean {
    const p = borne(dt, 0, CHAMP.pasMax);
    const s = this.sillage, f = Math.exp(-p / CHAMP.sillageTau);
    let reste = false;
    for (let i = 0; i < s.length; i++) {
      const v = s[i]! * f;
      if (v === 0) continue;
      s[i] = v < CHAMP.sillageCoupe ? 0 : v;
      if (s[i]) reste = true;
    }
    for (const o of this.ondes) o.t += p;
    this.ondes = this.ondes.filter((o) => o.t < CHAMP.onde.duree);
    const cible = this.survol.dedans ? 1 : 0;
    this.survol.niveau += (cible - this.survol.niveau) * (1 - CHAMP.survolReste ** p);
    this.horloge += p;
    if (this.horloge > CHAMP.scintille) { this.horloge = 0; this.tirage++; }
    return reste || this.ondes.length > 0 || Math.abs(cible - this.survol.niveau) >= 0.004;
  }

  /** Rien ne peut montrer de caractère (aucune onde, aucun sillage, survol éteint) : le dessin se limite aux points. */
  calme(): boolean {
    return this.ondes.length === 0 && this.survol.niveau < 0.002 && !this.sillage.some((v) => v > 0);
  }

  /** Les ondes à l'instant présent (rayon et amplitude calculés une fois par image). */
  ondesVues(): OndeVue[] {
    return this.ondes.map((o) => ({ x: o.x, y: o.y, r: rayonOnde(o.t), a: amplitudeOnde(o.t) }));
  }

  /** Niveau de la cellule i : 0 (elle reste un point) ou l'indice de son caractère dans la rampe (2 à 9). */
  niveau(i: number, ondes: OndeVue[]): number {
    const c = this.c, b = c.base[i]!;
    if (b === 0) return 0;
    const x = c.x[i]!, y = c.y[i]!;
    let f = this.sillage[i]!;
    const sv = this.survol.niveau;
    if (sv > 0.002) {
      const q = ((x - this.survol.x) ** 2 + (y - this.survol.y) ** 2) / CHAMP.pinceau ** 2;
      if (q < 1) f = Math.max(f, CHAMP.survol * sv * (1 - q) * (1 - q));
    }
    for (const o of ondes) {
      const z = (Math.hypot(x - o.x, y - o.y) - o.r) / CHAMP.onde.epaisseur;
      if (z > -CHAMP.onde.coupe && z < CHAMP.onde.coupe) f += o.a * Math.exp(-z * z);
    }
    f *= 1 - CHAMP.relief + CHAMP.relief * b;
    if (f <= CHAMP.seuil) return 0;
    const max = CHAMP.rampe.length - 1;
    const v = Math.min(1, f) * max + 0.5 + (tirage(i, this.tirage) - 0.5) * CHAMP.ampleur * Math.min(1, f * 2);
    const n = Math.floor(borne(v, 1, max));
    return n >= 2 ? n : 0;
  }

  /** Tampon du sillage autour de (px, py) : seules les cellules à moins d'un rayon sont parcourues. */
  private tamponner(px: number, py: number): void {
    const c = this.c, R = CHAMP.pinceau, R2 = R * R;
    const r0 = Math.max(0, Math.floor((py - R - c.y0) / c.ch)), r1 = Math.min(c.rangees - 1, Math.ceil((py + R - c.y0) / c.ch));
    for (let r = r0; r <= r1; r++) {
      const dec = (r & 1) * 0.5;
      const c0 = Math.max(0, Math.floor((px - R) / c.cl - dec)), c1 = Math.min(c.colonnes - 1, Math.ceil((px + R) / c.cl - dec));
      for (let k = c0; k <= c1; k++) {
        const i = r * c.colonnes + k;
        const q = ((c.x[i]! - px) ** 2 + (c.y[i]! - py) ** 2) / R2;
        if (q < 1) this.sillage[i] = Math.min(1, this.sillage[i]! + CHAMP.tampon * (1 - q) * (1 - q));
      }
    }
  }
}
