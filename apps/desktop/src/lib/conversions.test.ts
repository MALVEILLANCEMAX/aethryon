import { describe, expect, it } from "vitest";
import catalogue from "../../../../docs/api/CATALOGUE-PLATEFORMES.json";
import { lignes, serveurPeutAider, SITES_DU_SERVEUR } from "./conversions";
import type { EtatMoteur, Transfert } from "./types";

const T = (p: Partial<Transfert>): Transfert => ({ schema: 1, id: "a", titre: null, plateforme: null, format: "mp4", etat: "attente", progression: null, fichierAttendu: null, chemin: null, erreur: null, majLe: "2026-12-23T10:00:00Z", moteur: "pc", lien: "https://www.youtube.com/watch?v=1", ...p });
const plat = (s: string | null) => s?.replace(/[\u00A0\u202F]/g, " ") ?? null;

describe("historique des conversions", () => {
  it("met les conversions en cours devant, puis les plus récentes ; une annulée disparaît", () => {
    const l = lignes([T({ id: "vieux", etat: "pret", creeLe: "2026-12-20T10:00:00Z" }), T({ id: "neuf", etat: "pret", creeLe: "2026-12-22T10:00:00Z" }), T({ id: "cours", etat: "telechargement", creeLe: "2026-12-01T10:00:00Z" }), T({ id: "non", etat: "erreur", code: "annule" })], null);
    expect(l.map((x) => x.t.id)).toEqual(["cours", "neuf", "vieux"]);
  });
  it("donne les octets et le débit mesurés, jamais un pourcentage inventé", () => {
    const [l] = lignes([T({ etat: "telechargement", recus: 13_000_000, total: 40_000_000, vitesse: 3_300_000, progression: 0.325 })], null);
    expect(plat(l!.detail)).toBe("12,4 Mo sur 38,1 Mo");
    expect(plat(l!.debit)).toBe("3,1 Mo/s");
    expect(l!.fraction).toBe(0.325);
    expect(lignes([T({ etat: "conversion", format: "mp3" })], null)[0]).toMatchObject({ fraction: null, detail: "Passage en MP3", format: "MP3" });
  });
  it("dit que le PC se prépare quand le moteur s'installe", () => {
    const m = { etat: "installation" } as EtatMoteur;
    expect(lignes([T({})], m)[0]!.detail).toBe("Ton PC se prépare");
    expect(lignes([T({})], null)[0]!.detail).toBe("Lecture de la page");
    expect(lignes([T({ moteur: "serveur", titre: "x" })], m)[0]!.detail).toBe("En attente");
  });
  it("nomme la ligne : titre, sinon fichier, sinon site", () => {
    const n = (p: Partial<Transfert>) => lignes([T(p)], null)[0]!.titre;
    expect(n({ titre: "Mon film" })).toBe("Mon film");
    expect(n({ fichierAttendu: "Plage.mp4" })).toBe("Plage");
    expect(n({})).toBe("youtube.com");
    expect(n({ lien: undefined })).toBe("Conversion");
  });
  it("propose le serveur seulement s'il peut aider", () => {
    const s = (p: Partial<Transfert>) => serveurPeutAider(lignes([T({ etat: "erreur", ...p })], null)[0]!);
    expect(s({ code: "robot" })).toBe(true);
    expect(s({ code: "prive" })).toBe(false);
    expect(s({ code: "robot", moteur: "serveur" })).toBe(false);
    expect(s({ code: "robot", lien: "https://exemple.fr/v" })).toBe(false);
  });
  it("connaît les mêmes sites que le serveur", () => {
    expect([...SITES_DU_SERVEUR].sort()).toEqual(catalogue.plateformes.filter((p) => (p.formats_compatibles as string[]).includes("mp4")).map((p) => p.nom).sort());
  });
});
