// Trois petits états lus partout : le moteur de conversion de ce PC, la mise à jour, et le profil (nom, portrait). Le cœur
// Rust prévient à chaque changement (événements « moteur » et « maj ») : aucune relecture régulière.
import { useSyncExternalStore } from "react";
import { api, evenements } from "./api";
import type { EtatMaj, EtatMoteur, Profil } from "./types";

function magasin<T>(initial: T) {
  let valeur = initial;
  const abonnes = new Set<() => void>();
  const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };
  const lire = () => valeur;
  return { lire, poser: (v: T) => { valeur = v; for (const f of abonnes) f(); }, utiliser: () => useSyncExternalStore(abonner, lire) };
}

const moteur = magasin<EtatMoteur | null>(null);
const maj = magasin<EtatMaj | null>(null);
const profil = magasin<Profil>({ nom: null, image: null });

export const useMoteur = moteur.utiliser;
export const useMaj = maj.utiliser;
export const useProfil = profil.utiliser;
export const definirProfil = profil.poser;

let demarre = false;
export function demarrerLocal(): void {
  if (demarre || !("__TAURI_INTERNALS__" in window)) return;
  demarre = true;
  void evenements.moteur(moteur.poser);
  void evenements.maj(maj.poser);
  api.moteurEtat().then(moteur.poser).catch(() => {});
  api.majEtat().then(maj.poser).catch(() => {});
  api.profil().then(profil.poser).catch(() => {});
}
