// Les pixels lumineux de la capsule de conversion (3.10.0), portés SANS FRAMEWORK depuis le site
// (web/src/ui/pilule/PixelActivity.tsx et motion.ts, docs/DESIGN.md § 0) : une grille 3 × 3 de carrés nets doublée d'une
// copie floutée (le halo). Ce module ne connaît que des MOTIFS et des TEINTES ; il ignore tout des conversions (le popup
// lui dit lequel jouer, d'après l'état RÉEL du travail : file d'attente, conversion, réception, prêt, échec, annulé).
// Mêmes règles que le site :
//   - chaque cellule poursuit l'intensité de l'image courante du motif avec une constante de temps (un fondu, jamais un
//     clignement) et un retard qui lui est propre : la grille ne change jamais d'un bloc ;
//   - une seule boucle requestAnimationFrame, qui se GARE dès que le motif est immobile (prêt, échec, annulé) ; hors de
//     l'écran ou onglet caché, rien ne tourne ; pas de temps mesuré, borné à 50 ms ;
//   - mouvement réduit : le motif se pose d'un coup, sans boucle ; l'information (couleur, forme) reste entière.
// Le bloc des motifs et des teintes est recopié tel quel du site (tests/unit/pixels.test.ts le compare).

/** Pixels (motion.ts du site) : une image de motif dure ~110 ms ; fondu de 70 ms ; retard propre jusqu'à 45 ms. */
export const PIXELS = { image: 0.11, tau: 0.07, retardMax: 0.045, flash: 0.12, accent: 0.24 } as const;

// ---- Copie conforme de PixelActivity.tsx (du site), de Motif à CELL --------------------------------------------------
export type Motif = "scan" | "flux" | "calcul" | "encodage" | "convergence" | "souffle" | "repere" | "valide" | "erreur" | "tiret";
export type Teinte = "cyan" | "ivoire" | "or-pale" | "or-clair" | "bleu" | "calcul" | "rouge" | "gris";

type Image9 = readonly number[]; // rangée par rangée : (0,0) (1,0) (2,0) / (0,1) … / … (2,2)
const I = (s: string): Image9 => s.split("").map((c) => (c === "#" ? 1 : c === "+" ? 0.55 : c === "-" ? 0.22 : 0));

/* Les motifs sont des propositions pour AETHRYON, pas ceux du composant d'origine (la vidéo ne permet pas de les lire).
   Notation : 9 caractères rangée par rangée, « # » allumé, « + » à moitié, « - » à peine, « . » éteint. */
const SERPENT = [0, 1, 2, 5, 4, 3, 6, 7, 8];
const MOTIFS: Record<Motif, { images: Image9[]; duree?: number; anime: boolean }> = {
  // analyse : une tête lumineuse et sa traîne parcourent la grille en serpentin, comme une lecture
  scan: { anime: true, images: SERPENT.map((_, k) => {
    const v = new Array<number>(9).fill(0);
    v[SERPENT[k]!] = 1;
    if (k > 0) v[SERPENT[k - 1]!] = 0.55;
    if (k > 1) v[SERPENT[k - 2]!] = 0.22;
    return v;
  }) },
  // récupération : des bandes diagonales qui descendent vers le bas à droite, un transfert
  flux: { anime: true, duree: 0.13, images: [0, 1, 2].map((k) => Array.from({ length: 9 }, (_, i) => [1, 0.45, 0.12][(Math.floor(i / 3) + (i % 3) - k + 30) % 3]!)) },
  // conversion : des configurations qui alternent (croix, coins, anneau, centre, côtés), un calcul
  calcul: { anime: true, images: [".#.###.#.", "#.#.#.#.#", "####.####", "....#....", ".#.#.#.#.", "#.#...#.#"].map(I) },
  // encodage : compact, puis ouvert, et retour
  encodage: { anime: true, images: ["....#....", ".+.+#+.+.", "+#+#+#+#+", "#+#+.+#+#", "#.#...#.#", "#+#+.+#+#", "+#+#+#+#+", ".+.+#+.+."].map(I) },
  // finalisation : plus lent, la lumière se resserre vers le centre
  convergence: { anime: true, duree: 0.17, images: ["#+#+-+#+#", "+#+#-#+#+", "-+-+#+-+-", ".-.-#-.-.", "-+-+#+-+-", ".-.-#-.-."].map(I) },
  // en attente : la grille entière respire, comme le bloc pêche de la référence (~1,4 s par souffle)
  souffle: { anime: true, duree: 0.24, images: ["---------", "+++++++++", "#########", "+++++++++", "---------", "........."].map(I) },
  // média détecté : un repère posé, immobile
  repere: { anime: false, images: [I(".+.+#+.+.")] },
  // fichier prêt : une coche lisible, « ..# / #.# / .#. »
  valide: { anime: false, images: [I("..##.#.#.")] },
  // échec : une croix fixe, sans clignoter
  erreur: { anime: false, images: [I("#.#.#.#.#")] },
  // annulée : un trait éteint
  tiret: { anime: false, images: [I("...+++...")] },
};

