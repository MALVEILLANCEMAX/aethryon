// La famille des tuiles des produits d'AETHRYON (3.10.0), portée SANS FRAMEWORK depuis le site
// (web/src/ui/brand/TuileProduit.tsx et tuiles.css, docs/DESIGN.md § 0) pour les icônes de produits de l'extension :
//   - la tuile : carré aux coins doux (r 15 sur 64), obsidienne chaude, biseau éclairé d'en haut à gauche, liseré
//     champagne, ombre discrète (CSS, extension.css) ;
//   - le pictogramme : ORIGINAL, en ivoire et or désaturé, GRAVÉ (ombre portée, rehaut, matière) ;
//   - trois pixels lumineux en haut à droite, éteints au repos, allumés au survol de ce qui porte la tuile (en cascade)
//     et quand elle est active ; aucune animation permanente.
// Premiere Pro garde la tête maître EXACTE (HEAD, générée depuis brand/master) au-dessus d'une piste de montage. Aucune
// marque tierce (docs/MARQUES.md). Couleurs fixes, comme une icône d'application, lisible de 26 à 72 px. Les tracés et
// les valeurs sont ceux du site (tests/unit/tuiles.test.ts les compare).
import { HEAD } from "./brand-head.ts";
import { PH_PLEIN, type NomPlein } from "./ph.gen.ts";

export type Produit = "extension" | "premiere" | "smartcut" | "iphone" | "discord" | "tools" | "web" | "desktop";

/** Les symboles, dessinés pour AETHRYON sur la grille de 64 (zone utile ≈ 16 à 48). */
const SYMBOLE = {
  // une pièce de puzzle : corps carré aux coins doux, tenons en haut et à droite (arcs de 4,6 sur une corde de 6,8)
  extension: ["M21 26.5H25.1A4.6 4.6 0 1 1 31.9 26.5H36A3.5 3.5 0 0 1 39.5 30V34.1A4.6 4.6 0 1 1 39.5 40.9V45A3.5 3.5 0 0 1 36 48.5H21A3.5 3.5 0 0 1 17.5 45V30A3.5 3.5 0 0 1 21 26.5Z"],
  // un téléphone générique aux bords doux (le cadre ; l'écran sombre et son reflet sont posés par-dessus)
  iphone: ["M26.5 12H37.5A6.5 6.5 0 0 1 44 18.5V45.5A6.5 6.5 0 0 1 37.5 52H26.5A6.5 6.5 0 0 1 20 45.5V18.5A6.5 6.5 0 0 1 26.5 12Z"],
  // une bulle de conversation, large et basse, avec sa queue en bas à gauche (les yeux sont posés par-dessus)
  discord: ["M23 16.5H41A9 9 0 0 1 50 25.5V33A9 9 0 0 1 41 42H28.6L20.4 48.6A1 1 0 0 1 18.8 47.8L19.9 41.5A9 9 0 0 1 14 33V25.5A9 9 0 0 1 23 16.5Z"],
  // deux outils croisés de l'atelier antique : un ciseau (lame biseautée, virole, manche) et un marteau d'Héphaïstos
  tools: [
    "M29.8 33.4V18L32 13.6L34.2 18V33.4ZM28.4 33.4H35.6V36.4H28.4ZM29.1 36.4H34.9A0.7 0.7 0 0 1 35.6 37.1V48.6A2.6 2.6 0 0 1 33 51.2H31A2.6 2.6 0 0 1 28.4 48.6V37.1A0.7 0.7 0 0 1 29.1 36.4Z",
    "M29.9 22.4H34.1V49A2.1 2.1 0 0 1 32 51.1A2.1 2.1 0 0 1 29.9 49ZM25 13.6H39A2.2 2.2 0 0 1 41.2 15.8V20.6A2.2 2.2 0 0 1 39 22.8H25A2.2 2.2 0 0 1 22.8 20.6V15.8A2.2 2.2 0 0 1 25 13.6Z",
  ],
  // SmartCut : deux plans gardés sur la piste, la coupe entre eux (le silence retiré), et un losange au-dessus (le repère
  // d'un passage gardé)
  smartcut: [
    "M13 35.5A2.5 2.5 0 0 1 15.5 33H26.5A2.5 2.5 0 0 1 29 35.5V43.5A2.5 2.5 0 0 1 26.5 46H15.5A2.5 2.5 0 0 1 13 43.5Z",
    "M35 35.5A2.5 2.5 0 0 1 37.5 33H48.5A2.5 2.5 0 0 1 51 35.5V43.5A2.5 2.5 0 0 1 48.5 46H37.5A2.5 2.5 0 0 1 35 43.5Z",
    "M32 14.6L38.6 21.8L32 29L25.4 21.8Z",
  ],
} as const;
/** Le ciseau penche à gauche, le marteau à droite : l'un sous l'autre, ils se croisent au centre. */
const OUTILS_T = ["rotate(-42 32 32.5)", "rotate(42 32 32.5)"];
/** Glyphes Phosphor (pleins, MIT) des autres façons d'utiliser AETHRYON, dans la même matière. */
const GLYPHE: Partial<Record<Produit, NomPlein>> = { web: "profil", desktop: "navigateur" };
/** Glyphe de 34 unités centré dans la tuile de 64 (grille Phosphor de 256). */
const GLYPHE_T = "translate(15 15) scale(0.1328125)";
/** Piste de montage de Premiere Pro : trois plans. */
const PISTE = [
  "M11 48.6A1.6 1.6 0 0 1 12.6 47H23.4A1.6 1.6 0 0 1 25 48.6V52.4A1.6 1.6 0 0 1 23.4 54H12.6A1.6 1.6 0 0 1 11 52.4Z",
  "M27 48.6A1.6 1.6 0 0 1 28.6 47H34.4A1.6 1.6 0 0 1 36 48.6V52.4A1.6 1.6 0 0 1 34.4 54H28.6A1.6 1.6 0 0 1 27 52.4Z",
  "M38 48.6A1.6 1.6 0 0 1 39.6 47H51.4A1.6 1.6 0 0 1 53 48.6V52.4A1.6 1.6 0 0 1 51.4 54H39.6A1.6 1.6 0 0 1 38 52.4Z",
];

