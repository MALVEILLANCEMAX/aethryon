// Compte relié à ce PC. La clé reste dans le cœur Rust : elle n'est dans aucun de ces états. `compte_etat` au démarrage,
// puis chaque événement « compte » du cœur (code de liaison, accord donné, clé révoquée).
import { useSyncExternalStore } from "react";
import { api, evenements } from "./api";
import type { EtatCompte } from "./types";

let etat: EtatCompte | null = null;
let demarre = false;
const abonnes = new Set<() => void>();
const lire = () => etat;
const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };

export function definirCompte(e: EtatCompte): void {
  etat = e;
  for (const f of abonnes) f();
}
export const useCompte = (): EtatCompte | null => useSyncExternalStore(abonner, lire);

export function demarrerCompte(): void {
  if (demarre || !("__TAURI_INTERNALS__" in window)) return;
  demarre = true;
  void evenements.compte(definirCompte);
  api.compteEtat().then(definirCompte).catch(() => {});
}
