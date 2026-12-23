import { describe, expect, it } from "vitest";
import { borner, PORTRAITS } from "./portraits";

describe("cadrage de la photo de profil", () => {
  it("couvre toujours tout le carré", () => {
    // Paysage 200 × 100 : deux fois plus large que haute, elle peut glisser d'un demi-carré de chaque côté.
    expect(borner(200, 100, { zoom: 1, x: 3, y: 3 })).toEqual({ zoom: 1, l: 2, h: 1, x: 0.5, y: 0 });
    expect(borner(100, 100, { zoom: 1, x: 1, y: -1 })).toMatchObject({ x: 0, y: 0 });
    expect(borner(100, 300, { zoom: 2, x: -9, y: 9 })).toMatchObject({ l: 2, h: 6, x: -0.5, y: 2.5 });
  });
  it("propose huit portraits distincts", () => {
    expect(new Set(PORTRAITS.map((p) => p.fond)).size).toBe(8);
    expect(new Set(PORTRAITS.map((p) => p.humeur)).size).toBe(8);
  });
});
