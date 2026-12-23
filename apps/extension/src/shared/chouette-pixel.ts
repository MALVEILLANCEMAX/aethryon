// La chouette pixel d'AETHRYON dans l'extension (3.10.0, demande du propriétaire du 2026-10-29 : « que la mascotte pixel
// art et le thème du site soient aussi dans l'extension »). Portage SANS FRAMEWORK de la chouette du site
// (web/src/landing/accueil/ChouettePixel.tsx, docs/DESIGN.md § 0) : 20 × 20 points d'après la chouette maître, MÊMES
// dessins (le bloc des données et des tracés ci-dessous est recopié tel quel ; tests/unit/chouette-pixel.test.ts échoue
// s'il s'écarte de celui du site), MÊMES règles :
//   - onze émotions (neutre, curieuse, contente, joie, surprise, réfléchit, concentrée, triste, perplexe, clin d'œil,
//     endormie), choisies par la page d'après ce qui se passe VRAIMENT (jamais par une minuterie qui simule) ;
//   - vivante : ses yeux suivent la souris, elle cligne, sourit au survol, réagit quand on la touche, s'endort après
//     45 s sans geste et se réveille en sursaut ;
//   - tout bouge par sauts d'un point, en courtes séquences JS (aucune animation CSS), seulement à l'écran et onglet
//     visible ; en mouvement réduit (thème Égide « réduite » ou « aucune », ou réglage du système), l'émotion reste
//     lisible (yeux, bulle) mais rien ne bouge.
// Une précision propre à l'extension (« rien ne tourne sans fin au repos ») : le sommeil joue quelques souffles, puis la
// chouette se pose (les trois « z », tête immobile) ; endormie, plus aucune minuterie ne tourne jusqu'au premier geste.
// Rendu : un SVG net (crispEdges), couleurs fixes comme une icône, décoratif (aria-hidden) ; aucun innerHTML.

export type Humeur = "neutre" | "curieuse" | "contente" | "joie" | "surprise" | "reflechit" | "concentree" | "triste" | "perplexe" | "clin" | "endormie";

// ---- Données et tracés : copie conforme de ChouettePixel.tsx (du site), de COULEURS à etincelles() ------------------
const COULEURS: Record<string, string> = {
  C: "#dcc59f", c: "#b8996b", I: "#f4eee3", M: "#e5d6bb", E: "#141210", W: "#ffffff", O: "#d4ab68", D: "#8d6a39",
  B: "#a7895d", b: "#7c6342", G: "#c9a35f", w: "#8a6f4a", v: "#6b5537", k: "#4a3b2a",
  R: "#e9a497", T: "#8fc4ea", H: "#e47f86", Y: "#f3dc9c", // joues, larme, cœur, étincelle
};
// Moitié gauche (colonnes 0 à 9) ; la droite est son miroir, puis le bec est posé à part. Les yeux (E, W) sont redessinés
// selon l'émotion : sous eux, la face.
const GAUCHE = [
  "..C.......",
  "..CC......",
  "..CcC.....",
  "..CccCCCCC",
  ".CCCCCCCCC",
  ".CCIIIIICC",
  ".CIIIIIIIC",
  "CIIIEEEIIC",
  "CIIEEWEEIC",
  "CIIIEEEEIO",
  "CIIIIIIIIO",
  ".CMMMMMMMD",
  "..CMMMMMMM",
  "...CBBBBBB",
  "...BBBMMMM",
  "...BBMMMMM",
  "...BBBMMMM",
  "....BBBMMM",
  ".....BBBBB",
  "......GG..",
];
// Ailes (calques animés) : points de l'aile gauche, [x, y, couleur] ; la droite en miroir.
const AILE: Px[] = [
  [2, 13, "w"], [1, 14, "w"], [2, 14, "v"], [1, 15, "w"], [2, 15, "v"], [1, 16, "w"], [2, 16, "w"], [2, 17, "v"], [3, 17, "w"], [3, 18, "v"],
];
type Px = [number, number, string];

