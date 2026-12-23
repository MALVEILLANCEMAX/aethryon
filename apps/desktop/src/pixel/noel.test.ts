import { describe, expect, it } from "vitest";
import site from "../../../web/src/noel/amorce.js?raw";
import amorce from "./amorce.js?raw";
import { enSaison } from "./noel";
import app from "./noel.ts?raw";

describe("décor de Noël", () => {
  it("du 1er décembre au 6 janvier compris, puis plus rien", () => {
    expect(enSaison(+new Date(2026, 10, 30, 23, 59))).toBe(false);
    expect(enSaison(+new Date(2026, 11, 1, 0, 0))).toBe(true);
    expect(enSaison(+new Date(2027, 0, 6, 23, 59))).toBe(true);
    expect(enSaison(+new Date(2027, 0, 7, 0, 0))).toBe(false);
  });
  it("mêmes dates que le site", () => {
    const dates = (t: string) => [...t.matchAll(/new Date\((\d{4}, \d+, \d+)\)/g)].map((m) => m[1]);
    expect(dates(site)).toHaveLength(2);
    expect(dates(app)).toEqual(dates(site));
    expect(dates(amorce)).toEqual(dates(site));
  });
});
