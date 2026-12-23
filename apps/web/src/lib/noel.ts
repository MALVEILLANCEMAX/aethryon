// Décor de Noël (demande du propriétaire, 2026-12-23) : une couche posée PAR-DESSUS les six thèmes, jamais un thème de
// plus. L'amorce (noel/amorce.js) décide avant le premier rendu, avec les dates ; ici : le lire, le couper, le remettre.
import { useSyncExternalStore } from "react";
import { majCouleurNavigateur } from "./apparence.ts";

const CLE = "aethryon:noel";
const EVENEMENT = "aethryon:saison";
/** Une bourrasque : la neige de l'accueil reprend quelques secondes (la chouette touchée, un fichier prêt). */
export const BOURRASQUE = "aethryon:bourrasque";

type Etat = "hors" | "coupe" | "actif";

function lire(): Etat {
  const s = document.documentElement.getAttribute("data-saison");
  return s === "noel" ? "actif" : s === "noel-coupe" ? "coupe" : "hors";
}
function poser(actif: boolean) {
  document.documentElement.setAttribute("data-saison", actif ? "noel" : "noel-coupe");
  majCouleurNavigateur();
  window.dispatchEvent(new Event(EVENEMENT));
}
function suivre(rappel: () => void): () => void {
  // Coupé ou remis dans un autre onglet : on le suit.
  const stockage = (e: StorageEvent) => { if (e.key === CLE && lire() !== "hors") poser(e.newValue !== "non"); };
  window.addEventListener(EVENEMENT, rappel);
  window.addEventListener("storage", stockage);
  return () => { window.removeEventListener(EVENEMENT, rappel); window.removeEventListener("storage", stockage); };
}

/** `periode` : le réglage se montre ; `actif` : le décor se montre. Pré-rendu : ni l'un ni l'autre. */
export function useNoel(): { periode: boolean; actif: boolean } {
  const e = useSyncExternalStore<Etat>(suivre, lire, () => "hors");
  return { periode: e !== "hors", actif: e === "actif" };
}

export function choisirNoel(actif: boolean): void {
  try {
    if (actif) localStorage.removeItem(CLE);
    else localStorage.setItem(CLE, "non");
  } catch { /* stockage indisponible : le choix vaut pour cette visite */ }
  poser(actif);
}

export function bourrasque(): void { window.dispatchEvent(new Event(BOURRASQUE)); }

// ---- Cadeau du 25 décembre : la fenêtre s'ouvre une fois par jour offert et par appareil. Le jour vient du serveur.
const CLE_CADEAU = "aethryon:cadeau";
export function cadeauAOuvrir(jour: string): boolean {
  try { return localStorage.getItem(CLE_CADEAU) !== jour; } catch { return false; }
}
export function marquerCadeau(jour: string): void {
  try { localStorage.setItem(CLE_CADEAU, jour); } catch { /* stockage indisponible : la fenêtre ne s'ouvre pas (cadeauAOuvrir) */ }
}