const NS = "http://www.w3.org/2000/svg";
let compteur = 0;
type Attrs = Record<string, string | number>;
function s<K extends keyof SVGElementTagNameMap>(doc: Document, tag: K, a: Attrs = {}, ...enfants: Element[]): SVGElementTagNameMap[K] {
  const e = doc.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
  e.append(...enfants);
  return e;
}

/** Œil en amande, comme ceux de la chouette maître (pointe intérieure plus basse), avec son reflet. */
const oeil = (cx: number, cy: number, miroir: boolean) => {
  const k = miroir ? -1 : 1;
  return `M${cx - 3.4 * k} ${cy - 0.6}C${cx - 1.6 * k} ${cy - 3.2} ${cx + 2.2 * k} ${cy - 2.6} ${cx + 3.4 * k} ${cy + 0.8}C${cx + 1.4 * k} ${cy + 2.9} ${cx - 2.2 * k} ${cy + 2.6} ${cx - 3.4 * k} ${cy - 0.6}Z`;
};

/** Un dessin GRAVÉ : son ombre portée, son rehaut, puis sa matière d'ivoire et d'or. */
function grave(doc: Document, d: readonly string[], fill: string, transform?: string): SVGGElement {
  const g = s(doc, "g", transform ? { transform } : {});
  for (const p of d) {
    g.append(s(doc, "g", {},
      s(doc, "path", { d: p, transform: "translate(0.9 1.1)", fill: "#000", "fill-opacity": "0.55" }),
      s(doc, "path", { d: p, transform: "translate(-0.45 -0.55)", fill: "#FFF6E4", "fill-opacity": "0.26" }),
      s(doc, "path", { d: p, fill })));
  }
  return g;
}

