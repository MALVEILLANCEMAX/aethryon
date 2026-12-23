// ConversionPill — la capsule de conversion d'AETHRYON (2026-10-29), reproduite d'après la vidéo agent-pill.mp4 du
// propriétaire et adaptée au vrai parcours. Une extension de matière sort du bord bas de son ancrage (le champ de lien :
// « un lien entre, un fichier sort »), dit l'étape RÉELLE, et se replie quand il n'y a plus rien à dire.
//
// ── ce que ce composant ne fait pas ──────────────────────────────────────────────────────────────────────────────────
// Il ne télécharge rien, n'encode rien et ne fabrique aucune progression : il reçoit un ConversionPillData (traduit des
// états existants par conversionPillAdapter.ts) et le montre. Un pourcentage n'apparaît que s'il est fourni ; sinon,
// seuls les pixels disent qu'un travail est en cours.
//
// ── séparation ───────────────────────────────────────────────────────────────────────────────────────────────────────
// PillShape dessine la matière (largeur, hauteur) ; PixelActivity joue un motif et une teinte ; AnimatedStatus fait
// passer les textes ; ce fichier choisit QUOI montrer et coordonne : il mesure le contenu cible, pousse la forme vers sa
// taille avec un ressort (motion.ts), et ouvre le détail au clic.
//
// ── synchroniser le texte et la largeur ──────────────────────────────────────────────────────────────────────────────
// La largeur visée vient d'une MESURE du texte cible, rendu à part, invisible et hors du flux (jamais de « nombre de
// caractères × constante » : la police n'est pas à chasse fixe et l'anglais ou l'espagnol n'ont pas la même longueur).
// Cette mesure ne dépend pas de la largeur animée : aucune boucle mesure → redimensionnement → mesure. Le texte et la
// largeur partent ensemble, comme dans la référence ; le contenu est découpé par la forme, il ne déborde jamais.
import { animate, motion, useMotionValue, useMotionValueEvent, type MotionValue } from "motion/react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useCalm } from "../../lib/hooks.ts";
import { useThemeActif } from "../../lib/apparence.ts";
import { AnimatedStatus } from "./AnimatedStatus.tsx";
import { FORME, RESSORT_FORME, RESSORT_NAISSANCE } from "./motion.ts";
import { PillShape } from "./PillShape.tsx";
import { PixelActivity, type Motif, type Teinte } from "./PixelActivity.tsx";

export type ConversionPhase = "idle" | "analyzing" | "metadata" | "queued" | "preparing" | "fetching" | "processing" | "finalizing" | "completed" | "failed" | "cancelled";

/** Contrat de PRÉSENTATION (pas une structure imposée au serveur) : seules des données réellement connues y entrent. */
export interface ConversionPillData {
  jobId: string | null;
  phase: ConversionPhase;
  sourcePlatform?: string;
  mediaTitle?: string;
  mediaDuration?: number;
  outputFormat?: string;
  /** 0 à 100, celle de l'ÉTAPE en cours (jamais reportée d'une étape à l'autre) ; null ou absent : inconnue. */
  progress?: number | null;
  outputSize?: number;
  errorMessage?: string;
  /** Étape i sur n du parcours (récupération, puis conversion si le format le demande). */
  step?: { index: number; count: number };
  canCancel?: boolean;
  downloadUrl?: string;
  /** Croît à chaque état reçu : sert à repérer l'état le plus récent. */
  sequence: number;
}

export interface PillTextes {
  phase: Record<Exclude<ConversionPhase, "idle">, string>;
  sortie: (format: string) => string;
  etape: (i: number, n: number) => string;
  detail: string;
  annuler: string;
  telecharger: string;
  duree: (s: number) => string;
  octets: (n: number) => string;
}

/** Ce que joue la lumière pour chaque phase : propositions pour AETHRYON (motif, teinte), et si elle est active. */
const LUMIERE: Record<Exclude<ConversionPhase, "idle">, { motif: Motif; teinte: Teinte }> = {
  analyzing: { motif: "scan", teinte: "cyan" },
  metadata: { motif: "repere", teinte: "ivoire" },
  queued: { motif: "souffle", teinte: "or-pale" },
  preparing: { motif: "encodage", teinte: "or-pale" },
  fetching: { motif: "flux", teinte: "bleu" },
  processing: { motif: "calcul", teinte: "calcul" },
  finalizing: { motif: "convergence", teinte: "or-clair" },
  completed: { motif: "valide", teinte: "ivoire" },
  failed: { motif: "erreur", teinte: "rouge" },
  cancelled: { motif: "tiret", teinte: "gris" },
};

/** La ligne grise : seulement des données disponibles, dans l'ordre utile à l'étape. */
function contexte(d: ConversionPillData, t: PillTextes): string {
  const fmt = d.outputFormat;
  const parts = d.phase === "metadata" ? [d.sourcePlatform, d.mediaDuration ? t.duree(d.mediaDuration) : null]
    : d.phase === "processing" || d.phase === "finalizing" ? [fmt ? t.sortie(fmt) : null]
    : d.phase === "completed" ? [fmt, d.outputSize ? t.octets(d.outputSize) : null]
    : d.phase === "failed" && d.errorMessage ? [d.errorMessage]
    : [d.sourcePlatform, fmt];
  return parts.filter(Boolean).join(" · ");
}

