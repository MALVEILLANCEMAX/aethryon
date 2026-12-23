// Ce que montre la petite fenêtre pour chaque état de la mise à jour (règles pures, essayées par vitest).
import { taille } from "../lib/format";
import type { EtatMaj } from "../lib/types";
import type { Humeur } from "../pixel/Chouette";

export interface VueMaj {
  humeur: Humeur;
  vole: boolean;
  titre: string;
  /** Jauge de 0 à 1 ; `null` : ça travaille, sans mesure. */
  p: number | null;
  detail: string;
  /** « plus-tard » : on peut ouvrir AETHRYON sans attendre. « erreur » : réessayer, ou ouvrir quand même. */
  boutons: "plus-tard" | "erreur" | null;
}

export function vueMaj(m: EtatMaj | null): VueMaj {
  switch (m?.phase) {
    case "telechargement":
      return { humeur: "contente", vole: true, titre: "Téléchargement", p: m.total ? Math.min(1, m.fait / m.total) : null, detail: m.total ? `${taille(m.fait)} sur ${taille(m.total)}` : "Connexion", boutons: "plus-tard" };
    case "verification":
      return { humeur: "concentree", vole: false, titre: "Vérification", p: 1, detail: "Presque fini", boutons: null };
    case "installation":
      return { humeur: "concentree", vole: false, titre: "Installation", p: null, detail: "AETHRYON se rouvre tout seul", boutons: null };
    case "erreur":
      return { humeur: "perplexe", vole: false, titre: m.version ? "Mise à jour ratée" : "Ça n'a pas marché", p: null, detail: m.message ?? "Quelque chose n'a pas marché.", boutons: "erreur" };
    case "a-jour": case "repos":
      return { humeur: "contente", vole: false, titre: "C'est à jour", p: 1, detail: "AETHRYON s'ouvre", boutons: null };
    default:
      return { humeur: "curieuse", vole: false, titre: "Un instant", p: null, detail: "Recherche de mises à jour", boutons: null };
  }
}
