// La neige : des flocons d'un ou deux points, qui descendent par pas d'un point (environ 14 images par seconde). Comme sur
// le site, elle tombe une vingtaine de secondes puis s'arrête : au repos, l'application ne calcule rien. Une bourrasque
// (fichier prêt, chouette touchée) la relance un instant. « Animations » coupé : quelques flocons posés.
import { useEffect, useRef } from "react";
import { hasard } from "./peinture";
import { useCalme } from "./theme";

interface Flocon { x: number; y: number; gros: boolean; pas: number; phase: number }
export const RAFALE = "aethryon:rafale";
export const rafale = () => window.dispatchEvent(new Event(RAFALE));
const CHUTE = 22_000, BOURRASQUE = 6_000, TIC = 70;

export function Neige() {
  const ref = useRef<HTMLCanvasElement>(null);
  const calme = useCalme();
  useEffect(() => {
    const toile = ref.current, hote = toile?.parentElement, g = toile?.getContext("2d");
    if (!toile || !hote || !g) return;
    const al = hasard(Date.now());
    let w = 0, h = 0, tic = 0, fin = 0, vent = 0, minuterie = 0;
    let flocons: Flocon[] = [];
    const naitre = (y: number): Flocon => { const pres = al(); return { x: Math.floor(al() * (w + 20)) - 10, y, gros: pres > 0.72, pas: pres > 0.72 ? 1 : pres > 0.3 ? 2 : 3, phase: Math.floor(al() * 40) }; };
    const dessiner = () => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = getComputedStyle(toile).color;
      for (const f of flocons) {
        const x = f.x + (((tic + f.phase) >> 4) & 1);
        g.globalAlpha = f.gros ? 0.95 : f.pas === 2 ? 0.6 : 0.35;
        g.fillRect(x, f.y, f.gros ? 2 : 1, f.gros ? 2 : 1);
      }
    };
    const mesurer = () => {
      const u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--u")) || 3;
      w = Math.ceil(hote.clientWidth / u); h = Math.ceil(hote.clientHeight / u);
      toile.width = w; toile.height = h;
      toile.style.width = `${w * u}px`; toile.style.height = `${h * u}px`;
      dessiner();
    };
    const avancer = () => {
      if (document.hidden) return;
      tic++;
      const tombe = Date.now() < fin;
      if (vent && tic % 8 === 0) vent -= 1;
      flocons = flocons.filter((f) => {
        if (tic % f.pas === 0) f.y++;
        if (vent) f.x += f.gros ? 2 : 1;
        if (f.x > w + 10) f.x = -10;
        if (f.y < h) return true;
        if (tombe) Object.assign(f, naitre(-2 - Math.floor(al() * 14)));
        return tombe;
      });
      dessiner();
      if (!flocons.length) { window.clearInterval(minuterie); minuterie = 0; }
    };
    const semer = (duree: number, force: number) => {
      fin = Math.max(fin, Date.now() + duree);
      vent = Math.max(vent, force);
      for (let i = flocons.length; i < Math.min(90, Math.round((w * h) / 420)); i++) flocons.push(naitre(-2 - Math.floor(al() * h)));
      if (!minuterie) minuterie = window.setInterval(avancer, TIC);
    };
    mesurer();
    if (calme) { flocons = Array.from({ length: Math.round((w * h) / 700) }, () => naitre(Math.floor(al() * h))); dessiner(); }
    else semer(CHUTE, 0);
    const ro = new ResizeObserver(mesurer);
    ro.observe(hote);
    const souffler = () => { if (!calme) semer(BOURRASQUE, 6); };
    window.addEventListener(RAFALE, souffler);
    return () => { window.clearInterval(minuterie); ro.disconnect(); window.removeEventListener(RAFALE, souffler); };
  }, [calme]);
  return <canvas ref={ref} className="neige-toile" aria-hidden="true" />;
}

// La neige posée sur le champ, comme sur le site (web/src/noel/NeigePosee.tsx) : trois petits tas.
const TAS: [string, number[]][] = [
  ["g", [1, 1, 2, 2, 3, 3, 4, 4, 3, 4, 3, 3, 2, 2, 3, 3, 2, 2, 1, 1, 1]],
  ["m", [1, 1, 2, 2, 3, 3, 2, 3, 2, 2, 1, 1]],
  ["d", [1, 1, 1, 2, 2, 3, 3, 4, 3, 3, 4, 3, 2, 2, 1, 1]],
];
export function NeigePosee() {
  return (
    <span className="tas" aria-hidden="true">
      {TAS.map(([cle, t]) => (
        <svg key={cle} className={`tas-${cle}`} viewBox={`0 0 ${t.length} 4`} style={{ width: `calc(${t.length} * var(--u))`, height: "calc(4 * var(--u))" }} shapeRendering="crispEdges">
          {t.map((n, x) => <rect key={x} x={x} y={4 - n} width={1} height={n} />)}
        </svg>
      ))}
    </span>
  );
}
