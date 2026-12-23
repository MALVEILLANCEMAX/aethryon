// AETHRYON SmartCut dans Applis : ce que la carte dit (état, action, étapes, conseils) et la parité des mentions
// exigées par Riot avec le site (web/src/lib/smartcut.ts ; essai sauté si le Desktop est construit sans web/ à côté).
import applis from "../applis/Applis.tsx?raw";
import { describe, expect, it } from "vitest";
import {
  annulable, conseil, detailEtape, enEchec, etatEtape, plusRecente, vue, type AnnonceSc, type EtatSc,
} from "./smartcut";

const partie = (present: boolean) => ({ present, dossier: "C:\\x", version: present ? "0.2.0" : null, problemes: [] });
const etat = (x: Partial<EtatSc>): EtatSc => ({
  statut: "installe", version: "0.2.0", panneau: partie(true), moteur: partie(true), releve: true, installeLe: "2026-11-04T15:00:00Z", verification: "rapide", fichiers: 1380,
  basculeInterrompue: false, dernierEssai: null, premiereOuvert: false, dossierTravail: "C:\\Users\\Élodie\\AppData\\Local\\AETHRYON\\SmartCut", problemes: [], occupe: false, ...x,
});
const annonce = (version: string): AnnonceSc => ({ version, fichier: `AETHRYON-SmartCut-${version}-beta.zip`, sha256: "a".repeat(64), taille: 112573232, publiee: "2026-11-04", notes: [] });

describe("carte SmartCut", () => {
  it("état réel → pastille et action principale", () => {
    expect(vue(null, null)).toEqual({ ton: "quiet", libelle: "Vérification…", action: null });
    expect(vue(etat({ statut: "absent", version: null }), annonce("0.2.0"))).toEqual({ ton: "quiet", libelle: "Non installé", action: "installer" });
    expect(vue(etat({}), annonce("0.2.0"))).toEqual({ ton: "ok", libelle: "Installé · 0.2.0", action: null });
    expect(vue(etat({}), null).action, "annonce illisible : aucune mise à jour supposée").toBe(null);
    expect(vue(etat({}), annonce("0.2.1"))).toEqual({ ton: "available", libelle: "Mise à jour 0.2.1", action: "mettre-a-jour" });
    expect(vue(etat({ statut: "incomplet" }), annonce("0.2.1")).action, "incomplet : Réparer d'abord").toBe("reparer");
    expect(vue(etat({ statut: "incomplet", basculeInterrompue: true }), null).libelle).toBe("Installation interrompue");
  });

  it("versions comparées comme le manifeste du panneau", () => {
    expect(plusRecente("0.2.1", "0.2.0")).toBe(true);
    expect(plusRecente("0.10.0", "0.9.9")).toBe(true);
    expect(plusRecente("0.2.0-beta.3", "0.2.0")).toBe(false);
    expect(plusRecente("0.2.0", "0.2.0")).toBe(false);
  });

  it("étapes : octets reçus, fichiers vérifiés, temps de l'essai — jamais un pourcentage inventé", () => {
    expect(etatEtape("verification", "telechargement")).toBe("fait");
    expect(etatEtape("verification", "verification")).toBe("en-cours");
    expect(etatEtape("annonce", "telechargement"), "lecture de l'annonce = début du téléchargement").toBe("en-cours");
    expect(etatEtape("verification", "essai")).toBe("attente");
    const t = detailEtape({ etape: "telechargement", fait: 47_400_000, total: 112_573_232, fichiers: null, fichiersTotal: null }, 0);
    expect(t.texte).toBe("45,2\u00a0Mo sur 107\u00a0Mo");
    expect(t.fraction).toBeCloseTo(0.421, 3);
    const v = detailEtape({ etape: "verification", fait: 100, total: 200, fichiers: 812, fichiersTotal: 1387 }, 0);
    expect(v).toEqual({ texte: "812 sur 1\u202f387 fichiers", fraction: 0.5 });
    expect(detailEtape({ etape: "verification", fait: 0, total: 0, fichiers: 0, fichiersTotal: null }, 0).fraction).toBe(null);
    expect(detailEtape({ etape: "essai", fait: 0, total: 0, fichiers: null, fichiersTotal: null }, 12)).toEqual({ texte: "Analyse du média d'essai · 12 s", fraction: null });
    expect(detailEtape({ etape: "installation", fait: 0, total: 1, fichiers: null, fichiersTotal: null }, 0).fraction).toBe(null);
  });

  it("Annuler seulement avant la bascule", () => {
    for (const e of ["annonce", "telechargement", "verification"] as const) expect(annulable({ etape: e, fait: 0, total: 1, fichiers: null, fichiersTotal: null })).toBe(true);
    for (const e of ["installation", "essai"] as const) expect(annulable({ etape: e, fait: 0, total: 1, fichiers: null, fichiersTotal: null })).toBe(false);
  });

  it("chaque erreur du cœur dit quoi faire", () => {
    expect(conseil({ etape: "annonce", code: "premiere-ouvert", message: "" }).titre).toBe("Ferme Premiere Pro");
    expect(conseil({ etape: "verification", code: "empreinte", message: "" })).toEqual({ titre: "Paquet refusé : rien n'a été installé", ton: "erreur", journal: true });
    expect(conseil({ etape: "telechargement", code: "annule", message: "" }).ton).toBe("info");
    expect(conseil({ etape: "telechargement", code: "espace", message: "" }).titre).toBe("Espace disque insuffisant");
    expect(enEchec("Service AETHRYON pas encore démarré.")).toEqual({ etape: "annonce", code: "installation", message: "Service AETHRYON pas encore démarré." });
    const x = { etape: "installation", code: "verrouille", message: "Le moteur SmartCut est utilisé" };
    expect(enEchec(x)).toBe(x);
  });
});

// SmartCut supprime les silences ; la page Applis dit la même chose que le site (web/src/i18n/accueil.ts, essai sauté sans
// web/ à côté).
const ACCUEIL = Object.values(import.meta.glob("../../../web/src/i18n/accueil.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>)[0];
describe("SmartCut dans Applis", () => {
  const phrase = /nom="SmartCut" phrase="([^"]+)\."/.exec(applis)?.[1];
  it("aucune mention du gaming abandonné", () => expect(applis).not.toMatch(/valorant|riot|\bkills?\b|gaming/i));
  it.skipIf(!ACCUEIL)("la phrase commence comme celle du site", () => {
    const site = ACCUEIL!.match(/smartcut: \{ nom: "AETHRYON SmartCut", court: "SmartCut", phrase: `([^`$]+)/)?.[1];
    expect(site).toBeTruthy();
    expect(phrase).toBe(site);
  });
});
