// Éléments « Pixel Atelier » partagés par les deux panneaux Premiere (AETHRYON pour Premiere Pro, AETHRYON SmartCut) :
// icônes pixel des produits, nom AETHRYON en pixel, badge, progression en pixels carrés, étapes d'un parcours et la
// chouette pixel du site. Règle du site (docs/DESIGN.md §P) : le POINT décore, le PIXEL informe (état, étape,
// progression, icône) ; le texte reste en Geist, Departure Mono seulement à 11 ou 22 px.
// Les grilles et la chouette sont celles du site (web/src/ui/brand/IconeProduit.tsx, web/src/landing/accueil/
// ChouettePixel.tsx), recopiées à l'identique : aucune nouvelle mascotte, aucune marque tierce.

import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

/* ---- Icônes des produits : 14 × 14, la forme à la couleur du texte, UN détail d'or ------------------------------------ */

export type SujetPixel = "smartcut" | "premiere";
// « # » la forme, « o » le détail d'or, « + » la demi-teinte, « . » vide.
const GRILLES: Record<SujetPixel, readonly string[]> = {
  // deux ondes sonores ; l'or : deux pointes qui se rejoignent, le silence se referme
  smartcut: [
    "..............", "..............", ".#..........#.", ".#..........#.", ".##........##.", "###.o....o.###", "###.oo..oo.###",
    "###.oo..oo.###", "###.o....o.###", ".##........##.", ".#..........#.", ".#..........#.", "..............", "..............",
  ],
  // une timeline de montage à deux pistes ; l'or : la tête de lecture
  premiere: [
    "......ooo.....", ".......o......", ".......o......", ".####.#o####..", ".####.#o####..", ".####.#o####..", ".......o......",
    ".......o......", ".######o#.###.", ".######o#.###.", ".######o#.###.", ".......o......", ".......o......", "..............",
  ],
};

/** Tracé d'un caractère de la grille : rangées de carrés fusionnées (un seul chemin par couleur). */
function trace(grille: readonly string[], car: string): string {
  let d = "";
  grille.forEach((ligne, y) => {
    for (let x = 0; x < ligne.length; x++) {
      if (ligne[x] !== car) continue;
      let w = 1;
      while (ligne[x + w] === car) w++;
      d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w - 1;
    }
  });
  return d;
}

/** Icône pixel d'un produit ; la taille est arrondie au multiple de 14 (chaque point fait 1, 2 ou 3 px, jamais 1,7). */
export function IconePixel({ sujet, taille = 28, classe = "" }: { sujet: SujetPixel; taille?: number; classe?: string }) {
  const t = Math.max(14, Math.round(taille / 14) * 14);
  const g = GRILLES[sujet];
  const d = useMemo(() => ({ forme: trace(g, "#"), demi: trace(g, "+"), or: trace(g, "o") }), [g]);
  return (
    <svg class={"pix-icone " + classe} width={t} height={t} viewBox="0 0 14 14" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
      {d.forme && <path class="pix-icone__forme" d={d.forme} />}
      {d.demi && <path class="pix-icone__demi" d={d.demi} />}
      {d.or && <path class="pix-icone__or" d={d.or} />}
    </svg>
  );
}

/* ---- Le nom, le badge, le point --------------------------------------------------------------------------------------- */

/** « AETHRYON » en pixel, encadré de deux pixels d'or de 3 px (la signature du site). */
export function NomPixel({ classe = "" }: { classe?: string }) {
  return <span class={"pix-nom " + classe}>AETHRYON</span>;
}

/** État d'un produit ou d'une étape (« Bêta ») : un liseré, pas d'aplat. */
export function BadgePixel({ children, ton = "or", titre }: { children: ComponentChildren; ton?: "or" | "calme" | "ok" | "erreur"; titre?: string }) {
  return <span class="pix-badge" data-ton={ton} title={titre}>{children}</span>;
}

/** Le pixel seul : témoin d'état (moteur prêt, en démarrage, absent). */
export function PointPixel({ ton = "calme", libelle }: { ton?: "or" | "calme" | "ok" | "erreur"; libelle?: string }) {
  return <span class="pix-point" data-ton={ton} role={libelle ? "img" : undefined} aria-label={libelle} title={libelle} aria-hidden={libelle ? undefined : "true"} />;
}

/* ---- Progression en pixels carrés ------------------------------------------------------------------------------------- */

/**
 * Progression RÉELLE (fraction mesurée par le moteur ou le serveur, jamais inventée) en cases carrées. `fige` : le
 * travail ne donne plus de nouvelles, la case courante cesse de luire.
 */
