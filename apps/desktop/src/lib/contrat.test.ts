import { describe, expect, it } from "vitest";
import appli from "../../src-tauri/src/appli.rs?raw";

// Contrat entre l'interface et le cœur : chaque commande appelée existe, et le cœur n'en garde aucune que personne n'appelle.
const sources = import.meta.glob("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const appelees = new Set(
  Object.entries(sources).filter(([f]) => !f.endsWith(".test.ts")).flatMap(([, t]) => [...t.matchAll(/\binvoke(?:<[^(]*>)?\("([a-z_0-9]+)"/g)].map((m) => m[1])),
);
const liste = appli.slice(appli.indexOf("generate_handler!["), appli.indexOf("])", appli.indexOf("generate_handler![")));
const enregistrees = new Set([...liste.matchAll(/::([a-z_0-9]+),/g)].map((m) => m[1]));

describe("commandes du cœur", () => {
  it("toutes celles que l'interface appelle sont enregistrées", () => {
    expect(appelees.size).toBeGreaterThan(60);
    expect([...appelees].filter((c) => !enregistrees.has(c))).toEqual([]);
  });
  it("aucune n'est enregistrée pour rien", () => {
    expect([...enregistrees].filter((c) => !appelees.has(c))).toEqual([]);
  });
});