/** La surface de l'ancrage est-elle claire (thème Ivory…) ? Les pixels prennent alors des teintes franches. */
function useFondClair(): boolean {
  const theme = useThemeActif();
  const [clair, setClair] = useState(false);
  useEffect(() => {
    const v = getComputedStyle(document.documentElement).getPropertyValue("--eg-c-surface").trim();
    const m = v.match(/^#([0-9a-f]{6})$/i);
    if (!m) { setClair(false); return; }
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16));
    setClair(0.299 * r! + 0.587 * g! + 0.114 * b! > 150);
  }, [theme]);
  return clair;
}

export function ConversionPill({ data, textes, ancrage, espace, onCancel }: {
  data: ConversionPillData;
  textes: PillTextes;
  /** Dimensions de l'ancrage (le champ) : largeur et hauteur ; ses bords arrondis réservent leurs rayons. */
  ancrage: { largeur: number; hauteur: number };
  /** Hauteur à réserver sous l'ancrage (la page descend avec la capsule, au même ressort). */
  espace: MotionValue<number>;
  onCancel?: () => void;
}) {
  const calme = useCalm();
  const clair = useFondClair();
  const id = useId();
  const present = data.phase !== "idle";
  const [monte, setMonte] = useState(present);
  const [ouvert, setOuvert] = useState(false);
  // Le détail reste rendu pendant que la capsule se referme (il est coupé par la forme), puis disparaît.
  const [replie, setReplie] = useState(true);
  const w = useMotionValue(0);
  // Largeur VISÉE (pas celle du moment) : les lignes s'y bornent, si bien que pendant un élargissement le texte garde sa
  // taille et la forme le découvre en s'ouvrant, comme dans la référence, au lieu de se tronquer d'un « … » passager.
  const [cible, setCible] = useState<{ texte: number; statut: number }>({ texte: FORME.min, statut: FORME.min });
  const h = useMotionValue(0);
  const opacite = useMotionValue(present ? 1 : 0);
  const mesure = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  // Dernière phase visible (pendant le retrait, la capsule garde ce qu'elle disait).
  const derniere = useRef(data);
  if (present) derniere.current = data;
  const d = present ? data : derniere.current;
  const phase = d.phase === "idle" ? "metadata" : d.phase;
  const lumiere = LUMIERE[phase];
  const statut = textes.phase[phase];
  const ligne = contexte(d, textes);
  const pct = typeof d.progress === "number" && d.progress > 0 && d.progress < 100 ? Math.round(d.progress) : null;
  const etroit = ancrage.largeur < 480;
  // Largeur disponible : le bas plat de l'ancrage, moins ses demi-cercles et la place des raccords.
  const maxW = Math.max(FORME.min, ancrage.largeur - 2 * (ancrage.hauteur / 2 + FORME.epaule + 2));

  useMotionValueEvent(h, "change", (v) => espace.set(v > 0.5 ? v + 18 : 0));

  // ── la cible : mesurée, puis atteinte au ressort (interruptible : animate repart de la position et de la vitesse) ──
  const marge = etroit ? FORME.margeEtroite : FORME.marge;
  useLayoutEffect(() => {
    if (!present) return;
    if (!monte) { setMonte(true); return; }
    const m = mesure.current;
    if (!m) return;
    const largeurTexte = Math.max(...[...m.children].map((c) => (c as HTMLElement).offsetWidth));
    // Ce qui entoure le texte du statut (icône, écarts, pourcentage) : mesuré, pour que ce texte ait exactement sa place.
    const rangee = m.querySelector<HTMLElement>(".cp-statut"), mot = m.querySelector<HTMLElement>(".cp-statut-texte");
    const autour = rangee && mot ? rangee.offsetWidth - mot.offsetWidth : 0;
    let cibleW = Math.min(maxW, Math.max(FORME.min, largeurTexte + 2 * marge));
    let cibleH = FORME.hauteur;
    if (ouvert && detail.current) {
      cibleW = Math.min(maxW, Math.max(cibleW, 360));
      cibleH = FORME.hauteur + detail.current.scrollHeight;
    }
    setCible({ texte: cibleW - 2 * marge, statut: cibleW - 2 * marge - autour });
    const naissance = h.get() < 1;
    if (naissance) w.jump(cibleW * 0.55);
    const ressort = naissance ? RESSORT_NAISSANCE : RESSORT_FORME;
    animate(opacite, 1, { duration: calme ? 0 : 0.18, delay: naissance && !calme ? 0.12 : 0 });
    if (calme) {
      w.jump(cibleW); h.jump(cibleH);
      if (!ouvert) setReplie(true);
      return;
    }
    const a = [animate(w, cibleW, ressort), animate(h, cibleH, ressort)];
    if (!ouvert && !replie) void a[1]!.then(() => setReplie(true));
    return () => { a.forEach((x) => x.stop()); };
  }, [present, monte, statut, ligne, pct !== null, ouvert, maxW, marge, calme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Retrait : le contenu s'efface d'abord, puis la matière remonte dans l'ancrage ; démontage à la fin seulement.
  useEffect(() => {
    if (present || !monte) return;
    setOuvert(false);
    setReplie(true);
    if (calme) { h.jump(0); w.jump(0); opacite.jump(0); setMonte(false); return; }
    animate(opacite, 0, { duration: 0.09 });
    const a = animate(h, 0, RESSORT_NAISSANCE);
    const b = animate(w, w.get() * 0.55, RESSORT_NAISSANCE);
    void a.then(() => setMonte(false));
    return () => { a.stop(); b.stop(); };
  }, [present, monte, calme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Annonce aux lecteurs d'écran : les CHANGEMENTS D'ÉTAPE seulement, jamais chaque pourcentage.
  const [annonce, setAnnonce] = useState("");
  useEffect(() => { if (present) setAnnonce(statut); }, [present, statut]);

  if (!monte) return <span className="eg-vh" role="status" aria-live="polite">{annonce}</span>;
  const detailId = `${id}-detail`;
  return (
    <div className="cp" data-phase={phase} data-ouvert={ouvert ? "" : undefined} data-etroit={etroit ? "" : undefined}
      onKeyDown={(e) => { if (e.key === "Escape" && ouvert) { e.stopPropagation(); setOuvert(false); } }}>
      <PillShape largeurAncrage={ancrage.largeur} w={w} h={h} />
      {/* Le contenu vit dans la capsule : même largeur, même hauteur, mêmes coins ; ce qui dépasse est coupé. */}
      <motion.div className="cp-corps" style={{ width: w, height: h, opacity: opacite, ["--cp-texte-max" as string]: `${Math.max(0, cible.texte)}px`, ["--cp-statut-max" as string]: `${Math.max(0, cible.statut)}px` }}>
        <button type="button" className="cp-bouton" aria-expanded={ouvert} aria-controls={detailId} onClick={() => { if (!ouvert) setReplie(false); setOuvert(!ouvert); }}
          title={textes.detail} data-pilule-bouton="">
          {/* Le pourcentage est à part : il change souvent et ne doit pas rejouer le passage des textes. Sur un écran étroit,
              il rejoint la ligne grise pour laisser au statut sa place. */}
          <span className="cp-contexte">
            <AnimatedStatus cle={ligne || "·"} calme={calme}>{ligne}</AnimatedStatus>
            {pct !== null && etroit && <span className="cp-pct cp-pct--contexte tabular">{"\u00a0·\u00a0"}{pct}{"\u00a0"}%</span>}
          </span>
          <span className="cp-statut">
            <PixelActivity motif={lumiere.motif} teinte={lumiere.teinte} fond={clair ? "clair" : "sombre"} calme={calme} />
            <AnimatedStatus cle={statut} calme={calme} className="cp-statut-texte">{statut}</AnimatedStatus>
            {pct !== null && !etroit && <span className="cp-pct tabular">{pct}{" "}%</span>}
          </span>
        </button>
        <div ref={detail} id={detailId} className="cp-detail" hidden={replie && !ouvert} data-pilule-detail="">
          {d.mediaTitle && <p className="cp-detail-titre">{d.mediaTitle}</p>}
          <p className="cp-detail-ligne">
            {[d.step ? textes.etape(d.step.index, d.step.count) : null, pct !== null ? `${pct} %` : null].filter(Boolean).join(" · ")}
          </p>
          {pct !== null && (
            <span className="cp-barre" role="progressbar" aria-label={statut} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <span style={{ transform: `scaleX(${pct / 100})` }} />
            </span>
          )}
          {(d.canCancel && onCancel) || d.downloadUrl ? (
            <div className="cp-detail-actions">
              {d.downloadUrl && <a className="cp-action" href={d.downloadUrl} download>{textes.telecharger}</a>}
              {d.canCancel && onCancel && <button type="button" className="cp-action cp-action--lien" onClick={onCancel}>{textes.annuler}</button>}
            </div>
          ) : null}
        </div>
      </motion.div>
      {/* La mesure : le texte CIBLE, à sa largeur naturelle, invisible et hors du flux. */}
      <div ref={mesure} className="cp-mesure" aria-hidden="true">
        <span className="cp-contexte">{ligne}{pct !== null && etroit && <span className="cp-pct cp-pct--contexte tabular">{"\u00a0·\u00a0"}100{"\u00a0"}%</span>}</span>
        <span className="cp-statut"><span className="cp-pixels-place" /><span className="cp-statut-texte">{statut}</span>{pct !== null && !etroit && <span className="cp-pct tabular">100{" "}%</span>}</span>
      </div>
      <span className="eg-vh" role="status" aria-live="polite">{annonce}</span>
    </div>
  );
}
