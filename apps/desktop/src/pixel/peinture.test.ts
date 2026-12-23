import { describe, expect, it } from "vitest";
import { encre, hasard, peindre, peindreFrise, type OptionsScene } from "./peinture";

const palette: OptionsScene["palette"] = {
  ciel: ["#000001", "#000002", "#000003"], etoile: "#111111", etoileVive: "#222222", lune: "#333333", lune2: "#444444", halo: "#555555",
  loin: "#666666", bois: "#777777", boisClair: "#888888", tronc: "#999999", sol: "#aaaaaa", fond: "#bbbbbb", neige: "#ffffff",
};
const o: OptionsScene = { palette, neige: true, lune: { x: 60, y: 30, r: 14 }, clairiere: [30, 90] };

describe("la scène peinte", () => {
  it("encre : #RRGGBB dans l'ordre d'ImageData", () => {
    expect([...new Uint8Array(new Uint32Array([encre("#0b1613")]).buffer)]).toEqual([0x0b, 0x16, 0x13, 255]);
  });
  it("la même scène à chaque fois", () => {
    expect(peindre(120, 70, o)).toEqual(peindre(120, 70, o));
    const a = hasard(7), b = hasard(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it("seulement les couleurs de la palette, tout est peint", () => {
    const permises = new Set([...palette.ciel, ...Object.values(palette).filter((v): v is string => typeof v === "string")].map(encre));
    for (const v of peindre(120, 70, o)) expect(permises.has(v)).toBe(true);
  });
  it("la dernière rangée se fond dans la page ; de la neige seulement en saison", () => {
    const h = 90, t = peindre(200, h, { ...o, clairiere: [40, 160] });
    expect([...t.slice(200 * (h - 1))].every((v) => v === encre("#bbbbbb") || v === encre("#aaaaaa"))).toBe(true);
    expect([...t].includes(encre("#ffffff"))).toBe(true);
    expect([...peindre(200, h, { ...o, neige: false })].includes(encre("#ffffff"))).toBe(false);
  });
  it("la lisière : transparente en haut, le sol en bas, de la neige seulement en saison", () => {
    const t = peindreFrise(200, 44, palette, false), sol = [...t.slice(200 * 43)];
    expect(peindreFrise(200, 44, palette, false)).toEqual(t);
    expect([...t.slice(0, 200 * 4)].every((v) => v === 0)).toBe(true);
    expect(sol.every((v) => v === encre(palette.loin) || v === encre(palette.sol))).toBe(true);
    expect([...t].includes(encre("#ffffff"))).toBe(false);
    expect([...peindreFrise(200, 44, palette, true)].includes(encre("#ffffff"))).toBe(true);
  });
});
