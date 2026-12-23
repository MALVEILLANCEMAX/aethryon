import { describe, expect, it } from "vitest";
import { etatDock, vueImport } from "./fluxVue";
import type { EtatFlux, EtatEnvoi, OpEnvoi } from "./flux";
import { instantane, media } from "./essais/fixtures";

const SURVOL_VIDE = { actif: false, provenance: null, chemins: [], classement: null, position: null, zone: null, verdict: null } as EtatFlux["survol"];
const M = media({ id: "1".repeat(40), nom: "Coucher" });
const I = instantane({ medias: [M] });
const enGlisser = (p: Partial<EtatFlux> = {}): EtatFlux => ({ survol: SURVOL_VIDE, glisser: { jeton: "g", ids: [M.id], chemins: [M.chemin], phase: "en-cours" }, operations: [], ...p });
const envoi = (e: EtatEnvoi, id = "op-1"): OpEnvoi => ({ id, le: 0, type: "envoi", ids: [M.id], chutier: null, envoi: e });

describe("fluxVue : état du dock à partir des états RÉELS", () => {
  it("caché hors glisser et sans envoi", () => {
    expect(etatDock({ survol: SURVOL_VIDE, glisser: null, operations: [] }, I, new Map(), 0, false)).toBeNull();
  });
  it("révélée, survolée (« Relâche pour importer »), invalide", () => {
    expect(etatDock(enGlisser(), I, new Map(), 0, false)).toMatchObject({ etat: "revelee", titre: "Envoyer vers Premiere Pro", sousTitre: "Projet : Montage-voyage", accepte: true });
    expect(etatDock(enGlisser(), I, new Map(), 0, true)).toMatchObject({ etat: "survolee", titre: "Relâche pour importer", sousTitre: "dans Montage-voyage" });
    expect(etatDock(enGlisser(), instantane({ medias: [M], projetOuvert: false }), new Map(), 0, true)).toMatchObject({ etat: "invalide", titre: "Aucun projet ouvert", accepte: false });
    expect(etatDock(enGlisser(), instantane({ medias: [M], connecte: false }), new Map(), 0, false)).toMatchObject({ etat: "invalide", horloge: true, accepte: false });
    expect(etatDock(enGlisser(), instantane({ medias: [{ ...M, etat: "en-cours" }] }), new Map(), 0, false)).toMatchObject({ etat: "invalide", titre: "Ce média n'est pas encore prêt" });
  });
  it("les cinq états d'un envoi : envoyé, importé, échec, non connecté, expiré ; durées 1,6 s et 4 s", () => {
    const e = (s: EtatEnvoi): EtatFlux => ({ survol: SURVOL_VIDE, glisser: null, operations: [envoi(s)] });
    expect(etatDock(e({ etat: "envoye", nom: "c" }), I, new Map(), 0, false)).toMatchObject({ etat: "en-cours", titre: "Envoyé au panneau…", envoi: "envoye" });
    const fin = new Map([["op-1", 1000]]);
    expect(etatDock(e({ etat: "importe", nom: "c", message: "1 importé dans « AETHRYON » (Montage-voyage)", le: "" }), I, fin, 2599, false)).toMatchObject({ etat: "reussie", titre: "Importé dans Montage-voyage" });
    expect(etatDock(e({ etat: "importe", nom: "c", message: "m", le: "" }), I, fin, 2600, false)).toBeNull();
    expect(etatDock(e({ etat: "echec", nom: "c", message: "Aucun projet ouvert" }), I, fin, 4999, false)).toMatchObject({ etat: "echec", titre: "Import non effectué", sousTitre: "Aucun projet ouvert" });
    expect(etatDock(e({ etat: "echec", nom: "c", message: "x" }), I, fin, 5000, false)).toBeNull();
    expect(etatDock(e({ etat: "non-connecte", message: "Rien n'a été envoyé.", age: null }), I, fin, 1500, false)).toMatchObject({ etat: "echec", titre: "Rien n'a été envoyé", envoi: "non-connecte" });
    expect(etatDock(e({ etat: "expire", nom: "c", message: "Expirée" }), I, fin, 1500, false)).toMatchObject({ etat: "echec", titre: "Demande expirée", envoi: "expire" });
  });
  it("un nouveau glisser passe avant l'affichage d'un ancien résultat", () => {
    expect(etatDock(enGlisser({ operations: [envoi({ etat: "importe", nom: "c", message: "m", le: "" })] }), I, new Map([["op-1", 0]]), 100, false)?.etat).toBe("revelee");
  });
});

describe("fluxVue : imports", () => {
  it("progression réelle d'après les octets copiés", () => {
    const v = vueImport({ id: "op", le: 0, type: "import", lot: "l", fichiers: [{ chemin: "C:\\a.mp4", nom: "a.mp4", taille: 100, type: "video" }], bilan: null, erreur: null,
      progression: { lot: "l", index: 0, fichiers: 1, nom: "a.mp4", etape: "copie", fait: 25, taille: 100, faitLot: 25, tailleLot: 100 } });
    expect(v).toMatchObject({ progression: 0.25, courant: { nom: "a.mp4", progression: 0.25 }, fini: false });
    expect(vueImport({ id: "op", le: 0, type: "import", lot: "l", fichiers: [], bilan: null, erreur: null, progression: null }).progression).toBeNull();
  });
});
