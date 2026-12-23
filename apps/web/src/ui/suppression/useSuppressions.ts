// Liaison React du contrôleur de suppressions d'une liste : un contrôleur par liste (état de chaque élément), relié à
// la vie de la page — une page cachée, fermée ou quittée envoie aussitôt les suppressions qui attendaient (controleur.ts).
// Les annonces aux lecteurs d'écran sont tirées des VRAIES transitions (une phrase par changement, jamais par image).
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { ControleurSuppressions, type AdaptateurSuppression } from "./controleur.ts";
import type { EtatSuppression, Etats, PhaseSuppression } from "./machine.ts";

const NB = " ";

/** La phrase dite quand un élément change de phase (null : rien à dire). */
function annonce(e: EtatSuppression, avant: PhaseSuppression): string | null {
  const nom = `«${NB}${e.libelle}${NB}»`;
  if (e.phase === "undoable" && e.echec === "restauration") return `${nom} n'a pas pu être rétabli${NB}: ${e.erreur ?? ""}`;
  if (e.phase === "undoable") return `${nom} supprimé. Annuler est possible pendant ${Math.round((e.duree ?? 0) / 1000)}${NB}secondes.`;
  if (e.phase === "idle" && (avant === "undoable" || avant === "restoring")) return `${nom} rétabli.`;
  if (e.phase === "error") return `Suppression impossible${NB}: ${e.erreur ?? ""}`;
  if (e.phase === "exiting" && avant === "committing" && e.mode === "immediate") return `${nom} supprimé.`;
  return null;
}

export interface Suppressions {
  etats: Etats;
  controleur: ControleurSuppressions;
  /** Dernière phrase pour la région « polite » de la liste. */
  annonce: string;
}

export function useSuppressions(adaptateur: AdaptateurSuppression): Suppressions {
  const [controleur] = useState(() => new ControleurSuppressions(adaptateur));
  const [phrase, setPhrase] = useState("");
  useLayoutEffect(() => { controleur.regler(adaptateur); });
  const etats = useSyncExternalStore(controleur.abonner, controleur.instantane, controleur.instantane);

  useEffect(() => {
    controleur.surTransition = (e, avant) => { const t = annonce(e, avant); if (t) setPhrase(t); };
    controleur.activer();
    controleur.reprendreJournal();
    // Page cachée (onglet, application sur téléphone) ou fermée : plus rien ne garantit que la page vivra jusqu'à
    // l'échéance → ce qui attendait part maintenant, en requêtes qui survivent à la page.
    const cachee = () => { if (document.visibilityState === "hidden") controleur.vider(true); };
    const fermee = () => controleur.vider(true);
    document.addEventListener("visibilitychange", cachee);
    window.addEventListener("pagehide", fermee);
    return () => {
      document.removeEventListener("visibilitychange", cachee);
      window.removeEventListener("pagehide", fermee);
      controleur.surTransition = null;
      controleur.desactiver(); // page quittée dans l'application : rien n'est perdu
    };
  }, [controleur]);

  return { etats, controleur, annonce: phrase };
}
