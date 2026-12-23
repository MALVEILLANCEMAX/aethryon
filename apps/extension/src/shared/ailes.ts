// Les ailes de chouette en trame de points (3.10.0), décor des pages larges de l'extension (accueil, réglages), comme
// l'accueil du site (docs/DESIGN.md § 0, web/src/landing/accueil/Ailes.tsx). Les tracés sont ceux du site, importés de
// leur fichier GÉNÉRÉ (web/src/landing/accueil/ailes.gen.ts, écrit par web/scripts/ailes.mjs) : source unique, aucune
// copie ; esbuild les emballe dans la page qui les montre (jamais dans le popup ni dans les content scripts).
// Rendu : deux SVG en ligne (un point = un segment nul à bout rond), couleur de l'encre du thème, peu contrastée, l'or
// patiné aux pointes de quelques rémiges ; derrière le contenu, coupées par les bords. Arrivée depuis leur coin, deux
// respirations, puis le repos (extension.css) ; mouvement réduit : posées d'emblée. Décoratives (aria-hidden).
import { AILE_BAS, AILE_HAUT, type Aile } from "../../../web/src/landing/accueil/ailes.gen.ts";

const NS = "http://www.w3.org/2000/svg";

function trace(doc: Document, a: Aile, cls: string): SVGSVGElement {
  const svg = doc.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ class: `ac-aile ${cls}`, viewBox: `0 0 ${a.w} ${a.h}`, preserveAspectRatio: "xMidYMid meet", "aria-hidden": "true", focusable: "false" })) svg.setAttribute(k, v);
  const g = doc.createElementNS(NS, "g");
  g.setAttribute("fill", "none");
  g.setAttribute("stroke-linecap", "round");
  for (const [classe, d] of [["ac-p3", a.s3], ["ac-p2", a.s2], ["ac-p1", a.s1], ["ac-o2", a.o2], ["ac-o1", a.o1]] as const) {
    const p = doc.createElementNS(NS, "path");
    p.setAttribute("class", classe);
    p.setAttribute("d", d);
    g.append(p);
  }
  svg.append(g);
  return svg;
}

/** Les deux ailes (haut à droite, bas à gauche), dans un calque derrière le contenu. */
export function ailes(doc: Document = document, classe = ""): HTMLDivElement {
  const el = doc.createElement("div");
  el.className = ["ac-ailes", classe].filter(Boolean).join(" ");
  el.setAttribute("aria-hidden", "true");
  el.append(trace(doc, AILE_HAUT, "ac-aile--haut"), trace(doc, AILE_BAS, "ac-aile--bas"));
  return el;
}
