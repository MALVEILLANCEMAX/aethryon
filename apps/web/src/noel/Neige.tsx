// La neige de l'accueil : des points, dans l'encre du thème, comme les ailes (« le point décore »). Elle tombe une
// vingtaine de secondes, s'efface, puis s'arrête : au repos, la page ne calcule rien. Une bourrasque (chouette touchée, fichier
// prêt) la relance quelques secondes. Rien quand l'onglet ou la scène n'est pas visible ; mouvement réduit : flocons posés.
// Toile de fond, derrière le contenu, sans pointeur. 30 images par seconde au plus.
import { useEffect, useRef } from "react";
import { BOURRASQUE } from "../lib/noel.ts";
import { useMouvementComplet } from "../lib/mouvement.ts";

interface Flocon { x: number; y: number; r: number; v: number; a: number; p: number; d: number }
const CHUTE = 22_000;
const RAFALE = 6_000;
const FONDU = 4_000; // après la chute, les derniers flocons s'effacent : la page se repose vite

export default function Neige() {
  const ref = useRef<HTMLCanvasElement>(null);
  const complet = useMouvementComplet();

  useEffect(() => {
    const toile = ref.current, g = toile?.getContext("2d");
    if (!toile || !g) return;
    let w = 0, h = 0, raf = 0, avant = 0, fin = 0, vent = 0, visible = true;
    let flocons: Flocon[] = [];
    let encre = "";

    const mesurer = () => {
      const r = toile.getBoundingClientRect();
      const d = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      toile.width = Math.round(w * d); toile.height = Math.round(h * d);
      g.setTransform(d, 0, 0, d, 0, 0);
      encre = getComputedStyle(toile).color;
    };
    const nombre = () => Math.round(Math.min(120, Math.max(36, (w * h) / 11_000)));
    const naitre = (y: number): Flocon => {
      const pres = Math.random(); // proche : plus gros, plus rapide, plus clair
      return { x: Math.random() * (w + 80) - 40, y, r: 0.9 + pres * 1.5, v: 30 + pres * 42, a: 0.22 + pres * 0.5, p: Math.random() * 6.28, d: 6 + Math.random() * 14 };
    };
    const dessiner = (t: number) => {
      const reste = complet ? Math.max(0, Math.min(1, 1 - (t - fin) / FONDU)) : 1;
      g.clearRect(0, 0, w, h);
      g.fillStyle = encre;
      for (const f of flocons) {
        g.globalAlpha = f.a * reste;
        g.beginPath();
        g.arc(f.x + Math.sin(f.p + t / 1600) * f.d, f.y, f.r, 0, 6.2832);
        g.fill();
      }
      g.globalAlpha = 1;
    };
    const image = (t: number) => {
      raf = 0;
      const dt = t - avant;
      if (dt >= 32) {
        avant = t;
        const s = Math.min(dt, 80) / 1000;
        vent *= 0.985;
        const tombe = t < fin;
        flocons = flocons.filter((f) => {
          f.y += f.v * s; f.x += vent * s * (0.5 + f.r / 2);
          if (f.x > w + 50) f.x -= w + 90;
          if (f.y < h + 6) return true;
          if (!tombe) return false;
          Object.assign(f, naitre(-6 - Math.random() * 40));
          return true;
        });
        if (t > fin + FONDU) flocons = [];
        dessiner(t);
      }
      if (flocons.length) lancer();
    };
    const lancer = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(image); };
    const reprendre = () => { if (flocons.length) { avant = performance.now(); lancer(); } };
    const semer = (duree: number, force: number) => {
      const t = performance.now();
      fin = Math.max(fin, t + duree);
      vent = force;
      for (let i = flocons.length; i < nombre(); i++) flocons.push(naitre(-6 - Math.random() * h));
      reprendre();
    };

    mesurer();
    if (!complet) {
      flocons = Array.from({ length: Math.round(nombre() * 0.7) }, () => naitre(Math.random() * h));
      dessiner(0);
    } else semer(CHUTE, 0);

    const rafale = () => { if (complet) semer(RAFALE, 150); };
    const onglet = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else reprendre(); };
    const io = new IntersectionObserver((e) => {
      visible = e.some((x) => x.isIntersecting);
      if (visible) reprendre(); else { cancelAnimationFrame(raf); raf = 0; }
    });
    io.observe(toile);
    const ro = new ResizeObserver(() => { mesurer(); dessiner(performance.now()); });
    ro.observe(toile);
    // Thème changé : l'encre suit.
    const theme = () => { encre = getComputedStyle(toile).color; dessiner(performance.now()); };
    document.documentElement.addEventListener("eg-theme", theme);
    window.addEventListener(BOURRASQUE, rafale);
    document.addEventListener("visibilitychange", onglet);
    return () => {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
      document.documentElement.removeEventListener("eg-theme", theme);
      window.removeEventListener(BOURRASQUE, rafale);
      document.removeEventListener("visibilitychange", onglet);
    };
  }, [complet]);

  return <canvas ref={ref} className="no-neige" aria-hidden="true" data-noel-neige="" />;
}
