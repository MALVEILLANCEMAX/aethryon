// Ce que « supprimer » veut dire dans AETHRYON Tools (adaptateurs de ui/suppression). Un média de « Tes médias » ou un
// export du Studio est un travail d'ytapi : DELETE /api/outils/medias/:id (account) → DELETE /jobs/:id?with_exports=true
// (ytapi) le retire de la mémoire du serveur, ARRÊTE le travail s'il tourne encore et EFFACE son dossier (fichiers du
// média et de ses exports). Rien n'est mis de côté : il n'existe aucune restauration côté serveur.
//
// D'où le mode « differee » : pendant la période d'annulation, RIEN n'est envoyé — le fichier est intact sur le serveur,
// « Annuler » est donc une vraie annulation (aucune restauration à faire). À l'échéance, la suppression part ; son
// échec ramène la ligne avec le message du serveur. Page cachée, fermée ou quittée : la suppression part aussitôt
// (keepalive), et un journal local la termine à la visite suivante si même cela a échoué (ui/suppression/controleur.ts).
// Les règles de conservation ne changent pas : un média non supprimé est effacé à son heure, comme avant.
import { ApiError } from "../lib/api.ts";
import type { AdaptateurSuppression } from "../ui/suppression/controleur.ts";
import { deleteJob } from "./api.ts";

/** Le travail n'existe plus (expiré, déjà supprimé ailleurs) : la suppression a son effet, la ligne peut partir. */
const dejaAbsent = (e: unknown) => e instanceof ApiError && e.status === 404;
const message = (e: unknown) => (e instanceof ApiError ? e.message : "La suppression n'a pas abouti : réessaie.");

/** « Tes médias » (/outils) : le média et ses exports. Après confirmation, la liste est relue (le serveur fait foi). */
export const adaptateurMedias = (relire: () => void): AdaptateurSuppression => ({
  cle: "outils-media",
  mode: "differee",
  supprimer: async (id, o) => { await deleteJob(id, o.keepalive); },
  dejaAbsent,
  message,
  apres: () => relire(),
});

/** Exports d'un média (Studio, onglet « Exports ») : un export prêt se supprime avec « Annuler » possible ; un export
 *  en cours s'ARRÊTE (mode « immediate » demandé par la carte : rien à rétablir, un arrêt ne se reprend pas). */
export const adaptateurExports = (oublier: (id: string) => void): AdaptateurSuppression => ({
  cle: "outils-export",
  mode: "differee",
  supprimer: async (id, o) => { await deleteJob(id, o.keepalive); },
  dejaAbsent,
  message,
  apres: (id) => oublier(id),
});