// Yeux : 5 × 4 points (rangées 6 à 9), œil gauche ; le droit est son miroir. E noir, W reflet, k paupière.
const YEUX = {
  ouvert: [".....", ".EEE.", "EEWEE", ".EEEE"],
  ferme: [".....", ".....", "kkkkk", "....."],
  rieur: [".....", ".EEE.", "E...E", "....."],
  rond: [".EEE.", "EWWEE", "EEEEE", ".EEE."],
  trait: [".....", ".....", "EEEEE", "....."],
  dort: [".....", ".....", "E...E", ".EEE."],
  triste: [".....", "..EEE", ".EEWE", "EEEE."], // coin extérieur tombant
  decide: [".....", "EEE..", "EEWEE", ".EEEE"], // coin intérieur baissé
} as const;
type Oeil = keyof typeof YEUX;
type Bulle = "!" | "?" | "…" | "z" | "♥";
type Spec = {
  g: Oeil; d?: Oeil; regard?: [number, number]; sourcils?: "triste" | "fronce"; joues?: boolean; bulle?: Bulle;
  etincelles?: boolean; larme?: boolean; tete?: "hoche" | "respire" | [number, number]; cligne?: boolean;
};
const HUMEURS: Record<Humeur, Spec> = {
  neutre: { g: "ouvert", cligne: true },
  curieuse: { g: "ouvert", regard: [-1, 1], cligne: true },
  contente: { g: "rieur" },
  joie: { g: "rieur", joues: true, bulle: "♥", etincelles: true },
  surprise: { g: "rond", bulle: "!" },
  reflechit: { g: "ouvert", regard: [1, -1], bulle: "…", cligne: true },
  concentree: { g: "decide", sourcils: "fronce", bulle: "…", tete: "hoche" },
  triste: { g: "triste", regard: [0, 1], sourcils: "triste", larme: true, cligne: true },
  perplexe: { g: "trait", d: "rond", bulle: "?", tete: [1, 0] },
  clin: { g: "rieur", d: "ouvert", joues: true },
  endormie: { g: "dort", bulle: "z", tete: "respire" },
};
// Cadence des images (ms) et nombre d'images pour les émotions animées ; les autres sont immobiles entre deux gestes.
const CADENCE: Partial<Record<Humeur, [number, number]>> = {
  joie: [200, 10], triste: [260, 16], reflechit: [320, Infinity], concentree: [320, Infinity], endormie: [650, Infinity],
};
const SOURCILS: Record<"triste" | "fronce", [number, number][]> = {
  triste: [[3, 6], [4, 6], [5, 6], [6, 5], [7, 5]],
  fronce: [[3, 5], [4, 5], [5, 6], [6, 6], [7, 6]],
};
const ETINCELLES: [number, number][] = [[-4, 5], [24, 9], [-3, 14], [22, 15]];
const REACTIONS: Humeur[] = ["joie", "clin", "surprise", "contente"];

function sprite() {
  const tete: Px[] = [], corps: Px[] = [];
  GAUCHE.forEach((ligne, y) => {
    for (let x = 0; x < 10; x++) {
      const k = ligne[x]!;
      if (k === ".") continue;
      for (const xx of [x, 19 - x]) {
        let col = k === "E" || k === "W" ? "I" : k;
        if (xx === 10 && (y === 9 || y === 10)) col = "D"; // bec : clair à gauche, sombre à droite
        (y <= 12 ? tete : corps).push([xx, y, col]);
      }
    }
  });
  return { tete, corps };
}

function oeil(o: Oeil, x0: number, miroir: boolean): Px[] {
  const px: Px[] = [];
  YEUX[o].forEach((r, j) => { for (let i = 0; i < 5; i++) { const k = r[miroir ? 4 - i : i]!; if (k !== ".") px.push([x0 + i, 6 + j, k]); } });
  return px;
}
const miroir = (px: [number, number][], c: string): Px[] => px.flatMap(([x, y]) => [[x, y, c], [19 - x, y, c]] as Px[]);

