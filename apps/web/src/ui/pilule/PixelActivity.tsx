// Les pixels lumineux de la capsule : une grille 3 × 3 de carrés nets, doublée d'une copie floutée qui fait le halo.
// Ce composant ne connaît que des MOTIFS et des TEINTES ; il ignore tout des conversions (la capsule lui dit lequel jouer).
//
// ── un motif, c'est une suite d'images de 9 intensités ───────────────────────────────────────────────────────────────
// Chaque cellule poursuit la valeur que lui donne l'image courante du motif, avec une constante de temps (un fondu,
// jamais un clignement) et un retard qui lui est propre : les cellules ne changent donc jamais toutes au même instant,
// ce qui donnerait un GIF basse résolution. Une cellule éteinte reste un carré sombre visible, comme dans la référence.
//
// ── la couleur est émissive ──────────────────────────────────────────────────────────────────────────────────────────
// La couleur d'une cellule va de la teinte profonde (faible) à la teinte claire (forte) : une lumière qui monte pâlit,
// comme dans la vidéo où un carré corail devient crème au sommet de son intensité.
//
// ── une seule boucle, qui se gare ────────────────────────────────────────────────────────────────────────────────────
// requestAnimationFrame tourne pendant une activité (motif animé) et pour finir un fondu ; dès que tout est posé (motif
// immobile atteint), elle s'arrête. Hors de l'écran ou onglet caché, rien ne tourne. Le pas de temps est mesuré (une
// image perdue n'accélère ni ne ralentit rien) et borné à 50 ms (un onglet qui revient ne fait pas sauter la grille).
// Les attributs des carrés sont écrits directement : aucun rendu React par image.
import { useEffect, useId, useRef } from "react";
import { PIXELS } from "./motion.ts";

export type Motif = "scan" | "flux" | "calcul" | "encodage" | "convergence" | "souffle" | "repere" | "valide" | "erreur" | "tiret";
export type Teinte = "cyan" | "ivoire" | "or-pale" | "or-clair" | "bleu" | "calcul" | "rouge" | "gris";

type Image9 = readonly number[]; // rangée par rangée : (0,0) (1,0) (2,0) / (0,1) … / … (2,2)
const I = (s: string): Image9 => s.split("").map((c) => (c === "#" ? 1 : c === "+" ? 0.55 : c === "-" ? 0.22 : 0));

/* Les motifs sont des propositions pour AETHRYON, pas ceux du composant d'origine (la vidéo ne permet pas de les lire).
   Notation : 9 caractères rangée par rangée, « # » allumé, « + » à moitié, « - » à peine, « . » éteint. */
const SERPENT = [0, 1, 2, 5, 4, 3, 6, 7, 8];
const MOTIFS: Record<Motif, { images: Image9[]; duree?: number; anime: boolean }> = {
  // analyse : une tête lumineuse et sa traîne parcourent la grille en serpentin, comme une lecture
  scan: { anime: true, images: SERPENT.map((_, k) => {
    const v = new Array<number>(9).fill(0);
    v[SERPENT[k]!] = 1;
    if (k > 0) v[SERPENT[k - 1]!] = 0.55;
    if (k > 1) v[SERPENT[k - 2]!] = 0.22;
    return v;
  }) },
  // récupération : des bandes diagonales qui descendent vers le bas à droite, un transfert
  flux: { anime: true, duree: 0.13, images: [0, 1, 2].map((k) => Array.from({ length: 9 }, (_, i) => [1, 0.45, 0.12][(Math.floor(i / 3) + (i % 3) - k + 30) % 3]!)) },
  // conversion : des configurations qui alternent (croix, coins, anneau, centre, côtés), un calcul
  calcul: { anime: true, images: [".#.###.#.", "#.#.#.#.#", "####.####", "....#....", ".#.#.#.#.", "#.#...#.#"].map(I) },
  // encodage : compact, puis ouvert, et retour
  encodage: { anime: true, images: ["....#....", ".+.+#+.+.", "+#+#+#+#+", "#+#+.+#+#", "#.#...#.#", "#+#+.+#+#", "+#+#+#+#+", ".+.+#+.+."].map(I) },
  // finalisation : plus lent, la lumière se resserre vers le centre
  convergence: { anime: true, duree: 0.17, images: ["#+#+-+#+#", "+#+#-#+#+", "-+-+#+-+-", ".-.-#-.-.", "-+-+#+-+-", ".-.-#-.-."].map(I) },
  // en attente : la grille entière respire, comme le bloc pêche de la référence (~1,4 s par souffle)
  souffle: { anime: true, duree: 0.24, images: ["---------", "+++++++++", "#########", "+++++++++", "---------", "........."].map(I) },
  // média détecté : un repère posé, immobile
  repere: { anime: false, images: [I(".+.+#+.+.")] },
  // fichier prêt : une coche lisible, « ..# / #.# / .#. »
  valide: { anime: false, images: [I("..##.#.#.")] },
  // échec : une croix fixe, sans clignoter
  erreur: { anime: false, images: [I("#.#.#.#.#")] },
  // annulée : un trait éteint
  tiret: { anime: false, images: [I("...+++...")] },
};

