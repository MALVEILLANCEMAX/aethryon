// Machine à états d'une suppression, PURE (ni React, ni réseau, ni horloge : tout arrive par les événements). Un état
// par élément, indépendant des autres : supprimer A puis B, annuler A, ne touche jamais à B. Chaque demande reçoit un
// numéro d'opération ; une réponse ou une échéance qui porte un ancien numéro est ignorée (une réponse tardive ne
// réactive jamais une suppression annulée).
//
// Trois façons de supprimer, selon ce que le serveur permet vraiment (le mode est celui de l'adaptateur) :
//   - « differee » : rien n'est envoyé pendant la période d'annulation ; « Annuler » consiste à ne rien envoyer (l'élément
//     n'a jamais quitté le serveur). À l'échéance, la vraie suppression part ; son échec ramène la ligne, avec l'erreur.
//       idle → undoable → committing → exiting → removed          (annulation : undoable → idle)
//   - « serveur » : le serveur met l'élément de côté (corbeille) et sait le rétablir pendant la période.
//       idle → requesting → undoable → (échéance) exiting → removed ; annulation : undoable → restoring → idle
//   - « immediate » : suppression définitive, sans retour possible (la surface la fait confirmer AVANT, s'il le faut) ;
//     aucun « Annuler » n'est jamais montré.
//       idle → committing → exiting → removed
// Un échec mène à « error » (la ligne reste, avec le message) ; une nouvelle demande repart de là.

export type PhaseSuppression = "idle" | "requesting" | "undoable" | "restoring" | "committing" | "exiting" | "removed" | "error";
export type ModeSuppression = "differee" | "serveur" | "immediate";

export interface EtatSuppression {
  id: string;
  phase: PhaseSuppression;
  mode: ModeSuppression;
  /** Numéro de l'opération en cours pour CET élément (croissant). */
  operation: number;
  /** Nom montré et annoncé (« «Moodboard.png» supprimé »). */
  libelle: string;
  /** Fin de la période d'annulation (ms) — phase « undoable », période en cours. */
  echeance?: number;
  /** Période suspendue (focus clavier dans la capsule) : temps qu'il restait (ms). */
  reste?: number;
  /** Durée totale de la période (pour la jauge). */
  duree?: number;
  /** Ce qui a échoué et pourquoi (texte du serveur) : phase « error » (suppression manquée, la ligne est rendue), ou
   *  « undoable » après un rétablissement manqué (l'élément reste mis de côté, « Annuler » peut être retenté). */
  echec?: "suppression" | "restauration";
  erreur?: string;
}

export type Evenement =
  /** Demande de suppression (clic sur la corbeille, ou confirmation pour le mode « immediate »). */
  | { type: "demander"; id: string; libelle: string; mode: ModeSuppression; operation: number; maintenant: number; delai: number }
  /** Mode « serveur » : la mise de côté est acceptée, la période d'annulation commence. */
  | { type: "accepter"; id: string; operation: number; maintenant: number; delai: number }
  /** « Annuler ». */
  | { type: "annuler"; id: string; maintenant: number }
  /** Mode « serveur » : l'élément est rétabli. */
  | { type: "restaurer"; id: string; operation: number }
  /** Fin de la période d'annulation. */
  | { type: "expirer"; id: string; operation: number }
  /** La suppression définitive est confirmée par le serveur. */
  | { type: "confirmer"; id: string; operation: number }
  /** Un appel au serveur a échoué. `minimum` : temps d'annulation rendu après un rétablissement manqué (ms). */
  | { type: "echouer"; id: string; operation: number; message: string; maintenant: number; minimum: number }
  /** L'animation de sortie est finie : la ligne quitte la liste. */
  | { type: "sortir"; id: string; operation: number }
  | { type: "suspendre"; id: string; maintenant: number }
  | { type: "reprendre"; id: string; maintenant: number; minimum: number }
  /** L'erreur affichée est lue (ou une nouvelle action la remplace). */
  | { type: "effacer"; id: string }
  /** L'élément n'est plus dans les données : son état est oublié (sauf pendant sa sortie). */
  | { type: "oublier"; id: string };

export type Etats = ReadonlyMap<string, EtatSuppression>;

/** Phase d'un élément (sans état : « idle »). */
export const phaseDe = (etats: Etats, id: string): PhaseSuppression => etats.get(id)?.phase ?? "idle";

/** La capsule recouvre-t-elle la ligne ? Jamais pour une suppression définitive (mode « immediate ») : sans retour
 *  possible, pas de capsule « Annuler » ; la ligne montre seulement qu'elle attend le serveur, puis sort. */
export const capsuleVisible = (p: PhaseSuppression, mode: ModeSuppression = "differee") =>
  mode !== "immediate" && (p === "requesting" || p === "undoable" || p === "restoring" || p === "committing");

/** L'élément compte-t-il encore dans la vue (compteur) ? Pendant la période d'annulation, la ligne garde sa place : elle
 *  compte (comme dans la référence, le nombre ne baisse qu'au retrait). */
export const compte = (p: PhaseSuppression) => p !== "exiting" && p !== "removed";