/** Teintes : [profonde, claire] sur une capsule sombre, et leur version pour une capsule claire (thème Ivory…), où une
 *  lumière pâle disparaîtrait : la teinte claire y devient une couleur franche. « calcul » alterne or, corail, violet. */
const TEINTES: Record<Teinte, { sombre: [string, string][]; clair: [string, string][] }> = {
  cyan: { sombre: [["#173f50", "#b4ecfb"]], clair: [["#d5e9ef", "#1f7f9e"]] },
  ivoire: { sombre: [["#3a372f", "#f4ead6"]], clair: [["#e4dccb", "#6f5a35"]] },
  "or-pale": { sombre: [["#3d3020", "#e8cfa0"]], clair: [["#ece0c6", "#8a6528"]] },
  "or-clair": { sombre: [["#4d3b1c", "#fbe3a8"]], clair: [["#efdfb8", "#9a6d1a"]] },
  bleu: { sombre: [["#14315c", "#a4cdff"]], clair: [["#d4e2f6", "#2457b8"]] },
  calcul: {
    sombre: [["#4d3a1b", "#f5cf86"], ["#53261f", "#ffb3a0"], ["#30244f", "#cdb8ff"]],
    clair: [["#efdfba", "#99681a"], ["#f2d5cd", "#b4442c"], ["#ddd3f1", "#5b3fb0"]],
  },
  rouge: { sombre: [["#42191c", "#e58a8d"]], clair: [["#f1d3d3", "#a8323a"]] },
  gris: { sombre: [["#2a2a2c", "#8f8b84"]], clair: [["#dedad2", "#77726a"]] },
};

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const melange = (a: string, b: string, t: number) => {
  const x = hex(a), y = hex(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i]! - v) * t)).join(",")})`;
};
/** Retard propre à chaque cellule, stable : un petit hachage de son rang. */
const RETARD = Array.from({ length: 9 }, (_, i) => (((i * 7919) % 97) / 97) * PIXELS.retardMax);

const CELL = 5, GAP = 1, TAILLE = 3 * CELL + 2 * GAP; // 17 unités : la grille tient dans 18 px CSS
// ---- Fin de la copie conforme --------------------------------------------------------------------------------------

export const MOTIFS_PIXELS: Readonly<Record<Motif, { images: Image9[]; duree?: number; anime: boolean }>> = MOTIFS;
export const TEINTES_PIXELS: Readonly<Record<Teinte, { sombre: [string, string][]; clair: [string, string][] }>> = TEINTES;

const NS = "http://www.w3.org/2000/svg";
let compteur = 0;

export interface Pixels {
  /** Le SVG (décoratif), 18 px CSS par défaut. */
  readonly el: SVGSVGElement;
  /** Joue un motif dans une teinte ; même motif et même teinte : rien ne recommence. */
  jouer(motif: Motif, teinte: Teinte, fond: "sombre" | "clair", calme: boolean): void;
  detruire(): void;
}

/** La grille de pixels lumineux (même géométrie que le site : cellules de 5, écart de 1, 17 unités pour 18 px). */
export function pixelsActivite(doc: Document = document, taille = 18): Pixels {
  const win = (doc.defaultView ?? window) as Window & typeof globalThis;
  const id = `px-halo-${++compteur}`;
  const el = doc.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ class: "px-activite", width: String(taille), height: String(taille), viewBox: `0 0 ${TAILLE} ${TAILLE}`, overflow: "visible", "aria-hidden": "true", focusable: "false" })) el.setAttribute(k, v);
  const defs = doc.createElementNS(NS, "defs");
  const filtre = doc.createElementNS(NS, "filter");
  for (const [k, v] of Object.entries({ id, x: "-100%", y: "-100%", width: "300%", height: "300%", "color-interpolation-filters": "sRGB" })) filtre.setAttribute(k, v);
  const flou = doc.createElementNS(NS, "feGaussianBlur");
  flou.setAttribute("stdDeviation", "2.5");
  filtre.append(flou);
  defs.append(filtre);
  const gHalo = doc.createElementNS(NS, "g");
  gHalo.setAttribute("filter", `url(#${id})`);
  const gNet = doc.createElementNS(NS, "g");
  gNet.setAttribute("shape-rendering", "crispEdges");
  const halos: SVGRectElement[] = [];
  const nettes: SVGRectElement[] = [];
  for (let i = 0; i < 9; i++) {
    const x = (i % 3) * (CELL + GAP), y = Math.floor(i / 3) * (CELL + GAP);
    const h = doc.createElementNS(NS, "rect");
    for (const [k, v] of Object.entries({ x: String(x - 0.5), y: String(y - 0.5), width: String(CELL + 1), height: String(CELL + 1), opacity: "0" })) h.setAttribute(k, v);
    const n = doc.createElementNS(NS, "rect");
    for (const [k, v] of Object.entries({ x: String(x), y: String(y), width: String(CELL), height: String(CELL), rx: "0.6", opacity: "0.18" })) n.setAttribute(k, v);
    halos.push(h);
    nettes.push(n);
  }
  gHalo.append(...halos);
  gNet.append(...nettes);
  el.append(defs, gHalo, gNet);

  // État de la boucle : intensités courantes, horloge du motif, accent de réussite.
  const e = { v: new Array<number>(9).fill(0), t: 0, flash: 0, accent: 0, raf: 0, vu: true };
  let cle = "";
  let arreter: (() => void) | null = null;

  const io = typeof win.IntersectionObserver === "function" ? new win.IntersectionObserver(([x]) => {
    e.vu = !!x?.isIntersecting;
    if (e.vu) reprendre?.();
  }) : null;
  io?.observe(el);
  let reprendre: (() => void) | null = null;
  const visible = () => { if (!doc.hidden) reprendre?.(); };
  doc.addEventListener("visibilitychange", visible);

  function jouer(motif: Motif, teinte: Teinte, fond: "sombre" | "clair", calme: boolean): void {
    const k = `${motif}|${teinte}|${fond}|${calme}`;
    if (k === cle) return;
    cle = k;
    arreter?.();
    const m = MOTIFS[motif];
    const pal = TEINTES[teinte][fond];
    el.dataset.motif = motif;
    // Changement d'étape : la grille s'allume d'un bloc un instant (comme dans la référence), puis le nouveau motif part.
    e.t = 0;
    e.flash = calme ? 0 : PIXELS.flash;
    e.accent = motif === "valide" && !calme ? PIXELS.accent : 0;
    const dessiner = () => {
      const k2 = pal.length > 1 ? Math.floor(e.t / 1.0) % pal.length : 0; // « calcul » : une teinte par seconde
      const [profonde, claire] = pal[k2]!;
      for (let i = 0; i < 9; i++) {
        const v = e.v[i]!;
        const c = melange(profonde, claire, v);
        // Une cellule éteinte reste visible (moins d'un cinquième) : le carré sombre de la référence.
        nettes[i]!.setAttribute("fill", c);
        nettes[i]!.setAttribute("opacity", String(0.18 + 0.82 * v));
        halos[i]!.setAttribute("fill", c);
        halos[i]!.setAttribute("opacity", String(Math.min(1, v * (1.1 + e.accent * 2.4))));
      }
    };
    const cible = (i: number) => {
      if (e.flash > 0) return 1;
      const d = m.duree ?? PIXELS.image;
      const n = m.images.length;
      const kk = m.anime ? Math.floor(Math.max(0, e.t - RETARD[i]!) / d) % n : 0;
      return m.images[kk]![i]!;
    };
    if (calme) {
      // Mouvement réduit : le motif se pose d'un coup, sans boucle.
      for (let i = 0; i < 9; i++) e.v[i] = m.images[0]![i]!;
      dessiner();
      reprendre = null;
      arreter = null;
      return;
    }
    let prev = 0;
    const pas = (now: number) => {
      const dt = prev ? Math.min(0.05, (now - prev) / 1000) : 0;
      prev = now;
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      e.accent = Math.max(0, e.accent - dt);
      const kf = 1 - Math.exp(-dt / PIXELS.tau); // fondu indépendant de la cadence d'affichage
      let ecart = 0;
      for (let i = 0; i < 9; i++) {
        const c = cible(i);
        e.v[i]! += (c - e.v[i]!) * kf;
        ecart = Math.max(ecart, Math.abs(c - e.v[i]!));
      }
      dessiner();
      // Motif immobile atteint, flash et accent finis : la boucle se gare.
      const fini = !m.anime && e.flash === 0 && e.accent === 0 && ecart < 0.004;
      e.raf = fini || !e.vu || doc.hidden || !el.isConnected ? 0 : win.requestAnimationFrame(pas);
      if (fini) reprendre = null;
    };
    reprendre = () => { if (!e.raf && e.vu && !doc.hidden && el.isConnected) { prev = 0; e.raf = win.requestAnimationFrame(pas); } };
    dessiner();
    e.raf = win.requestAnimationFrame(pas);
    arreter = () => { win.cancelAnimationFrame(e.raf); e.raf = 0; };
  }

  return {
    el,
    jouer,
    detruire() {
      arreter?.();
      reprendre = null;
      io?.disconnect();
      doc.removeEventListener("visibilitychange", visible);
    },
  };
}
