// Décor de Noël : les mêmes dates que le site (web/src/noel/amorce.js), à l'heure du PC : du 1er décembre au 6 janvier
// compris. Il s'arrête tout seul. Pour l'an prochain : changer ces deux dates. Un interrupteur dans Réglages le coupe.
import { useSyncExternalStore } from "react";

const DEBUT = +new Date(2026, 11, 1);
const FIN = +new Date(2027, 0, 7);
const CLE = "aethryon:noel";

export const enSaison = (t = Date.now()) => t >= DEBUT && t < FIN;
const coupe = () => { try { return localStorage.getItem(CLE) === "non"; } catch { return false; } };
const abonnes = new Set<() => void>();

function poser(): void {
  const el = document.documentElement;
  if (enSaison() && !coupe()) el.setAttribute("data-saison", "noel");
  else el.removeAttribute("data-saison");
  for (const f of abonnes) f();
}

export function demarrerNoel(): void {
  poser();
  // La saison finit pendant que le logiciel est ouvert (il reste souvent ouvert des jours) : relu toutes les heures.
  window.setInterval(() => { if (document.documentElement.hasAttribute("data-saison") !== (enSaison() && !coupe())) poser(); }, 3_600_000);
}

export function useNoel(): boolean {
  return useSyncExternalStore((f) => { abonnes.add(f); return () => abonnes.delete(f); }, () => document.documentElement.getAttribute("data-saison") === "noel");
}

export function choisirNoel(actif: boolean): void {
  try { if (actif) localStorage.removeItem(CLE); else localStorage.setItem(CLE, "non"); } catch { /* pour cette session */ }
  poser();
}
