import { describe, expect, it } from "vitest";
import { decompter, filtrer, progressionMedia, selectionner, trier } from "./bibliotheque";
import { liaison, versionCourte } from "./liaison";
import type { Instantane, Media } from "./types";

function media(p: Partial<Media>): Media {
  return {
    id: p.id ?? "a".repeat(40), chemin: `C:\\M\\${p.nom ?? "x"}.${p.ext ?? "mp4"}`, nom: "x", ext: "mp4", type: "video", taille: 1, ajouteLe: "2026-10-18T01:00:00Z",
    modifieLe: "2026-10-18T01:00:00Z", duree: null, largeur: null, hauteur: null, ips: null, codecVideo: null, codecAudio: null, miniature: null,
    etat: "disponible", premiereCompatible: null, origine: { plateforme: "local", titre: null }, ...p,
  };
}

const M = [
  media({ id: "1".repeat(40), nom: "Coucher de soleil sur la côte", ajouteLe: "2026-10-18T01:12:00Z", taille: 845654, duree: 12 }),
  media({ id: "2".repeat(40), nom: "Nappe sonore — côte", ext: "wav", type: "audio", ajouteLe: "2026-10-17T22:40:00Z", taille: 2300000, duree: 12 }),
  media({ id: "3".repeat(40), nom: "AETHRYON — Le Passage (V3.5)", etat: "en-cours", ajouteLe: "2026-10-18T01:18:00Z", taille: 14_900_000 }),
  media({ id: "4".repeat(40), nom: "Rushes plage", etat: "introuvable", ajouteLe: "2026-10-10T10:00:00Z", duree: 24 }),
  media({ id: "5".repeat(40), nom: "Affiche", ext: "png", type: "image", ajouteLe: "2026-10-16T10:00:00Z" }),
];

describe("bibliothèque", () => {
  it("recherche sans accents ni casse, mot par mot", () => {
    expect(filtrer(M, "tout", "COTE soleil")).toEqual([M[0]]);
    expect(filtrer(M, "tout", "coucher wav")).toEqual([]);
    expect(filtrer(M, "tout", ".wav")).toEqual([M[1]]);
    expect(filtrer(M, "audio", "").map((m) => m.nom)).toEqual(["Nappe sonore — côte"]);
    expect(filtrer(M, "tout", "côte")).toHaveLength(2);
  });
  it("tri", () => {
    expect(trier(M, "ajout")[0].nom).toBe("AETHRYON — Le Passage (V3.5)");
    expect(trier(M, "nom")[0].nom).toBe("AETHRYON — Le Passage (V3.5)");
    expect(trier(M, "taille")[0].nom).toBe("AETHRYON — Le Passage (V3.5)");
    expect(trier(M, "duree")[0].nom).toBe("Rushes plage");
  });
  it("décompte", () => {
    expect(decompter(M)).toEqual({ tout: 5, video: 3, audio: 1, image: 1, disponibles: 3, enCours: 1, aVerifier: 1 });
  });
  it("progression d'un média relié à un transfert", () => {
    const t = { schema: 1, id: "j", titre: null, plateforme: "youtube", format: "mp4", etat: "telechargement" as const, progression: 0.64,
      fichierAttendu: "aethryon — le passage (v3.5).MP4", chemin: null, erreur: null, majLe: "" };
    expect(progressionMedia(M[2], [t])).toBe(0.64);
    expect(progressionMedia(M[0], [t])).toBeNull();
  });
  it("sélection multiple façon Explorateur", () => {
    const ordre = ["a", "b", "c", "d"];
    expect(selectionner([], ordre, "b", "simple", null)).toEqual(["b"]);
    expect(selectionner(["b"], ordre, "d", "bascule", "b")).toEqual(["b", "d"]);
    expect(selectionner(["b", "d"], ordre, "d", "bascule", "b")).toEqual(["b"]);
    expect(selectionner(["b"], ordre, "d", "plage", "b")).toEqual(["b", "c", "d"]);
    expect(selectionner(["c"], ordre, "a", "plage", "c")).toEqual(["a", "b", "c"]);
  });
});

const CEP = { dossier: "C:\\Users\\Élodie\\AppData\\Roaming\\Adobe\\CEP\\extensions\\fr.aethryon.premiere", version: "2.0.1", libelle: "Panneau AETHRYON 2.0.1 installé" };

function inst(p: Partial<Instantane> = {}): Instantane {
  return {
    version: "1.0.0-beta.1", plateforme: "windows",
    config: { schema: 1, dossierMedias: "C:\\M", dossiersSurveilles: ["C:\\M"], surveillance: true, demarrageAuto: false, notifications: { mediaPret: true, importReussi: false, erreurs: true },
      theme: "systeme", reduireAnimations: "systeme", importAuto: false, chutierParDefaut: "aethryon", premiere: { ccxInstalle: "1.0.0-beta.1", installeLe: "2026-10-18T00:00:00Z" } },
    racine: "C:\\R", index: { schema: 1, misAJour: "", dossiers: [], medias: M }, transferts: [],
    liaison: { connecte: false, age: null, panneau: null }, imports: { schema: 1, imports: {} },
    premiere: { installations: [], principale: { exe: "C:\\P\\Adobe Premiere Pro.exe", dossier: "C:\\P", version: "26.5.2.13", compatible: true, glisser: false, beta: false, source: "dossier" }, cherche: [], enCours: false },
    panneauCep: CEP, nativeMessaging: [],
    erreursDossiers: [], resultats: [], enAttente: [], ...p,
  };
}

describe("liaison avec Premiere Pro (aucun état supposé)", () => {
  it("connecté seulement si le panneau bat", () => {
    const b = { schema: 1, version: "1.0.0-beta.1", battement: "2026-10-18T03:00:00Z", premiereVersion: "26.5.2", projetOuvert: true, projet: "Montage-voyage", visible: true };
    expect(liaison(inst({ liaison: { connecte: true, age: 1, panneau: b } }))).toEqual({ statut: "connecte", version: "26.5.2" });
    expect(liaison(inst({ liaison: { connecte: false, age: 30, panneau: b } })).statut).toBe("panneau-ferme");
  });
  it("introuvable, trop ancien, non installé", () => {
    expect(liaison(inst({ premiere: { installations: [], principale: null, cherche: [], enCours: null } })).statut).toBe("introuvable");
    const vieux = inst();
    vieux.premiere.principale = { ...vieux.premiere.principale!, version: "25.2.1", compatible: false };
    expect(liaison(vieux).statut).toBe("incompatible");
    const sans = inst({ panneauCep: null });
    expect(sans.config.premiere.ccxInstalle).toBe("1.0.0-beta.1");
    expect(liaison(sans)).toMatchObject({ statut: "panneau-absent" });
    expect(liaison(inst())).toMatchObject({ statut: "panneau-ferme", version: versionCourte("26.5.2.13") });
    expect(versionCourte("26.5.2.13")).toBe("26.5.2");
    expect(liaison(inst({ plateforme: "autre", premiere: { installations: [], principale: null, cherche: [], enCours: null } })).statut).toBe("inconnu");
  });
});