export function ProgressionPixel({ fraction, cases = 20, etat = "actif", libelle }: { fraction: number; cases?: number; etat?: "actif" | "fige" | "fini" | "erreur"; libelle: string }) {
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const pleines = etat === "fini" ? cases : Math.floor(f * cases);
  const pct = Math.round((etat === "fini" ? 1 : f) * 100);
  return (
    <div class="pix-progression" data-etat={etat} role="progressbar" aria-label={libelle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      {Array.from({ length: cases }, (_, i) => (
        <i class={i < pleines ? "est-pleine" : i === pleines && etat === "actif" ? "est-courante" : ""} />
      ))}
    </div>
  );
}

/* ---- Étapes d'un parcours ---------------------------------------------------------------------------------------------- */

export interface EtapePixel { cle: string; libelle: string; etat: "faite" | "courante" | "a-venir"; onAller?: () => void }

/** Étapes d'un parcours (Régler → Analyser → Créer) : un carré par étape, l'or pour la courante ; une étape faite se
 *  rouvre au clic (c'est aussi un chemin de retour). */
export function EtapesPixel({ etapes, libelle }: { etapes: EtapePixel[]; libelle: string }) {
  return (
    <ol class="pix-etapes" aria-label={libelle}>
      {etapes.map((e, i) => {
        const contenu = <><i class="pix-etapes__carre" aria-hidden="true" /><span>{e.libelle}</span></>;
        return (
          <li class={`pix-etapes__etape est-${e.etat}`} aria-current={e.etat === "courante" ? "step" : undefined}>
            {i > 0 && <i class="pix-etapes__lien" aria-hidden="true" />}
            {e.etat === "faite" && e.onAller
              ? <button type="button" class="pix-etapes__bouton" onClick={e.onAller} title={`Revenir à « ${e.libelle} »`}>{contenu}</button>
              : <span class="pix-etapes__bouton">{contenu}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/* ---- La chouette pixel ------------------------------------------------------------------------------------------------- */
// 20 × 20 points d'après la chouette maître ; ses émotions suivent ce qui se passe VRAIMENT (le panneau les choisit).
// Tout bouge par sauts d'un point en courtes séquences JS, seulement panneau visible ; mouvement réduit : l'émotion
// reste lisible, rien ne bouge. Pas de bulle de phrase (demande du propriétaire du 2026-11-17) : seulement ses bulles
// pixel (« … », « ! », « z », cœur).

export type HumeurPixel = "neutre" | "contente" | "joie" | "surprise" | "reflechit" | "concentree" | "triste" | "perplexe" | "endormie";

const COULEURS: Record<string, string> = {
  C: "#dcc59f", c: "#b8996b", I: "#f4eee3", M: "#e5d6bb", E: "#141210", W: "#ffffff", O: "#d4ab68", D: "#8d6a39",
  B: "#a7895d", b: "#7c6342", G: "#c9a35f", w: "#8a6f4a", v: "#6b5537", k: "#4a3b2a",
  R: "#e9a497", T: "#8fc4ea", H: "#e47f86", Y: "#f3dc9c",
};
const GAUCHE = [
  "..C.......", "..CC......", "..CcC.....", "..CccCCCCC", ".CCCCCCCCC", ".CCIIIIICC", ".CIIIIIIIC", "CIIIEEEIIC", "CIIEEWEEIC", "CIIIEEEEIO",
  "CIIIIIIIIO", ".CMMMMMMMD", "..CMMMMMMM", "...CBBBBBB", "...BBBMMMM", "...BBMMMMM", "...BBBMMMM", "....BBBMMM", ".....BBBBB", "......GG..",
];
type Px = [number, number, string];
const AILE: Px[] = [[2, 13, "w"], [1, 14, "w"], [2, 14, "v"], [1, 15, "w"], [2, 15, "v"], [1, 16, "w"], [2, 16, "w"], [2, 17, "v"], [3, 17, "w"], [3, 18, "v"]];
const YEUX = {
  ouvert: [".....", ".EEE.", "EEWEE", ".EEEE"],
  ferme: [".....", ".....", "kkkkk", "....."],
  rieur: [".....", ".EEE.", "E...E", "....."],
  rond: [".EEE.", "EWWEE", "EEEEE", ".EEE."],
  trait: [".....", ".....", "EEEEE", "....."],
  dort: [".....", ".....", "E...E", ".EEE."],
  triste: [".....", "..EEE", ".EEWE", "EEEE."],
  decide: [".....", "EEE..", "EEWEE", ".EEEE"],
} as const;
type Oeil = keyof typeof YEUX;
type Bulle = "!" | "?" | "…" | "z" | "♥";
type Spec = { g: Oeil; d?: Oeil; regard?: [number, number]; sourcils?: "triste" | "fronce"; joues?: boolean; bulle?: Bulle; etincelles?: boolean; larme?: boolean; tete?: "hoche" | "respire" | [number, number]; cligne?: boolean };
const HUMEURS: Record<HumeurPixel, Spec> = {
  neutre: { g: "ouvert", cligne: true },
  contente: { g: "rieur" },
  joie: { g: "rieur", joues: true, bulle: "♥", etincelles: true },
  surprise: { g: "rond", bulle: "!" },
  reflechit: { g: "ouvert", regard: [1, -1], bulle: "…", cligne: true },
  concentree: { g: "decide", sourcils: "fronce", bulle: "…", tete: "hoche" },
  triste: { g: "triste", regard: [0, 1], sourcils: "triste", larme: true, cligne: true },
  perplexe: { g: "trait", d: "rond", bulle: "?", tete: [1, 0] },
  endormie: { g: "dort", bulle: "z", tete: "respire" },
};
const CADENCE: Partial<Record<HumeurPixel, [number, number]>> = {
  joie: [200, 10], triste: [260, 16], reflechit: [320, Infinity], concentree: [320, Infinity], endormie: [650, Infinity],
};
const SOURCILS: Record<"triste" | "fronce", [number, number][]> = {
  triste: [[3, 6], [4, 6], [5, 6], [6, 5], [7, 5]],
  fronce: [[3, 5], [4, 5], [5, 6], [6, 6], [7, 6]],
};
const ETINCELLES: [number, number][] = [[-4, 5], [24, 9], [-3, 14], [22, 15]];

function sprite() {
  const tete: Px[] = [], corps: Px[] = [];
  GAUCHE.forEach((ligne, y) => {
    for (let x = 0; x < 10; x++) {
      const k = ligne[x]!;
      if (k === ".") continue;
      for (const xx of [x, 19 - x]) {
        let col = k === "E" || k === "W" ? "I" : k;
        if (xx === 10 && (y === 9 || y === 10)) col = "D";
        (y <= 12 ? tete : corps).push([xx, y, col]);
      }
    }
  });
  return { tete, corps };
}
function oeil(o: Oeil, x0: number, miroir: boolean): Px[] {
  const px: Px[] = [];
  YEUX[o].forEach((r, j) => { for (let i = 0; i < 5; i++) { const k = r[miroir ? 4 - i : i]!; if (k !== ".") px.push([x0 + i, 6 + j, k]); } });
  return px;
}
const miroir = (px: [number, number][], c: string): Px[] => px.flatMap(([x, y]) => [[x, y, c], [19 - x, y, c]] as Px[]);
function glyphe(motif: string[], x0: number, y0: number, c: string): Px[] {
  const px: Px[] = [];
  motif.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === "X") px.push([x0 + i, y0 + j, c]); });
  return px;
}
function ombre(px: Px[]): Px[] {
  const pris = new Set(px.map(([x, y]) => `${x},${y}`));
  return [...px.map(([x, y]) => [x + 1, y + 1, "D"] as Px).filter(([x, y]) => !pris.has(`${x},${y}`)), ...px];
}
function bulle(b: Bulle, f: number, calme: boolean): Px[] {
  switch (b) {
    case "!": return ombre(glyphe(["X", "X", "X", ".", "X"], 21, -2, "O"));
    case "?": return ombre(glyphe(["XXX", "..X", ".X.", "...", ".X."], 21, -2, "O"));
    case "♥": return ombre(glyphe([".X.X.", "XXXXX", "XXXXX", ".XXX.", "..X.."], 21, -3, "H"));
    case "…": return ombre(([[21, 3, "O"], [23, 1, "O"], [25, -1, "O"]] as Px[]).slice(0, calme ? 3 : 1 + (f % 3)));
    case "z": {
      const z = [glyphe(["XXX", ".X.", "X..", "XXX"], 21, 1, "C"), glyphe(["XXX", ".X.", "X..", "XXX"], 24, -4, "C"), glyphe(["XXXX", "..X.", ".X..", "X...", "XXXX"], 28, -10, "C")];
      return ombre(z.slice(0, calme ? 3 : 1 + (f % 3)).flat());
    }
  }
}
function etincelles(f: number): Px[] {
  const px: Px[] = [];
  ETINCELLES.forEach(([x, y], i) => {
    const t = f - i * 2;
    if (t === 0 || t === 1) px.push([x, y - 1, "Y"], [x - 1, y, "Y"], [x, y, "W"], [x + 1, y, "Y"], [x, y + 1, "Y"]);
    else if (t === 2) px.push([x, y, "Y"]);
  });
  return px;
}
function Rects({ px }: { px: Px[] }) {
  const runs: { x: number; y: number; w: number; c: string }[] = [];
  const tri = [...px].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const [x, y, c] of tri) {
    const last = runs[runs.length - 1];
    if (last && last.y === y && last.c === c && last.x + last.w === x) last.w++;
    else runs.push({ x, y, w: 1, c });
  }
  return <>{runs.map((r) => <rect key={`${r.x}-${r.y}-${r.c}`} x={r.x} y={r.y} width={r.w} height={1} fill={COULEURS[r.c]} />)}</>;
}

/** Mouvement réduit : réglage du système (Windows « Effets d'animation ») ou data-motion="reduced" sur la racine. */
export function mouvementReduit(): boolean {
  if (typeof document !== "undefined" && document.documentElement.getAttribute("data-motion") === "reduced") return true;
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * La chouette pixel. `taille` : multiple de 20 (un point = taille / 20 px, entier). `place` réserve à droite et en haut
 * la place de ses bulles (sinon la boîte serre la chouette). `anime` faux : image figée (le moteur ne répond plus).
 */
export function ChouettePixel({ humeur = "neutre", taille = 60, anime = true, place = true, classe = "" }: { humeur?: HumeurPixel; taille?: number; anime?: boolean; place?: boolean; classe?: string }) {
  const u = Math.max(1, Math.round(taille / 20));
  const calme = !anime || mouvementReduit();
  const spec = HUMEURS[humeur];
  const { tete: teteBase, corps } = useMemo(sprite, []);
  const aileD = useMemo(() => AILE.map(([x, y, c]) => [19 - x, y, c] as Px), []);
  const [f, setF] = useState(0);
  const [cligne, setCligne] = useState(false);
  const minuteries = useRef(new Set<number>());
  useEffect(() => () => { minuteries.current.forEach((id) => clearTimeout(id)); }, []);

  // Images des émotions animées (bulle « … » ou « z », hochement, étincelles, larme), arrêtées à leur limite.
  const [periode, limite] = calme ? [0, 0] : CADENCE[humeur] ?? [0, 0];
  useEffect(() => {
    setF(0);
    if (!periode) return;
    let n = 0;
    const iv = setInterval(() => {
      if (document.hidden) return;
      n += 1;
      setF(n);
      if (n >= limite) clearInterval(iv);
    }, periode);
    return () => clearInterval(iv);
  }, [humeur, periode, limite]);

  // Un clignement de temps en temps (seulement les émotions qui clignent).
  useEffect(() => {
    if (calme || !spec.cligne) return;
    let t = 0;
    const suivant = () => {
      t = window.setTimeout(() => {
        if (!document.hidden) {
          setCligne(true);
          const id = window.setTimeout(() => { minuteries.current.delete(id); setCligne(false); }, 140);
          minuteries.current.add(id);
        }
        suivant();
      }, 3400 + Math.random() * 3000);
    };
    suivant();
    return () => clearTimeout(t);
  }, [calme, spec.cligne]);

  const fermes = cligne && spec.cligne;
  const regard = spec.regard ?? [0, 0];
  const tete: [number, number] = Array.isArray(spec.tete) ? spec.tete
    : spec.tete === "hoche" && !calme ? [0, f % 4 === 2 ? 1 : 0]
    : spec.tete === "respire" && !calme ? [0, f % 4 >= 2 ? 1 : 0]
    : [0, 0];
  const yeux = [...oeil(fermes ? "ferme" : spec.g, 3, false), ...oeil(fermes ? "ferme" : spec.d ?? spec.g, 12, true)];
  const larme = spec.larme && (calme ? [[2, 10, "T"], [2, 11, "T"]] as Px[] : f < 16 && f % 8 < 3 ? [[2, 10 + (f % 8), "T"], [2, 11 + (f % 8), "T"]] as Px[] : null);
  // Boîte : la chouette seule (20 × 20), ou avec la place de ses bulles et étincelles (−5…32 × −11…20).
  const [vx, vy, vw, vh] = place ? [-5, -11, 37, 31] : [0, 0, 20, 20];
  return (
    <span class={"pix-chouette " + classe} data-humeur={humeur} aria-hidden="true">
      <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} width={vw * u} height={vh * u} shape-rendering="crispEdges" focusable="false">
        <Rects px={AILE} />
        <Rects px={aileD} />
        <Rects px={corps} />
        <g transform={tete[0] || tete[1] ? `translate(${tete[0]} ${tete[1]})` : undefined}>
          <Rects px={teteBase} />
          {spec.joues && <Rects px={miroir([[2, 10], [3, 10]], "R")} />}
          <g transform={regard[0] || regard[1] ? `translate(${regard[0]} ${regard[1]})` : undefined}><Rects px={yeux} /></g>
          {spec.sourcils && <Rects px={miroir(SOURCILS[spec.sourcils], "v")} />}
          {larme && <Rects px={larme} />}
        </g>
        {spec.bulle && place && <Rects px={bulle(spec.bulle, f, calme)} />}
        {spec.etincelles && place && !calme && <Rects px={etincelles(f)} />}
      </svg>
    </span>
  );
}