/** « Annuler » est-il possible maintenant ? (Jamais après l'échéance : un clic tardif ne restaure rien.) */
export const annulable = (e: EtatSuppression | undefined) => !!e && e.phase === "undoable" && e.mode !== "immediate";

function avec(etats: Etats, e: EtatSuppression): Map<string, EtatSuppression> {
  const m = new Map(etats);
  m.set(e.id, e);
  return m;
}
function sans(etats: Etats, id: string): Map<string, EtatSuppression> {
  const m = new Map(etats);
  m.delete(id);
  return m;
}

/** Applique un événement. Renvoie le MÊME objet quand rien ne change (événement hors de propos ou périmé). */
export function reduire(etats: Etats, ev: Evenement): Etats {
  const e = etats.get(ev.id);
  const courant = (op: number) => !!e && e.operation === op;
  switch (ev.type) {
    case "demander": {
      // Une ligne déjà en cours de suppression ne repart pas ; une ligne en erreur, oui.
      if (e && e.phase !== "idle" && e.phase !== "error") return etats;
      const base = { id: ev.id, mode: ev.mode, operation: ev.operation, libelle: ev.libelle };
      if (ev.mode === "differee") return avec(etats, { ...base, phase: "undoable", echeance: ev.maintenant + ev.delai, duree: ev.delai });
      if (ev.mode === "serveur") return avec(etats, { ...base, phase: "requesting" });
      return avec(etats, { ...base, phase: "committing" });
    }
    case "accepter":
      if (!courant(ev.operation) || e!.phase !== "requesting") return etats;
      return avec(etats, { ...e!, phase: "undoable", echeance: ev.maintenant + ev.delai, duree: ev.delai });
    case "annuler":
      if (!annulable(e)) return etats;
      // Différée : rien n'a été envoyé, l'élément est intact → retour immédiat. Serveur : il faut le rétablir (le temps
      // qui restait est gardé, au cas où le rétablissement échoue).
      if (e!.mode === "differee") return sans(etats, ev.id);
      return avec(etats, { ...e!, phase: "restoring", reste: e!.reste ?? Math.max(0, (e!.echeance ?? ev.maintenant) - ev.maintenant), echeance: undefined, echec: undefined, erreur: undefined });
    case "restaurer":
      if (!courant(ev.operation) || e!.phase !== "restoring") return etats;
      return sans(etats, ev.id);
    case "expirer":
      if (!courant(ev.operation) || e!.phase !== "undoable") return etats;
      // Différée : la vraie suppression part maintenant. Serveur : elle est déjà faite (corbeille), la ligne sort.
      return avec(etats, { ...e!, phase: e!.mode === "serveur" ? "exiting" : "committing", echeance: undefined, reste: undefined });
    case "confirmer":
      if (!courant(ev.operation) || e!.phase !== "committing") return etats;
      return avec(etats, { ...e!, phase: "exiting" });
    case "echouer": {
      if (!courant(ev.operation)) return etats;
      if (e!.phase === "restoring") {
        // Le rétablissement a échoué : l'élément reste mis de côté. On ne prétend pas l'avoir rendu : la capsule revient,
        // avec le message, et la période reprend (au moins `minimum`) — « Annuler » peut être retenté, sinon la
        // suppression suit son cours.
        return avec(etats, { ...e!, phase: "undoable", echec: "restauration", erreur: ev.message, echeance: ev.maintenant + Math.max(ev.minimum, e!.reste ?? 0), reste: undefined });
      }
      if (e!.phase !== "requesting" && e!.phase !== "committing") return etats;
      return avec(etats, { ...e!, phase: "error", echec: "suppression", erreur: ev.message, echeance: undefined, reste: undefined });
    }
    case "sortir":
      if (!courant(ev.operation) || e!.phase !== "exiting") return etats;
      return avec(etats, { ...e!, phase: "removed" });
    case "suspendre":
      if (!e || e.phase !== "undoable" || e.echeance === undefined) return etats;
      return avec(etats, { ...e, echeance: undefined, reste: Math.max(0, e.echeance - ev.maintenant) });
    case "reprendre":
      if (!e || e.phase !== "undoable" || e.reste === undefined) return etats;
      return avec(etats, { ...e, echeance: ev.maintenant + Math.max(ev.minimum, e.reste), reste: undefined });
    case "effacer":
      if (!e || e.phase !== "error") return etats;
      return sans(etats, ev.id);
    case "oublier":
      // Pendant sa sortie, la ligne finit son animation même si les données l'ont déjà retirée.
      if (!e || e.phase === "exiting") return etats;
      return sans(etats, ev.id);
  }
}

/** Prochaine échéance parmi les périodes en cours (ms), ou null. */
export function prochaineEcheance(etats: Etats): number | null {
  let min: number | null = null;
  for (const e of etats.values()) if (e.phase === "undoable" && e.echeance !== undefined && (min === null || e.echeance < min)) min = e.echeance;
  return min;
}

/** Éléments dont la période est finie à `maintenant`. */
export function echus(etats: Etats, maintenant: number): EtatSuppression[] {
  return [...etats.values()].filter((e) => e.phase === "undoable" && e.echeance !== undefined && e.echeance <= maintenant);
}
