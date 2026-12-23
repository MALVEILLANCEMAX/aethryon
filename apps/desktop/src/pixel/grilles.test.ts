import { describe, expect, it } from "vitest";
import { bandes, GLYPHES, PRODUITS } from "./grilles";

const site = import.meta.glob("../../../web/src/ui/brand/IconeProduit.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("icônes en pixels", () => {
  it.each([["12 × 12", GLYPHES, 12], ["14 × 14", PRODUITS, 14]] as const)("grilles %s : carrées, seulement . # o +", (_n, jeu, cote) => {
    for (const [nom, g] of Object.entries(jeu)) {
      expect(g.length, nom).toBe(cote);
      for (const l of g) expect(l, nom).toMatch(new RegExp(`^[.#o+]{${cote}}$`));
    }
  });
  it("fusionne les points voisins de même teinte", () => {
    expect(bandes(["##o.", ".++#"])).toEqual([{ x: 0, y: 0, w: 2, t: "#" }, { x: 2, y: 0, w: 1, t: "o" }, { x: 1, y: 1, w: 2, t: "+" }, { x: 3, y: 1, w: 1, t: "#" }]);
  });
  it.skipIf(Object.keys(site).length === 0)("produits : les mêmes dessins que le site", () => {
    const src = Object.values(site)[0]!;
    for (const [nom, g] of Object.entries(PRODUITS)) {
      const i = src.indexOf(`\n  ${nom}: [`);
      expect(i, nom).toBeGreaterThan(0);
      expect([...src.slice(i, src.indexOf("],", i)).matchAll(/"([.#o+]{14})"/g)].map((m) => m[1])).toEqual([...g]);
    }
  });
});
