// Deux thèmes seulement : Nuit (par défaut) et Jour. Et « Animations » : suit Windows, ou coupé.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Animations } from "../lib/types";

export type Theme = "nuit" | "jour";
const CLE = "aethryon:theme";
const abonnes = new Set<() => void>();
const el = () => document.documentElement;
const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };

export const theme = (): Theme => (el().getAttribute("data-theme") === "jour" ? "jour" : "nuit");

/** Fond natif de la fenêtre = fond du thème (aucune bande d'une autre couleur pendant un redimensionnement). */
export function poserFond(): void {
  const c = getComputedStyle(el()).getPropertyValue("--c-fond").trim();
  if (/^#[0-9a-f]{6}$/i.test(c)) invoke("fenetre_fond", { couleur: c }).catch(() => {});
}

export function choisirTheme(t: Theme): void {
  if (t === "jour") el().setAttribute("data-theme", "jour");
  else el().removeAttribute("data-theme");
  try { localStorage.setItem(CLE, t); } catch { /* pour cette session */ }
  poserFond();
  for (const f of abonnes) f();
}

export const useTheme = (): Theme => useSyncExternalStore(abonner, theme);

// ---- Animations ------------------------------------------------------------------------------------------------------
let choix: Animations = "systeme";
let windows: MediaQueryList | null = null;

export const calme = (): boolean => choix === "oui" || (choix === "systeme" && !!windows?.matches);

function poserCalme(): void {
  if (calme()) el().setAttribute("data-calme", "");
  else el().removeAttribute("data-calme");
  for (const f of abonnes) f();
}

export function appliquerAnimations(a: Animations): void {
  if (a === choix) return;
  choix = a;
  poserCalme();
}

export function demarrerTheme(): void {
  try {
    windows = window.matchMedia("(prefers-reduced-motion: reduce)");
    windows.addEventListener("change", poserCalme);
  } catch { windows = null; }
  poserCalme();
  poserFond();
}

/** Vrai : rien ne bouge (réglage « Animations » ou Windows). */
export const useCalme = (): boolean => useSyncExternalStore(abonner, calme);
