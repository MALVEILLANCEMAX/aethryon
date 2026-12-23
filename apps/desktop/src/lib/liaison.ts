// État de la liaison avec Premiere Pro, déduit uniquement de faits réels (battement du panneau, détection de l'exe).
// Rien n'est supposé.
import type { Instantane } from "./types";

export type StatutPremiere = "connecte" | "panneau-ferme" | "panneau-absent" | "incompatible" | "introuvable" | "inconnu";

/** `version` : lue dans l'exe de Premiere, ou rapportée par le panneau. */
export interface Liaison { statut: StatutPremiere; version: string | null }

/** Version courte « 26.5.2 » à partir de « 26.5.2.13 ». */
export const versionCourte = (v: string | null | undefined): string | null => (v ? v.split(".").slice(0, 3).join(".") : null);

export function liaison(i: Instantane): Liaison {
  const p = i.premiere.principale, b = i.liaison.panneau;
  const version = versionCourte(b?.premiereVersion ?? p?.version ?? null);
  if (i.liaison.connecte && b) return { statut: "connecte", version };
  if (!p) return { statut: i.plateforme === "windows" ? "introuvable" : "inconnu", version: null };
  if (p.compatible === false) return { statut: "incompatible", version };
  return { statut: i.panneauCep ? "panneau-ferme" : "panneau-absent", version };
}