function glyphe(motif: string[], x0: number, y0: number, c: string): Px[] {
  const px: Px[] = [];
  motif.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === "X") px.push([x0 + i, y0 + j, c]); });
  return px;
}
/** Une ombre d'un point en bas à droite : la bulle se lit sur fond clair comme sur fond sombre. */
function ombre(px: Px[]): Px[] {
  const pris = new Set(px.map(([x, y]) => `${x},${y}`));
  return [...px.map(([x, y]) => [x + 1, y + 1, "D"] as Px).filter(([x, y]) => !pris.has(`${x},${y}`)), ...px];
}
// Bulles à droite de la tête (au-dessus, il y a la phrase de l'accueil).
function bulle(b: Bulle, f: number, calme: boolean): Px[] {
  switch (b) {
    case "!": return ombre(glyphe(["X", "X", "X", ".", "X"], 21, -2, "O"));
    case "?": return ombre(glyphe(["XXX", "..X", ".X.", "...", ".X."], 21, -2, "O"));
    case "♥": return ombre(glyphe([".X.X.", "XXXXX", "XXXXX", ".XXX.", "..X.."], 21, -3, "H"));
    case "…": return ombre(([[21, 3, "O"], [23, 1, "O"], [25, -1, "O"]] as Px[]).slice(0, calme ? 3 : 1 + (f % 3)));
    case "z": {
      const z = [glyphe(["XXX", ".X.", "X..", "XXX"], 21, 1, "C"), glyphe(["XXX", ".X.", "X..", "XXX"], 24, -4, "C"), glyphe(["XXXX", "..X.", ".X..", "X...", "XXXX"], 28, -10, "C")];
      return ombre(z.slice(0, calme ? 3 : 1 + (f % 3)).flat());
    }
  }
}
/** Chacune scintille à son tour (croix, puis un point) : neuf images, puis plus rien. */
function etincelles(f: number): Px[] {
  const px: Px[] = [];
  ETINCELLES.forEach(([x, y], i) => {
    const t = f - i * 2;
    if (t === 0 || t === 1) px.push([x, y - 1, "Y"], [x - 1, y, "Y"], [x, y, "W"], [x + 1, y, "Y"], [x, y + 1, "Y"]);
    else if (t === 2) px.push([x, y, "Y"]);
  });
  return px;
}
// ---- Fin de la copie conforme --------------------------------------------------------------------------------------

/** Les émotions (ordre du site). */
export const HUMEURS_LISTE = Object.keys(HUMEURS) as Humeur[];
export const COULEURS_CHOUETTE: Readonly<Record<string, string>> = COULEURS;

/** Rectangles fusionnés par rangée et par couleur (moins de nœuds), comme Rects du site. Tri stable : à position égale,
 *  le point d'un calque posé plus tard reste après celui du dessous (même ordre de peinture). */
export function fusion(px: Px[]): { x: number; y: number; w: number; c: string }[] {
  const runs: { x: number; y: number; w: number; c: string }[] = [];
  const tri = [...px].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const [x, y, c] of tri) {
    const last = runs[runs.length - 1];
    if (last && last.y === y && last.c === c && last.x + last.w === x) last.w++;
    else runs.push({ x, y, w: 1, c });
  }
  return runs;
}

/** Ce qui décide du dessin à un instant (l'état du composant du site). */
export interface Instant {
  /** Émotion demandée par la page. */
  humeur: Humeur;
  /** Réaction passagère (toucher, réveil). */
  reaction: Humeur | null;
  dort: boolean;
  survol: boolean;
  cligne: boolean;
  /** Saut : décalage vertical du corps (−3 à 0). */
  haut: number;
  /** Battement : ailes levées. */
  aile: number;
  /** Regard qui suit le pointeur, et coup d'œil de côté. */
  suivi: [number, number];
  coup: [number, number] | null;
  /** Image des émotions animées. */
  f: number;
  calme: boolean;
  /** Extension : le sommeil a fini ses souffles, la chouette est posée (comme en mouvement réduit). */
  pose?: boolean;
}

/** Émotion montrée : réaction, sinon sommeil, sinon sourire au survol d'une chouette au repos, sinon celle de la page. */
export function effectiveDe(i: Pick<Instant, "humeur" | "reaction" | "dort" | "survol">): Humeur {
  return i.reaction ?? (i.dort ? "endormie" : i.survol && (i.humeur === "neutre" || i.humeur === "curieuse") ? "contente" : i.humeur);
}

const BASE = sprite();
const AILE_D = AILE.map(([x, y, c]) => [19 - x, y, c] as Px);
const bouge = (px: Px[], dx: number, dy: number): Px[] => (dx || dy ? px.map(([x, y, c]) => [x + dx, y + dy, c] as Px) : px);

/** Tous les points de l'instant, dans l'ordre de peinture du site (ailes, corps, tête, joues, yeux, sourcils, larme,
 *  bulle, puis étincelles), décalages appliqués : le même dessin que le composant React, aplati. */
