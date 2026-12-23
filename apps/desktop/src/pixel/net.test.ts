import { describe, expect, it } from "vitest";
import { mesures, net, police } from "./net";

describe("netteté des pixels", () => {
  const echelles = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3];
  it("un point fait un nombre entier de pixels d'écran", () => {
    for (const d of echelles) for (const px of [2, 3]) expect(Math.abs(net(px, d) * d - Math.round(net(px, d) * d))).toBeLessThan(1e-9);
  });
  it("la police pixel tombe toujours sur un multiple de 11", () => {
    for (const d of echelles) {
      for (const t of [police(17, 14, 22.1, d), police(33, 26, 38, d)]) {
        expect(t, `échelle ${d}`).not.toBeNull();
        expect(Math.abs((t! * d) / 11 - Math.round((t! * d) / 11))).toBeLessThan(1e-9);
      }
    }
  });
  it("à 125 %, le petit texte change de police plutôt que d'être flou", () => {
    expect(mesures(1.25)["--f1"]).toBe("var(--f-mono)");
    expect(mesures(1)).toMatchObject({ "--t1": "11px", "--f1": "var(--f-pixel)", "--u": "3px", "--i": "2px" });
  });
});
