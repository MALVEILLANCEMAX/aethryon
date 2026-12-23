// Les décors peints : une toile d'un pixel par point, agrandie d'un nombre entier de fois. Peints une seule fois, puis refaits
// si la taille, le thème ou la saison changent : au repos, ils ne coûtent rien.
import { useEffect, useRef, type RefObject } from "react";
import { peindre, peindreFrise } from "./peinture";

type Peintre = (w: number, h: number, v: (nom: string) => string, neige: boolean, u: number) => Uint32Array;

function useToile(peintre: Peintre, cle: string): RefObject<HTMLCanvasElement> {
  const ref = useRef<HTMLCanvasElement>(null);
  const dernier = useRef(peintre);
  dernier.current = peintre;
  useEffect(() => {
    const toile = ref.current, hote = toile?.parentElement, g = toile?.getContext("2d");
    if (!toile || !hote || !g) return;
    let image = 0;
    const poser = () => {
      image = 0;
      const racine = document.documentElement, s = getComputedStyle(racine), v = (n: string) => s.getPropertyValue(n).trim();
      const u = parseFloat(v("--u")) || 3;
      const w = Math.ceil(hote.clientWidth / u), h = Math.ceil(hote.clientHeight / u);
      if (w < 8 || h < 8) return;
      toile.width = w; toile.height = h;
      toile.style.width = `${w * u}px`; toile.style.height = `${h * u}px`;
      const points = dernier.current(w, h, v, racine.getAttribute("data-saison") === "noel", u);
      g.putImageData(new ImageData(new Uint8ClampedArray(points.buffer as ArrayBuffer), w, h), 0, 0);
    };
    const demander = () => { if (!image) image = requestAnimationFrame(poser); };
    poser();
    const ro = new ResizeObserver(demander);
    ro.observe(hote);
    const mo = new MutationObserver(demander);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-saison", "style"] });
    return () => { ro.disconnect(); mo.disconnect(); cancelAnimationFrame(image); };
  }, [cle]);
  return ref;
}

/** La nuit de l'accueil. */
export function Scene({ lune, clairiere, branche, className = "" }: {
  /** Centre (fractions de la largeur et de la hauteur) et rayon (points) de la lune. */
  lune: { x: number; y: number; r: number };
  /** Largeur libre au centre, en pixels CSS. */
  clairiere: number;
  /** Une branche à tant de points du bas (petite fenêtre). */
  branche?: number;
  className?: string;
}) {
  const { x, y, r } = lune;
  const ref = useToile((w, h, v, neige, u) => peindre(w, h, {
    palette: {
      ciel: v("--s-ciel").split(/\s+/), etoile: v("--s-etoile"), etoileVive: v("--s-etoile-vive"), lune: v("--s-lune"), lune2: v("--s-lune-2"), halo: v("--s-halo"),
      loin: v("--s-loin"), bois: v("--s-bois"), boisClair: v("--s-bois-clair"), tronc: v("--s-tronc"), sol: v("--s-sol"), fond: v("--c-fond"), neige: v("--c-neige"),
    },
    neige,
    lune: { x: x * w, y: y * h, r },
    clairiere: [w / 2 - clairiere / u / 2, w / 2 + clairiere / u / 2],
    branche: branche ? { bas: branche, encre: v("--s-branche") } : undefined,
  }), `${x} ${y} ${r} ${clairiere} ${branche ?? ""}`);
  return <canvas ref={ref} className={`scene-toile ${className}`} aria-hidden="true" />;
}

/** La lisière, au bas des pages qui ont de la place. */
export function Frise() {
  const ref = useToile((w, h, v, neige) => peindreFrise(w, h, {
    loin: v("--f-loin"), bois: v("--f-bois"), boisClair: v("--f-bois-clair"), tronc: v("--f-bois"), sol: v("--f-sol"), neige: v("--c-neige"),
  }, neige), "");
  return <div className="frise" aria-hidden="true"><canvas ref={ref} className="scene-toile" /></div>;
}