export function points(i: Instant): Px[] {
  const effective = effectiveDe(i);
  const spec = HUMEURS[effective];
  const calm = i.calme;
  const fige = calm || !!i.pose;
  const f = i.f;
  const fermes = i.cligne && !!spec.cligne;
  const regard = spec.regard ?? (effective === "neutre" ? i.coup ?? i.suivi : [0, 0]);
  const tete: [number, number] = Array.isArray(spec.tete) ? spec.tete
    : spec.tete === "hoche" && !fige ? [0, f % 4 === 2 ? 1 : 0]
    : spec.tete === "respire" && !fige ? [0, f % 4 >= 2 ? 1 : 0]
    : [0, 0];
  const yeux = [...oeil(fermes ? "ferme" : spec.g, 3, false), ...oeil(fermes ? "ferme" : spec.d ?? spec.g, 12, true)];
  // Larme : une goutte de deux points qui tombe le long de la joue, deux fois.
  const larme = spec.larme && (calm ? [[2, 10, "T"], [2, 11, "T"]] as Px[] : f < 16 && f % 8 < 3 ? [[2, 10 + (f % 8), "T"], [2, 11 + (f % 8), "T"]] as Px[] : null);
  const h = i.haut;
  const [tx, ty] = tete;
  const out: Px[] = [
    ...bouge(AILE, i.aile ? -1 : 0, h + (i.aile ? -2 : 0)),
    ...bouge(AILE_D, i.aile ? 1 : 0, h + (i.aile ? -2 : 0)),
    ...bouge(BASE.corps, 0, h),
    ...bouge(BASE.tete, tx, h + ty),
    ...(spec.joues ? bouge(miroir([[2, 10], [3, 10]], "R"), tx, h + ty) : []),
    ...bouge(yeux, tx + regard[0], h + ty + regard[1]),
    ...(spec.sourcils ? bouge(miroir(SOURCILS[spec.sourcils], "v"), tx, h + ty) : []),
    ...(larme ? bouge(larme, tx, h + ty) : []),
    ...(spec.bulle ? bouge(bulle(spec.bulle, f, fige), 0, h) : []),
    ...(spec.etincelles && !calm ? etincelles(f) : []),
  ];
  return out;
}

// ---- Le composant sans framework ----------------------------------------------------------------------------------

const NS = "http://www.w3.org/2000/svg";
/** Images du sommeil avant de se poser (≈ 8 s : quatre « z » montent, trois souffles), propre à l'extension. */
const SOMMEIL_IMAGES = 12;
const GESTES = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

/** Mouvement réduit ? Le jeton Égide --eg-move du document (0 : thème « réduite » ou « aucune », ou réglage du
 *  système sans choix explicite), sinon le réglage du système. */
