// Ce qu'on peut faire d'un média (règles pures) : le menu, et les refus expliqués.
import type { ElementMenu } from "../pixel/superpositions";
import type { Media } from "../lib/types";

/** Trouvé par la recherche sur les disques, hors des dossiers suivis : Premiere ne peut pas l'importer tel quel. */
export const ailleurs = (m: Media) => !!m.indexe && !m.indexe.sources.includes("bibliotheque");
export const PAS_PRET = "Pas encore prêt";

export function elementsMenu(m: Media, nombre: number): ElementMenu[] {
  const dispo = m.etat === "disponible";
  const importer: ElementMenu = ailleurs(m)
    ? { id: "suivre", libelle: "Suivre ce dossier", icone: "plus", separateurAvant: true, desactive: !m.indexe!.dossier }
    : { id: "importer", libelle: "Envoyer dans Premiere Pro", icone: "externe", kbd: "Ctrl I", separateurAvant: true, desactive: !dispo, raison: PAS_PRET };
  if (nombre > 1) {
    return [{ ...importer, id: "importer", libelle: "Envoyer dans Premiere Pro", icone: "externe", kbd: "Ctrl I", separateurAvant: false, desactive: !dispo },
      { id: "copier", libelle: "Copier les chemins", icone: "lien", kbd: "Ctrl Maj C" }, { id: "rien", libelle: "Ne rien sélectionner", icone: "croix", kbd: "Échap", separateurAvant: true }];
  }
  return [
    { id: "apercu", libelle: "Aperçu", icone: "lecture", kbd: "Entrée", desactive: !dispo, raison: PAS_PRET },
    { id: "ouvrir", libelle: "Ouvrir", icone: "externe", desactive: !dispo, raison: PAS_PRET },
    { id: "explorateur", libelle: "Voir dans le dossier", icone: "dossier", desactive: m.etat === "introuvable", raison: "Le fichier a été déplacé ou renommé" },
    { id: "copier", libelle: "Copier le chemin", icone: "lien", kbd: "Ctrl Maj C" },
    importer,
  ];
}
