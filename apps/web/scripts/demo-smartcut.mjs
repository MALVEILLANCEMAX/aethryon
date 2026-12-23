// Données de la démonstration de SmartCut sur l'accueil (« Partout où tu es », 2026-11-17) : un passage RÉEL de 40 s
// analysé par le moteur de SmartCut 0.3 (méthode Volume, niveau automatique −53 dBFS, rythme Équilibré). La forme d'onde
// est résumée en 160 barres (le niveau maximal de chaque quart de seconde) ; les coupes sont celles du plan, à l'identique.
// Aucune donnée inventée : la démonstration montre ce que le moteur fait vraiment sur ce passage.
//   node scripts/demo-smartcut.mjs   →   src/landing/egide/demo-smartcut.gen.ts et src/pixel/demo-smartcut.gen.css
// Source : LibriVox, Les Trois Mousquetaires, chapitre 2 (domaine public), de 722 s à 762 s ; extrait des prototypes de
// SmartCut (champ « detail » des données du prototype).
import { writeFileSync } from "node:fs";

const SOURCE = {
  duree: 40, plancherDb: -96, niveauDb: -53,
  octets: [97,94,202,210,153,100,200,209,204,192,202,195,173,93,95,95,94,221,218,207,201,140,99,199,214,214,206,204,204,192,95,98,205,216,200,203,205,196,180,96,96,212,191,192,104,158,211,212,216,203,98,205,206,208,224,209,208,204,198,182,94,92,179,207,204,196,197,179,94,99,98,101,121,95,209,201,205,202,193,104,90,152,210,218,204,191,104,95,97,222,210,207,206,215,190,173,161,217,201,206,194,201,216,190,202,120,213,216,199,194,197,169,112,95,98,212,198,155,209,218,180,205,212,213,194,203,202,113,215,218,196,203,189,104,211,220,213,220,129,218,207,200,209,200,205,169,167,91,92,94,93,217,212,206,103,135,216,205,217,202],
  // [début, fin, type] en secondes ; g : gardé, s : silence retiré, c : son trop court, retiré avec son silence
  segs: [[0,0.5,"s"],[0.5,1.35,"g"],[1.35,1.46,"s"],[1.46,3.32,"g"],[3.32,4.23,"s"],[4.23,5.51,"g"],[5.51,5.68,"s"],[5.68,7.6,"g"],[7.6,7.96,"s"],[7.96,9.82,"g"],[9.82,10.11,"s"],[10.11,11.1,"g"],[11.1,11.3,"s"],[11.3,12.65,"g"],[12.65,12.75,"s"],[12.75,15.06,"g"],[15.06,15.48,"s"],[15.48,17.12,"g"],[17.12,18.44,"c"],[18.44,19.94,"g"],[19.94,20.26,"s"],[20.26,21.7,"g"],[21.7,22.11,"s"],[22.11,28.03,"g"],[28.03,28.69,"s"],[28.69,36.79,"g"],[36.79,37.76,"s"],[37.76,38.67,"g"],[38.67,38.84,"s"],[38.84,40,"g"]],
};

const ICI = new URL("..", import.meta.url).pathname;
const { duree, plancherDb, niveauDb, octets, segs } = SOURCE;
const BIN = duree / octets.length;               // 0,25 s
const BAS = -72, HAUT = -6;                      // plage affichée (dBFS), comme la revue du panneau
const hauteur = (db) => Math.max(0.03, Math.min(1, (db - BAS) / (HAUT - BAS)));
const dbDe = (o) => plancherDb * (1 - o / 255);
const H = 32, MARGE = 2;                         // repère vertical d'une barre (unités du viewBox)
const r3 = (x) => Math.round(x * 1000) / 1000;
const horloge = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

let coupe = 0;
const segments = segs.map(([d, f, t]) => {
  const traits = [];
  for (let b = 0; b < octets.length; b++) {
    const x0 = b * BIN, x1 = x0 + BIN;
    if (x1 <= d || x0 >= f) continue;
    const h = hauteur(dbDe(octets[b])) * (H - MARGE);
    traits.push(`M${r3((x0 - d) / BIN + 0.19)} ${r3(H - h)}h0.62v${r3(h)}h-0.62z`);
  }
  const s = { type: t, d, f, largeur: r3((f - d) / BIN), decalage: coupe, traits: traits.join("") };
  if (t !== "g") coupe += f - d;
  return s;
});
const apres = duree - coupe;
const seuil = r3(hauteur(niveauDb));

const ts = `// Généré par scripts/demo-smartcut.mjs (données réelles du moteur de SmartCut 0.3) — ne pas éditer à la main.
export type SegmentDemo = { type: "g" | "s" | "c"; largeur: number; traits: string };
/** g : gardé ; s : silence retiré ; c : son trop court, retiré avec le silence qui l'entoure. largeur : en barres. */
export const SC_SEGMENTS: SegmentDemo[] = ${JSON.stringify(segments.map(({ type, largeur, traits }) => ({ type, largeur, traits })))};
export const SC = { avant: "${horloge(duree)}", apres: "${horloge(apres)}", retire: "−${horloge(coupe)}", coupes: ${segments.filter((s) => s.type !== "g").length}, hauteur: ${H} } as const;
`;
writeFileSync(ICI + "src/landing/egide/demo-smartcut.gen.ts", ts);

// Géométrie : chaque segment est placé à son instant (pourcentage de la piste) ; à l'étape « séquence montée », chaque
// segment gardé glisse vers la gauche de la durée des coupes qui le précèdent (en cqw : la piste est un conteneur de
// requêtes), et les coupes se referment. Transformations seulement : aucune mise en page animée.
const pct = (s) => r3((s / duree) * 100);
let css = "/* Généré par scripts/demo-smartcut.mjs — ne pas éditer à la main. Géométrie de la démonstration de SmartCut. */\n";
segments.forEach((s, i) => {
  css += `.dm-sc-piste > .dm-sc-seg:nth-child(${i + 1}) { left: ${pct(s.d)}%; width: ${pct(s.f - s.d)}%; }\n`;
  if (s.type === "g" && s.decalage > 0) css += `.dm-sc[data-e2] .dm-sc-piste > .dm-sc-seg:nth-child(${i + 1}) { translate: -${pct(s.decalage)}cqw 0; }\n`;
});
css += `.dm-sc[data-e2] .dm-sc-fin { translate: -${pct(coupe)}cqw 0; }\n`;
css += `.dm-sc-seuil { bottom: calc(${seuil} * (100% - ${r3((MARGE / H) * 100)}%)); }\n`;
writeFileSync(ICI + "src/pixel/demo-smartcut.gen.css", css);
console.log(`démonstration SmartCut : ${segments.length} segments, ${segments.filter((s) => s.type !== "g").length} coupes, ${horloge(duree)} → ${horloge(apres)} (−${coupe.toFixed(2)} s), seuil ${seuil}`);