export function calmeDe(doc: Document): boolean {
  try {
    const v = doc.defaultView?.getComputedStyle(doc.documentElement).getPropertyValue("--eg-move").trim();
    if (v) return parseFloat(v) === 0;
  } catch { /* pas de styles calculés : le réglage du système */ }
  return doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export interface OptionsChouette {
  doc?: Document;
  humeur?: Humeur;
  /** Côté en px (un multiple de 20 garde des points nets : 40 = 2 px par point, 60 = 3). */
  taille?: number;
  /** Yeux qui suivent le pointeur, survol, toucher, sommeil ; faux pour une image figée. */
  vivante?: boolean;
  className?: string;
  /** Mouvement réduit ? (par défaut : calmeDe(doc), relu par relire()). */
  calme?: () => boolean;
}

export interface ChouettePixel {
  readonly el: HTMLSpanElement;
  /** Émotion montrée en ce moment (réaction, sommeil, survol compris). */
  readonly effective: Humeur;
  /** Émotion demandée par la page, d'après un état RÉEL ; une nouvelle émotion efface le sommeil et les réactions. */
  humeur(h: Humeur): void;
  /** Un saut et quelques battements d'ailes (un lien arrive, le fichier est prêt) ; rien en mouvement réduit. */
  sauter(): void;
  taille(px: number): void;
  /** Le mouvement permis a peut-être changé (thème, système) : relu, et tout repart en conséquence. */
  relire(): void;
  detruire(): void;
}

export function chouettePixel(o: OptionsChouette = {}): ChouettePixel {
  const doc = o.doc ?? document;
  const win = (doc.defaultView ?? window) as Window & typeof globalThis;
  const vivante = o.vivante !== false;
  const lireCalme = o.calme ?? (() => calmeDe(doc));
  const el = doc.createElement("span");
  el.className = ["px-chouette", o.className].filter(Boolean).join(" ");
  el.setAttribute("aria-hidden", "true");
  const svg = doc.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 20 20", "shape-rendering": "crispEdges", focusable: "false", overflow: "visible" })) svg.setAttribute(k, v);
  el.append(svg);

  const s: Instant = {
    humeur: o.humeur ?? "neutre", reaction: null, dort: false, survol: false, cligne: false, haut: 0, aile: 0,
    suivi: [0, 0], coup: null, f: 0, calme: lireCalme(), pose: false,
  };
  let montree: Humeur = effectiveDe(s);
  let vu = true;
  let fini = false;
  const visible = () => vu && el.isConnected && !doc.hidden;

  // ---- dessin ----
  let signe = "";
  const rendre = () => {
    if (fini) return;
    const runs = fusion(points(s));
    const cle = runs.map((r) => `${r.x},${r.y},${r.w},${r.c}`).join(";");
    el.dataset.humeur = montree;
    if (cle === signe) return; // rien de visible n'a changé
    signe = cle;
    svg.replaceChildren(...runs.map((r) => {
      const rect = doc.createElementNS(NS, "rect");
      rect.setAttribute("x", String(r.x));
      rect.setAttribute("y", String(r.y));
      rect.setAttribute("width", String(r.w));
      rect.setAttribute("height", "1");
      rect.setAttribute("fill", COULEURS[r.c] ?? "#000");
      return rect;
    }));
  };

  // ---- minuteries des courtes séquences, toutes annulées à la destruction ----
  const minuteries = new Set<number>();
  const apres = (fn: () => void, ms: number) => {
    const id = win.setTimeout(() => { minuteries.delete(id); fn(); }, ms);
    minuteries.add(id);
  };
  const suite = (set: (v: number) => void, valeurs: number[], pas: number) => valeurs.forEach((v, i) => apres(() => { set(v); rendre(); }, i * pas));
  const sauter = () => suite((v) => { s.haut = v; }, [-1, -3, -2, 0], 80);
  const battre = () => suite((v) => { s.aile = v; }, [1, 0, 1, 0, 1, 0], 110);
  let jeton = 0;
  const reagir = (h: Humeur, ms: number) => {
    const n = ++jeton;
    s.reaction = h;
    maj();
    apres(() => { if (jeton === n) { s.reaction = null; maj(); } }, ms);
  };

  // ---- images des émotions animées (bulle « … », « z », hochement, étincelles, larme) : un compteur, arrêté à sa limite
  let images = 0;
  const demarrerImages = () => {
    win.clearInterval(images);
    images = 0;
    s.f = 0;
    s.pose = false;
    const [periode, limite] = s.calme ? [0, 0] : CADENCE[montree] ?? [0, 0];
    if (!periode) return;
    const max = montree === "endormie" ? SOMMEIL_IMAGES : limite;
    let n = 0;
    images = win.setInterval(() => {
      if (!visible()) return;
      n += 1;
      s.f = n;
      if (n >= max) {
        win.clearInterval(images);
        images = 0;
        if (montree === "endormie") s.pose = true; // posée : les trois « z », plus rien ne bouge
      }
      rendre();
    }, periode);
  };

  // ---- clignements de temps en temps (et un battement, un regard de côté plus rarement) ----
  let clin = 0;
  let tour = 0;
  const planifierClignements = () => {
    win.clearTimeout(clin);
    clin = 0;
    if (s.calme || !vivante || fini || montree === "endormie") return;
    clin = win.setTimeout(() => {
      clin = 0;
      if (visible() && !s.dort) {
        tour += 1;
        s.cligne = true;
        rendre();
        apres(() => { s.cligne = false; rendre(); }, 140);
        if (tour % 3 === 0) apres(() => { s.cligne = true; rendre(); apres(() => { s.cligne = false; rendre(); }, 120); }, 300);
        const calme = montree === "neutre" || montree === "curieuse";
        if (tour % 4 === 0 && calme) battre();
        if (tour % 5 === 2 && montree === "neutre") {
          s.coup = [-1, 0];
          rendre();
          apres(() => { s.coup = [1, 0]; rendre(); }, 650);
          apres(() => { s.coup = null; rendre(); }, 1300);
        }
      }
      planifierClignements();
    }, 3200 + Math.random() * 3200);
  };

  // ---- sommeil : 45 s sans geste, chouette au repos et à l'écran ; le moindre geste la réveille en sursaut ----
  let derniere = Date.now();
  let veille = 0;
  const surveillerSommeil = () => {
    win.clearInterval(veille);
    veille = 0;
    if (s.calme || !vivante || fini || s.dort || s.humeur !== "neutre") return;
    veille = win.setInterval(() => {
      if (!s.dort && s.humeur === "neutre" && montree === "neutre" && visible() && Date.now() - derniere > 45_000) {
        s.dort = true;
        win.clearInterval(veille);
        veille = 0;
        maj();
      }
    }, 5000);
  };
  const geste = () => {
    derniere = Date.now();
    if (s.dort && !s.calme) {
      s.dort = false;
      reagir("surprise", 900);
      sauter();
      battre();
      surveillerSommeil();
    }
  };

  // ---- les yeux suivent le pointeur (souris), à un point près dans chaque direction ----
  let raf = 0, pxp = 0, pyp = 0;
  const lire = () => {
    raf = 0;
    if (!visible()) return;
    const r = el.getBoundingClientRect();
    const vx = pxp - (r.left + r.width / 2), vy = pyp - (r.top + r.height * 0.42);
    const nx = vx > r.width * 0.6 ? 1 : vx < -r.width * 0.6 ? -1 : 0;
    const ny = vy > r.height * 0.6 ? 1 : vy < -r.height * 0.9 ? -1 : 0;
    if (s.suivi[0] !== nx || s.suivi[1] !== ny) { s.suivi = [nx, ny]; rendre(); }
  };
  const souris = () => !s.calme && vivante && !!win.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  const pointeur = (e: PointerEvent) => {
    if (!souris()) return;
    pxp = e.clientX;
    pyp = e.clientY;
    if (!raf) raf = win.requestAnimationFrame(lire);
  };

  // ---- une émotion effective qui change : images, clignements, battement de joie ----
  function maj(): void {
    const e = effectiveDe(s);
    if (e !== montree) {
      montree = e;
      demarrerImages();
      planifierClignements();
      if (e === "joie" && !s.calme) battre();
    }
    rendre();
  }

  // ---- gestes sur la chouette : survol (sourire), toucher (une réaction) ----
  let touches = 0;
  svg.addEventListener("pointerenter", (e) => {
    if (!vivante || e.pointerType !== "mouse") return;
    s.survol = true;
    if (!s.calme) battre();
    maj();
  });
  svg.addEventListener("pointerleave", () => { if (s.survol) { s.survol = false; maj(); } });
  svg.addEventListener("click", () => {
    if (!vivante) return;
    const h = REACTIONS[touches++ % REACTIONS.length]!;
    reagir(h, 1600);
    if (!s.calme) { sauter(); battre(); }
  });

  // ---- à l'écran ? onglet visible ? mouvement réduit ? ----
  const io = typeof win.IntersectionObserver === "function" ? new win.IntersectionObserver((e) => { vu = e.some((x) => x.isIntersecting); }) : null;
  io?.observe(el);
  const reduit = win.matchMedia?.("(prefers-reduced-motion: reduce)");
  const relire = () => {
    const c = lireCalme();
    if (c === s.calme) return;
    s.calme = c;
    if (c) { s.dort = false; s.haut = 0; s.aile = 0; s.cligne = false; s.coup = null; s.suivi = [0, 0]; }
    montree = effectiveDe(s);
    demarrerImages();
    planifierClignements();
    surveillerSommeil();
    rendre();
  };
  const changementSysteme = () => relire();
  reduit?.addEventListener?.("change", changementSysteme);
  if (vivante) {
    win.addEventListener("pointermove", pointeur, { passive: true });
    for (const n of GESTES) win.addEventListener(n, geste, { passive: true });
  }

  const taille = (px: number) => {
    svg.setAttribute("width", String(px));
    svg.setAttribute("height", String(px));
  };
  taille(o.taille ?? 52);
  demarrerImages();
  planifierClignements();
  surveillerSommeil();
  rendre();

  return {
    el,
    get effective() { return montree; },
    humeur(h) {
      if (fini || h === s.humeur) return;
      // Une émotion qui arrive de la page efface le sommeil et les réactions en cours.
      s.humeur = h;
      s.dort = false;
      s.reaction = null;
      jeton += 1;
      derniere = Date.now();
      surveillerSommeil();
      maj();
    },
    sauter() {
      if (fini || s.calme) return;
      sauter();
      battre();
    },
    taille,
    relire,
    detruire() {
      if (fini) return;
      fini = true;
      for (const id of minuteries) win.clearTimeout(id);
      minuteries.clear();
      win.clearInterval(images);
      win.clearTimeout(clin);
      win.clearInterval(veille);
      if (raf) win.cancelAnimationFrame(raf);
      io?.disconnect();
      reduit?.removeEventListener?.("change", changementSysteme);
      win.removeEventListener("pointermove", pointeur);
      for (const n of GESTES) win.removeEventListener(n, geste);
    },
  };
}
