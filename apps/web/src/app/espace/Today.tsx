// « Aujourd'hui » : le quota du jour (unités réelles, remise à zéro au minuit de Paris calculé par le serveur), la
// dernière conversion suivie en direct, et l'état du service en tête (une pastille ; son message seulement quand tout ne
// va pas bien). La carte de l'accueil, dans l'espace : couture de points d'or, frise de points pour le quota, et la
// chouette pixel posée sur le bord, dont l'émotion suit la dernière conversion RÉELLE (elle se concentre pendant une
// conversion, se réjouit d'une conversion terminée, s'attriste d'un échec, et sinon regarde et finit par s'endormir).
// Aucune donnée inventée : tant qu'une valeur n'est pas arrivée, un emplacement de chargement la remplace.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { fmtRelative } from "../../lib/format.ts";
import { LIVE_PATH, type LiveConversion } from "../../lib/live.ts";
import { invalidate } from "../../lib/store.ts";
import type { QuotaView } from "../../lib/onboarding.ts";
import type { ServiceStatus } from "../../lib/types.ts";
import type { ApiError } from "../../lib/api.ts";
import type { MascotState } from "../../ui/brand/AethryonMascot.tsx";
import { Skeleton, StatusDot } from "../../ui/bits.tsx";
import { IconArrowRight } from "../../ui/Icon.tsx";
import { NumberTicker } from "../../ui/NumberTicker.tsx";
import { ChouettePixel, type Humeur } from "../../landing/accueil/ChouettePixel.tsx";
import { fmtUntil, parisToday, Pips, PLATFORM_NAME } from "./parts.tsx";

const STATE = {
  ok: { tone: "ok", label: "Service opérationnel" },
  degraded: { tone: "warn", label: "Service ralenti" },
  paused: { tone: "warn", label: "Conversions suspendues" },
  down: { tone: "bad", label: "Service indisponible" },
} as const;

/** L'état réel de la dernière conversion, dit par la chouette pixel (mêmes émotions que sur l'accueil). */
const HUMEUR: Record<MascotState, Humeur> = { idle: "neutre", curious: "curieuse", processing: "concentree", success: "joie", error: "triste" };

interface Props {
  quota: QuotaView;
  live: LiveConversion;
  mascot: MascotState;
  replayKey: string | number;
  status: { data?: ServiceStatus; error?: ApiError };
}

/** Re-rendu chaque minute (« dans 6 h 05 » reste juste), seulement si la page est visible. */
function useMinuteTick() {
  const [, setT] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => { if (!document.hidden) setT((t) => t + 1); }, 60_000);
    return () => window.clearInterval(id);
  }, []);
}

/** État du quota (principe « Usage meter » d'Arc UI) : à 2 restantes ou moins, puis à l'épuisement. */
type QuotaState = "ok" | "low" | "out";
const QUOTA_BADGE: Record<Exclude<QuotaState, "ok">, { ton: "warn" | "err"; label: string }> = {
  low: { ton: "warn", label: "Bientôt atteint" },
  out: { ton: "err", label: "Atteint" },
};
function quotaState(q: QuotaView): QuotaState {
  if (q.unlimited) return "ok";
  if (q.exhausted || (q.remaining ?? 1) <= 0) return "out";
  return (q.remaining ?? 99) <= 2 ? "low" : "ok";
}
/** UNE annonce polie quand l'état du quota CHANGE pendant la visite (jamais au chargement, jamais à chaque unité). */
function useQuotaAnnouncement(state: QuotaState, remaining: number | null) {
  const prev = useRef(state);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (prev.current === state) return;
    prev.current = state;
    setSaid(state === "out" ? "Quota du jour atteint." : state === "low" ? `Plus que ${remaining} conversion${remaining === 1 ? "" : "s"} aujourd'hui.` : "Quota du jour disponible.");
  }, [state, remaining]);
  return said;
}

