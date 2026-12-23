// La chouette du logiciel est celle du site : même dessin, mêmes yeux, mêmes sourcils, même bonnet. Si le site la change,
// cet essai le dit : reprendre le changement ici, ou le refuser en connaissance de cause. Sans web/ à côté, il est sauté.
import { describe, expect, it } from "vitest";
import app from "./Chouette.tsx?raw";

const WEB = Object.values(import.meta.glob("../../../web/src/landing/accueil/ChouettePixel.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>)[0];
const entre = (s: string, debut: string, fin: string) => {
  const a = s.indexOf(debut), b = s.indexOf(fin, a);
  if (a < 0 || b < 0) throw new Error(`repère absent : ${debut} … ${fin}`);
  // Les commentaires et la mise en page peuvent différer, pas les points.
  return s.slice(a, b).replace(/\/\/.*$/gm, "").replace(/\s+/g, "");
};

describe.skipIf(!WEB)("la chouette du logiciel et celle du site", () => {
  for (const [nom, debut, fin] of [
    ["corps", "const GAUCHE", "];"], ["ailes", "const AILE", "];"], ["yeux", "const YEUX", "} as const"], ["émotions", "const HUMEURS", "};"],
    ["sourcils", "const SOURCILS", "};"], ["étincelles", "const ETINCELLES", "];"], ["bonnet de Noël", "const BONNET", "].flatMap"],
  ] as const) it(nom, () => expect(entre(app, debut, fin)).toBe(entre(WEB!, debut, fin)));
});
