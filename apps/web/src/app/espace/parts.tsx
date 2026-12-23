// Petits éléments de l'espace personnel : repère d'étape, frise de points du quota, dates relatives à venir.
import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "../../lib/cn.ts";
import { DUR } from "../../lib/motion.ts";
import type { StepState } from "../../lib/onboarding.ts";
import { IconCheck } from "../../ui/Icon.tsx";

/** Repère d'une étape (espace.css, .es-repere) : or plein et coché si faite, liseré d'or si en cours, creux si à venir. */
export function StepMarker({ state, n, small = false, label, className }: { state: StepState; n: number; small?: boolean; label?: string; className?: string }) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-state={state}
      className={cn("es-repere", small && "es-repere--petit", className)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span aria-hidden key={state === "done" ? "fait" : "numero"} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: DUR.micro }}>
          {state === "done" ? <IconCheck size={small ? 15 : 17} /> : n}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Frise du quota du jour (la trame de points de l'accueil) : un point par conversion jusqu'à 30, sinon quarante points
 * allumés au prorata ; l'or pour l'utilisé. Décorative : les nombres sont toujours écrits à côté.
 */
export function Pips({ used, total, className }: { used: number; total: number; className?: string }) {
  const n = Math.max(0, total);
  // Mise à jour en direct : les points s'allument un à un (40 ms d'écart) depuis l'ancienne valeur ; à la remise à zéro,
  // ils s'éteignent de droite à gauche (délais écrits par CSSOM, jamais dans le HTML).
  const before = useRef(used);
  const from = before.current;
  useEffect(() => { before.current = used; }, [used]);
  if (n > 0 && n <= 30) {
    return (
      <span aria-hidden className={cn("es-points", className)} data-pips={n}>
        {Array.from({ length: n }, (_, i) => (
          <span key={i} data-on={i < used ? "" : undefined}
            style={i >= Math.min(from, used) && i < Math.max(from, used) ? { transitionDelay: `${(used > from ? i - from : from - 1 - i) * 40}ms` } : undefined} />
        ))}
      </span>
    );
  }
  const N = 40;
  const lit = n > 0 ? Math.min(N, Math.round((used / n) * N)) : 0;
  return (
    <span aria-hidden className={cn("es-points es-points--long", className)} data-pips-prorata={n}>
      {Array.from({ length: N }, (_, i) => <span key={i} data-on={i < lit ? "" : undefined} />)}
    </span>
  );
}

const NB = " ";

/** « dans 25 min », « dans 6 h 05 » ; null si l'instant est passé ou illisible. */
export function fmtUntil(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const min = Math.max(1, Math.ceil(ms / 60_000));
  if (min < 60) return `dans ${min}${NB}min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `dans ${h}${NB}h${m ? `${NB}${String(m).padStart(2, "0")}` : ""}`;
}

const parisDayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
/** Jour du quota (heure de Paris, comme le serveur), ex. « samedi 11 octobre ». */
export const parisToday = (now = new Date()) => parisDayFmt.format(now);

export const PLATFORM_NAME: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", x: "X", twitter: "X" };