/** Une tuile de la famille : `label` la nomme (role img) ; sinon elle est décorative. */
export function tuileProduit(produit: Produit, o: { taille?: number; label?: string; doc?: Document; className?: string } = {}): SVGSVGElement {
  const doc = o.doc ?? document;
  const taille = o.taille ?? 40;
  const id = `tp-${++compteur}`;
  const ids = { fond: `${id}-fond`, lumiere: `${id}-lumiere`, biseau: `${id}-biseau`, or: `${id}-or`, halo: `${id}-halo` };
  const or = `url(#${ids.or})`;
  const stop = (offset: string, couleur: string, opacite?: string) => s(doc, "stop", { offset, "stop-color": couleur, ...(opacite ? { "stop-opacity": opacite } : {}) });
  const svg = s(doc, "svg", { viewBox: "0 0 64 64", width: taille, height: taille, fill: "none", class: ["tuile-produit", o.className].filter(Boolean).join(" "), "data-produit": produit, focusable: "false", overflow: "visible" },
    s(doc, "defs", {},
      s(doc, "linearGradient", { id: ids.fond, x1: "0", y1: "0", x2: "0", y2: "1" }, stop("0", "#201E1A"), stop("1", "#111010")),
      s(doc, "radialGradient", { id: ids.lumiere, cx: "28%", cy: "16%", r: "72%" }, stop("0", "#F4E4C1", "0.16"), stop("0.6", "#F4E4C1", "0.03"), stop("1", "#F4E4C1", "0")),
      s(doc, "linearGradient", { id: ids.biseau, x1: "0", y1: "0", x2: "0", y2: "1" }, stop("0", "#FFF4DE", "0.2"), stop("0.42", "#FFF4DE", "0"), stop("0.75", "#000", "0"), stop("1", "#000", "0.45")),
      s(doc, "linearGradient", { id: ids.or, x1: "0.15", y1: "0", x2: "0.7", y2: "1" }, stop("0", "#F6EAD2"), stop("0.5", "#D8BB86"), stop("1", "#A2804E")),
      s(doc, "filter", { id: ids.halo, x: "-200%", y: "-200%", width: "500%", height: "500%", "color-interpolation-filters": "sRGB" }, s(doc, "feGaussianBlur", { stdDeviation: "1.6" }))),
    s(doc, "rect", { width: 64, height: 64, rx: 15, fill: `url(#${ids.fond})` }),
    s(doc, "rect", { class: "tp-lumiere", width: 64, height: 64, rx: 15, fill: `url(#${ids.lumiere})` }),
    s(doc, "rect", { x: 1.25, y: 1.25, width: 61.5, height: 61.5, rx: 13.75, stroke: `url(#${ids.biseau})`, "stroke-width": 1.5 }),
    s(doc, "rect", { class: "tp-lisere", x: 0.5, y: 0.5, width: 63, height: 63, rx: 14.5, stroke: "#D4AF7C", "stroke-opacity": 0.26 }));
  if (o.label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", o.label);
  } else {
    svg.setAttribute("aria-hidden", "true");
  }
  const glyphe = GLYPHE[produit];
  if (glyphe) svg.append(grave(doc, [PH_PLEIN[glyphe]], or, GLYPHE_T));
  else if (produit === "extension") svg.append(grave(doc, SYMBOLE.extension, or, "translate(2.5 -0.5)"));
  else if (produit === "iphone") {
    // l'écran sombre, serti dans le cadre, et un reflet d'or en biais
    svg.append(grave(doc, SYMBOLE.iphone, or),
      s(doc, "rect", { x: 24.4, y: 16.4, width: 15.2, height: 31.2, rx: 3.2, fill: "#0E0D0C" }),
      s(doc, "path", { d: "M24.4 26.8L33.9 16.4H38.4L24.4 32Z", fill: "#D4AF7C", "fill-opacity": 0.32 }),
      s(doc, "path", { d: "M29.6 44.6h4.8", stroke: "#D4AF7C", "stroke-opacity": 0.55, "stroke-width": 1.3, "stroke-linecap": "round" }));
  } else if (produit === "discord") {
    // deux yeux en amande de chouette, sertis dans la bulle, chacun avec son reflet
    svg.append(grave(doc, SYMBOLE.discord, or),
      s(doc, "path", { d: oeil(25.6, 29.4, false), fill: "#14120F" }), s(doc, "path", { d: oeil(38.4, 29.4, true), fill: "#14120F" }),
      s(doc, "circle", { cx: 24.8, cy: 28.6, r: 0.9, fill: "#FFF6E4" }), s(doc, "circle", { cx: 37.6, cy: 28.6, r: 0.9, fill: "#FFF6E4" }));
  } else if (produit === "smartcut") {
    // la coupe : un trait pointillé dans l'écart entre les deux plans
    svg.append(grave(doc, SYMBOLE.smartcut, or),
      s(doc, "path", { d: "M32 34.6v9.8", stroke: "#D4AF7C", "stroke-opacity": 0.5, "stroke-width": 1.4, "stroke-dasharray": "2 2.2", "stroke-linecap": "round" }));
  } else if (produit === "tools") {
    svg.append(grave(doc, [SYMBOLE.tools[0]], or, OUTILS_T[0]), grave(doc, [SYMBOLE.tools[1]], or, OUTILS_T[1]));
  } else if (produit === "premiere") {
    // la tête maître EXACTE, réduite, avec l'ombre portée de sa coque comme les autres symboles
    svg.append(s(doc, "g", { transform: "translate(13.6 5.4) scale(0.575)" },
      s(doc, "path", { d: HEAD.shell.d, transform: "translate(1.6 1.9)", fill: "#000", "fill-opacity": 0.5 }),
      s(doc, "path", { d: HEAD.shell.d, fill: HEAD.shell.fill }),
      s(doc, "path", { d: HEAD.faceLeft.d, fill: HEAD.faceLeft.fill }), s(doc, "path", { d: HEAD.faceRight.d, fill: HEAD.faceRight.fill }),
      s(doc, "path", { d: HEAD.eyeLeft.d, fill: HEAD.eyeLeft.fill }), s(doc, "path", { d: HEAD.eyeRight.d, fill: HEAD.eyeRight.fill }),
      s(doc, "circle", { cx: HEAD.glintLeft.cx, cy: HEAD.glintLeft.cy, r: HEAD.glintLeft.r, fill: HEAD.glintLeft.fill }),
      s(doc, "circle", { cx: HEAD.glintRight.cx, cy: HEAD.glintRight.cy, r: HEAD.glintRight.r, fill: HEAD.glintRight.fill }),
      s(doc, "path", { d: HEAD.browLeft.d, fill: HEAD.browLeft.fill }), s(doc, "path", { d: HEAD.browRight.d, fill: HEAD.browRight.fill }),
      s(doc, "path", { d: HEAD.browLine.d, stroke: HEAD.browLine.stroke, "stroke-width": HEAD.browLine.strokeWidth }),
      s(doc, "path", { d: HEAD.beakLeft.d, fill: HEAD.beakLeft.fill }), s(doc, "path", { d: HEAD.beakRight.d, fill: HEAD.beakRight.fill })),
      // la piste de montage, dans la même matière gravée : trois plans et la tête de lecture
      grave(doc, PISTE, or),
      s(doc, "path", { d: "M36.9 44.6v12", stroke: "#F3DC9C", "stroke-width": 1.4, "stroke-linecap": "round" }),
      s(doc, "path", { d: "M34.6 43h4.6l-2.3 2.6Z", fill: "#F3DC9C" }));
  }
  // Trois pixels lumineux (survol, état actif) : un halo flou derrière, des carrés nets devant.
  const pixel = (cls: string, x: number, y: number, fill: string, rx?: number) => s(doc, "rect", { class: `tp-pixel ${cls}`, x, y, width: 3, height: 3, fill, ...(rx ? { rx } : {}) });
  svg.append(s(doc, "g", { class: "tp-pixels", "aria-hidden": "true" },
    s(doc, "g", { filter: `url(#${ids.halo})` }, pixel("tp-p1", 47, 8.5, "#F3DC9C"), pixel("tp-p2", 51, 8.5, "#F3DC9C"), pixel("tp-p3", 51, 12.5, "#F3DC9C")),
    pixel("tp-p1", 47, 8.5, "#FFF4DC", 0.4), pixel("tp-p2", 51, 8.5, "#FFF4DC", 0.4), pixel("tp-p3", 51, 12.5, "#FFF4DC", 0.4)));
  return svg;
}
