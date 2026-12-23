import { describe, expect, it } from "vitest";
import type { EtatMaj } from "../lib/types";
import { vueMaj } from "./vue";

const m = (x: Partial<EtatMaj>): EtatMaj => ({ phase: "repos", actuelle: "3.0.0", version: "3.0.1", notes: [], fait: 0, total: 0, message: null, ...x });
describe("la petite fenêtre de mise à jour", () => {
  it("avant la première nouvelle du cœur, elle cherche", () => expect(vueMaj(null)).toMatchObject({ detail: "Recherche de mises à jour", p: null, boutons: null }));
  it("téléchargement : octets réels, on peut remettre à plus tard", () => {
    expect(vueMaj(m({ phase: "telechargement", fait: 10_485_760, total: 41_943_040 }))).toMatchObject({ p: 0.25, detail: "10,0\u00A0Mo sur 40,0\u00A0Mo", vole: true, boutons: "plus-tard" });
    expect(vueMaj(m({ phase: "telechargement" })).p).toBeNull();
  });
  it("une fois le setup lancé, plus de bouton", () => { for (const phase of ["verification", "installation"] as const) expect(vueMaj(m({ phase })).boutons).toBeNull(); });
  it("échec : le message du cœur, réessayer ou ouvrir quand même", () => expect(vueMaj(m({ phase: "erreur", message: "Le site ne répond pas." }))).toMatchObject({ detail: "Le site ne répond pas.", boutons: "erreur" }));
  it("une réparation n'est pas une mise à jour ratée", () => {
    expect(vueMaj(m({ phase: "erreur" })).titre).toBe("Mise à jour ratée");
    expect(vueMaj(m({ phase: "erreur", version: null })).titre).toBe("Ça n'a pas marché");
  });
  // Un titre tient sur une ligne : 22 lettres de la police pixel dans 320 px.
  it("titres courts", () => { for (const phase of ["repos", "recherche", "a-jour", "disponible", "telechargement", "verification", "installation", "erreur"] as const) expect(vueMaj(m({ phase })).titre.length).toBeLessThanOrEqual(22); });
});