/** Teintes : [profonde, claire] sur une capsule sombre, et leur version pour une capsule claire (thème Ivory…), où une
 *  lumière pâle disparaîtrait : la teinte claire y devient une couleur franche. « calcul » alterne or, corail, violet. */
const TEINTES: Record<Teinte, { sombre: [string, string][]; clair: [string, string][] }> = {
  cyan: { sombre: [["#173f50", "#b4ecfb"]], clair: [["#d5e9ef", "#1f7f9e"]] },
  ivoire: { sombre: [["#3a372f", "#f4ead6"]], clair: [["#e4dccb", "#6f5a35"]] },
  "or-pale": { sombre: [["#3d3020", "#e8cfa0"]], clair: [["#ece0c6", "#8a6528"]] },
  "or-clair": { sombre: [["#4d3b1c", "#fbe3a8"]], clair: [["#efdfb8", "#9a6d1a"]] },
  bleu: { sombre: [["#14315c", "#a4cdff"]], clair: [["#d4e2f6", "#2457b8"]] },
  calcul: {
    sombre: [["#4d3a1b", "#f5cf86"], ["#53261f", "#ffb3a0"], ["#30244f", "#cdb8ff"]],
    clair: [["#efdfba", "#99681a"], ["#f2d5cd", "#b4442c"], ["#ddd3f1", "#5b3fb0"]],
  },
  rouge: { sombre: [["#42191c", "#e58a8d"]], clair: [["#f1d3d3", "#a8323a"]] },
  gris: { sombre: [["#2a2a2c", "#8f8b84"]], clair: [["#dedad2", "#77726a"]] },
};

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const melange = (a: string, b: string, t: number) => {
  const x = hex(a), y = hex(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i]! - v) * t)).join(",")})`;
};
/** Retard propre à chaque cellule, stable : un petit hachage de son rang. */
const RETARD = Array.from({ length: 9 }, (_, i) => (((i * 7919) % 97) / 97) * PIXELS.retardMax);

const CELL = 5, GAP = 1, TAILLE = 3 * CELL + 2 * GAP; // 17 unités : la grille tient dans 18 px CSS

export function PixelActivity({ motif, teinte, fond, calme, taille = 18 }: {
  motif: Motif; teinte: Teinte; fond: "sombre" | "clair"; calme: boolean; taille?: number;
}) {
  const id = useId().replace(/:/g, "");
  const nettes = useRef<(SVGRectElement | null)[]>([]);
  const halos = useRef<(SVGRectElement | null)[]>([]);
  const racine = useRef<SVGSVGElement>(null);
  // État de la boucle, hors de React : intensités courantes, horloge du motif, accent de réussite.
  const etat = useRef({ v: new Array<number>(9).fill(0), t: 0, flash: 0, accent: 0, raf: 0, vu: true });

  useEffect(() => {
    const e = etat.current;
    const m = MOTIFS[motif];
    const pal = TEINTES[teinte][fond];
    // Changement d'étape : la grille s'allume d'un bloc un instant (comme dans la référence), puis le nouveau motif part.
    e.t = 0;
    e.flash = calme ? 0 : PIXELS.flash;
    e.accent = motif === "valide" && !calme ? PIXELS.accent : 0;
    const dessiner = () => {
      const k = pal.length > 1 ? Math.floor(e.t / 1.0) % pal.length : 0; // « calcul » : une teinte par seconde
      const [profonde, claire] = pal[k]!;
      for (let i = 0; i < 9; i++) {
        const v = e.v[i]!;
        const c = melange(profonde, claire, v);
        // Une cellule éteinte reste visible (moins d'un cinquième) : le carré sombre de la référence, assez bas pour
        // qu'une croix ou une coche se lisent nettement contre lui.
        nettes.current[i]?.setAttribute("fill", c);
        nettes.current[i]?.setAttribute("opacity", String(0.18 + 0.82 * v));
        halos.current[i]?.setAttribute("fill", c);
        halos.current[i]?.setAttribute("opacity", String(Math.min(1, v * (1.1 + e.accent * 2.4))));
      }
    };
    const cible = (i: number) => {
      if (e.flash > 0) return 1;
      const d = m.duree ?? PIXELS.image;
      const n = m.images.length;
      const k = m.anime ? Math.floor(Math.max(0, e.t - RETARD[i]!) / d) % n : 0;
      return m.images[k]![i]!;
    };
    if (calme) {
      // Mouvement réduit : le motif se pose d'un coup, sans boucle. L'information (couleur, forme) reste entière.
      for (let i = 0; i < 9; i++) e.v[i] = m.images[0]![i]!;
      dessiner();
      return;
    }
    let prev = 0;
    const pas = (now: number) => {
      const dt = prev ? Math.min(0.05, (now - prev) / 1000) : 0;
      prev = now;
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      e.accent = Math.max(0, e.accent - dt);
      const k = 1 - Math.exp(-dt / PIXELS.tau); // fondu indépendant de la cadence d'affichage
      let ecart = 0;
      for (let i = 0; i < 9; i++) {
        const c = cible(i);
        e.v[i]! += (c - e.v[i]!) * k;
        ecart = Math.max(ecart, Math.abs(c - e.v[i]!));
      }
      dessiner();
      // Motif immobile atteint, flash et accent finis : la boucle se gare.
      const fini = !m.anime && e.flash === 0 && e.accent === 0 && ecart < 0.004;
      e.raf = fini || !e.vu || document.hidden ? 0 : requestAnimationFrame(pas);
    };
    e.raf = requestAnimationFrame(pas);
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([x]) => {
      e.vu = !!x?.isIntersecting;
      if (e.vu && !e.raf) { prev = 0; e.raf = requestAnimationFrame(pas); }
    });
    if (racine.current) io?.observe(racine.current);
    const visible = () => { if (!document.hidden && e.vu && !e.raf) { prev = 0; e.raf = requestAnimationFrame(pas); } };
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelAnimationFrame(e.raf); e.raf = 0;
      io?.disconnect();
      document.removeEventListener("visibilitychange", visible);
    };
  }, [motif, teinte, fond, calme]);

  const cases = Array.from({ length: 9 }, (_, i) => ({ x: (i % 3) * (CELL + GAP), y: Math.floor(i / 3) * (CELL + GAP) }));
  return (
    <svg ref={racine} className="cp-pixels" width={taille} height={taille} viewBox={`0 0 ${TAILLE} ${TAILLE}`} overflow="visible" aria-hidden="true" focusable="false">
      <defs>
        {/* Le halo : une copie floutée, sur une toute petite zone ; les carrés nets restent hors du filtre. */}
        <filter id={`cp-halo-${id}`} x="-100%" y="-100%" width="300%" height="300%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>
      <g filter={`url(#cp-halo-${id})`}>
        {cases.map((c, i) => <rect key={i} ref={(el) => { halos.current[i] = el; }} x={c.x - 0.5} y={c.y - 0.5} width={CELL + 1} height={CELL + 1} opacity="0" />)}
      </g>
      <g shapeRendering="crispEdges">
        {cases.map((c, i) => <rect key={i} ref={(el) => { nettes.current[i] = el; }} x={c.x} y={c.y} width={CELL} height={CELL} rx="0.6" opacity="0.18" />)}
      </g>
    </svg>
  );
}
