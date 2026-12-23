// L'historique des conversions, prêt à afficher (règles pures, essayées par vitest). Rien n'est inventé : octets, débit et
// progression sont ceux que mesure le cœur ; sans mesure, la jauge dit seulement « ça travaille ».
import { taille, typo } from "./format";
import { hote, nomDuSite, nomPlateforme } from "./liens";
import type { EtatMoteur, Transfert } from "./types";

export type Format = "mp4" | "mp3";
export type EtatLigne = "cours" | "pret" | "erreur";
export interface Ligne {
  t: Transfert;
  etat: EtatLigne;
  titre: string;
  site: string | null;
  format: string;
  /** 0 à 1 ; null : en cours, sans mesure. */
  fraction: number | null;
  /** Ce qui se passe (en cours) ou ce qui n'a pas marché (erreur). */
  detail: string | null;
  debit: string | null;
}

export const enCours = (t: Transfert) => t.etat !== "pret" && t.etat !== "erreur";
const date = (t: Transfert) => Date.parse(t.creeLe ?? t.majLe) || 0;

function progres(t: Transfert, m: EtatMoteur | null): { fraction: number | null; detail: string; debit: string | null } {
  if (t.etat === "attente") {
    const prepare = t.moteur === "pc" && m?.etat === "installation";
    return { fraction: null, detail: prepare ? "Ton PC se prépare" : t.titre ? "En attente" : "Lecture de la page", debit: null };
  }
  if (t.etat === "conversion") return { fraction: t.progression, detail: t.moteur === "serveur" ? "Conversion sur aethryon.fr" : t.format === "mp3" ? "Passage en MP3" : "Assemblage", debit: null };
  const octets = t.recus == null ? "Téléchargement" : t.total ? `${taille(t.recus)} sur ${taille(t.total)}` : taille(t.recus);
  return { fraction: t.progression ?? (t.recus != null && t.total ? t.recus / t.total : null), detail: t.pause ? "En pause" : octets, debit: !t.pause && t.vitesse ? `${taille(t.vitesse)}/s` : null };
}

/** En cours d'abord, puis du plus récent au plus ancien. Une conversion annulée ne reste pas dans la liste. */
export function lignes(transferts: readonly Transfert[], m: EtatMoteur | null): Ligne[] {
  return transferts
    .filter((t) => !(t.etat === "erreur" && t.code === "annule"))
    .map((t): Ligne => {
      const etat: EtatLigne = t.etat === "pret" ? "pret" : t.etat === "erreur" ? "erreur" : "cours";
      const p = etat === "cours" ? progres(t, m) : { fraction: null, detail: etat === "erreur" ? t.erreur ?? "La conversion n'a pas abouti." : t.avis ?? null, debit: null };
      return {
        t, etat, ...p, detail: p.detail && typo(p.detail),
        titre: t.titre ?? t.fichierAttendu?.replace(/\.[a-z0-9]{2,4}$/i, "") ?? (t.lien && hote(t.lien)) ?? "Conversion",
        site: (t.lien && nomDuSite(t.lien)) || nomPlateforme(t.plateforme),
        format: (t.format ?? "").toUpperCase(),
      };
    })
    .sort((a, b) => Number(b.etat === "cours") - Number(a.etat === "cours") || date(b.t) - date(a.t));
}

/** Ce que le serveur sait convertir (docs/CATALOGUE-PLATEFORMES.json ; essai de parité dans conversions.test.ts). */
export const SITES_DU_SERVEUR: readonly string[] = ["YouTube", "TikTok", "X", "Bluesky", "Wikimedia Commons"];
const AIDE_DU_SERVEUR = new Set(["moteur_absent", "robot", "region", "interne"]);
/** « Passer par le serveur » n'est proposé que s'il a une chance d'aider. */
export const serveurPeutAider = (l: Ligne) => l.etat === "erreur" && l.t.moteur === "pc" && !!l.t.lien && !!l.site && SITES_DU_SERVEUR.includes(l.site) && AIDE_DU_SERVEUR.has(l.t.code ?? "");

export const lireFormat = (): Format => { try { return localStorage.getItem("aethryon:format") === "mp3" ? "mp3" : "mp4"; } catch { return "mp4"; } };
export const garderFormat = (f: Format) => { try { localStorage.setItem("aethryon:format", f); } catch { /* pour cette session */ } };