export function Today({ quota, live, mascot, replayKey, status }: Props) {
  useMinuteTick();
  // Minuit à Paris (instant donné par le serveur) : le quota du jour est relu de lui-même.
  useEffect(() => {
    const ms = Date.parse(quota.resetAt) - Date.now();
    if (!Number.isFinite(ms) || ms <= 0 || ms > 86_400_000) return;
    const t = window.setTimeout(() => invalidate("/api/me", LIVE_PATH), ms + 1500);
    return () => window.clearTimeout(t);
  }, [quota.resetAt]);
  const until = fmtUntil(quota.resetAt);
  const qState = quotaState(quota);
  const said = useQuotaAnnouncement(qState, quota.remaining);
  const st = status.data ? STATE[status.data.state] : null;
  const latest = live.latest;
  // Une conversion qui se termine PENDANT la visite (la clé de rejeu change) : un saut et quelques battements d'ailes,
  // comme le fichier prêt de l'accueil. Rien au chargement de la page.
  const [saut, setSaut] = useState(0);
  const cle = useRef(replayKey);
  useEffect(() => {
    if (cle.current === replayKey) return;
    cle.current = replayKey;
    if (replayKey) setSaut((n) => n + 1);
  }, [replayKey]);
  return (
    <section aria-labelledby="today-title" className="es-carte es-carte--perchee" data-today="">
      <ChouettePixel humeur={HUMEUR[mascot]} saut={saut} taille={60} className="es-chouette" />
      <div className="es-jour-tete">
        <h2 id="today-title" className="es-groupe">Aujourd’hui<span className="es-jour-date">{parisToday()}</span></h2>
        {st ? (
          <p className="es-service" data-service={status.data!.state}><StatusDot tone={st.tone} />{st.label}</p>
        ) : status.error ? (
          <p className="es-service" data-service="inconnu"><StatusDot tone="muted" />Service : vérification impossible</p>
        ) : <Skeleton className="h-[30px] w-44 rounded-full" />}
      </div>
      {status.data && status.data.state !== "ok" && <p className="es-texte" data-service-message="">{status.data.message}</p>}

      <div className="es-jour">
        {/* Quota du jour */}
        <div className="es-jour-bloc" data-quota="">
          <div className="flex min-h-7 items-center justify-between gap-3">
            <p className="es-etiquette">Quota du jour</p>
            {qState !== "ok" && <span className="es-puce" data-ton={QUOTA_BADGE[qState].ton}>{QUOTA_BADGE[qState].label}</span>}
          </div>
          <span role="status" className="sr-only">{said}</span>
          {quota.unlimited ? (
            <>
              <p className="es-chiffre">{quota.used}<span className="es-chiffre-sur">{quota.used > 1 ? "conversions" : "conversion"}</span></p>
              <p className="es-texte">Sans limite quotidienne sur ce compte.</p>
            </>
          ) : (
            <>
              <p className="es-chiffre" data-quota-used={quota.used} data-quota-limit={quota.limit}>
                <NumberTicker value={quota.used} from="previous" /><span className="es-chiffre-sur">sur {quota.limit}</span>
              </p>
              <Pips used={quota.used} total={quota.limit ?? 0} className="my-1 max-w-[360px]" />
              <p className={quota.exhausted ? "es-texte es-texte--alerte" : "es-texte"}>
                {quota.exhausted ? "Limite du jour atteinte." : `Il t'en reste ${quota.remaining}.`}
                {" "}Nouveau quota à minuit, heure de Paris{until ? `, ${until}` : ""}.
              </p>
              {quota.bonus > 0 && <p className="es-note">Dont {quota.bonus} {quota.bonus > 1 ? "offertes" : "offerte"} pour aujourd'hui.</p>}
            </>
          )}
        </div>

        {/* Dernière conversion : état réel, suivi en direct */}
        <div className="es-jour-bloc" data-derniere="">
          <p className="es-etiquette">Dernière conversion</p>
          {live.loading && !live.items ? (
            <div aria-hidden><Skeleton className="mt-1 h-6 w-4/5" /><Skeleton className="mt-2.5 h-4 w-1/2" /></div>
          ) : live.error && !live.items ? (
            <p className="es-texte">Impossible de la lire pour l'instant. Elle reviendra dès que le serveur répond.</p>
          ) : (
            <>
              <div role="status" aria-live="polite">
                <p className="es-derniere-etat">{live.label}</p>
                {live.detail && <p className="es-texte mt-1">{live.detail}</p>}
                {!latest && <p className="es-texte mt-1">Elle apparaîtra ici dès que ton raccourci l'enverra.</p>}
              </div>
              {latest && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="es-puce es-puce--sans">{latest.fmt.toUpperCase()}</span>
                  {latest.platform && <span className="es-puce es-puce--sans">{PLATFORM_NAME[latest.platform] ?? latest.platform}</span>}
                  <span className="es-note">{fmtRelative(latest.finishedAt ?? latest.createdAt)}</span>
                  {live.busy && <span className="es-direct"><StatusDot tone="busy" />Suivi en direct</span>}
                </div>
              )}
            </>
          )}
          <Link to="/dashboard/activite" className="es-lien justify-self-start">Toute l'activité<IconArrowRight size={15} /></Link>
        </div>
      </div>
    </section>
  );
}

/** Silhouette du relevé pendant le premier chargement (mêmes proportions, aucun texte qui saute). */
export function TodaySkeleton() {
  return (
    <div aria-hidden className="es-carte es-carte--perchee" data-today-chargement="">
      <Skeleton className="h-5 w-56" />
      <div className="es-jour">
        <div className="es-jour-bloc"><Skeleton className="h-4 w-28" /><Skeleton className="h-11 w-32" /><Skeleton className="h-2 w-full max-w-[360px]" /><Skeleton className="h-4 w-3/4" /></div>
        <div className="es-jour-bloc"><Skeleton className="h-4 w-32" /><Skeleton className="h-6 w-4/5" /><Skeleton className="h-4 w-1/2" /></div>
      </div>
    </div>
  );
}
