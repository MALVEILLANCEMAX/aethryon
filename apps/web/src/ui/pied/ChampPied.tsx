// Champ de points du pied de page (d'après le comportement du footer de bencho.dev, observé et mesuré le 2026-10-29 ;
// modèle et réglages : ./champ.ts). Un relief de points ivoire, seul dans sa tuile ; au survol, les points proches du pointeur
// deviennent des caractères et laissent un sillage ; au clic ou au toucher, une onde de caractères en or part du point
// touché, s'élargit en ralentissant et s'éteint. Décor : caché aux lecteurs d'écran, jamais au clavier, aucun lien dedans.
//
// Dessin (canvas 2D) : la couche des points est peinte une fois (canvas hors écran) ; à chaque image, seules les cellules
// actives sont effacées et reçoivent leur caractère. Rien ne tourne au repos : la boucle s'arrête dès que tout est
// retombé (data-champ="repos"). Préparé seulement quand le pied approche de l'écran. Mouvement réduit (réglage d'Égide
// ou du système) : le relief seul, aucun écouteur. Couleurs lues sur le canvas (color : les points, accent-color : l'or),
// repeintes à chaque changement de thème.
import { useEffect, useRef, type ReactNode } from "react";
import { useMouvementComplet } from "../../lib/mouvement.ts";
import { Champ, CHAMP } from "./champ.ts";

const POLICE = `500 ${CHAMP.police}px "Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace`;

export function ChampPied({ className, children }: { className?: string; children?: ReactNode }) {
  const boite = useRef<HTMLDivElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const mouvement = useMouvementComplet();

  useEffect(() => {
    const el = boite.current, cv = toile.current;
    const ctx = cv?.getContext("2d");
    if (!el || !cv || !ctx) return;
    let champ: Champ | null = null;
    let statique: HTMLCanvasElement | null = null;
    let dpr = 1, raf = 0, avant = 0;
    let couleurs = { point: "", or: "" };

    // La couche des points, peinte une fois par taille et par thème.
    const construire = () => {
      const l = cv.clientWidth, h = cv.clientHeight;
      if (!l || !h) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(l * dpr);
      cv.height = Math.round(h * dpr);
      if (champ) champ.redimensionner(l, h);
      else champ = new Champ(l, h);
      const cs = getComputedStyle(cv);
      couleurs = { point: cs.color, or: cs.accentColor && cs.accentColor !== "auto" ? cs.accentColor : cs.color };
      statique ??= document.createElement("canvas");
      statique.width = cv.width;
      statique.height = cv.height;
      const s = statique.getContext("2d");
      if (!s) return;
      s.setTransform(dpr, 0, 0, dpr, 0, 0);
      s.fillStyle = couleurs.point;
      s.beginPath();
      const c = champ.c, rmax = CHAMP.point * Math.min(c.cl, c.ch);
      for (let i = 0; i < c.n; i++) {
        const b = c.base[i]!, x = c.x[i]!, y = c.y[i]!;
        if (!b) continue;
        const r = Math.max(CHAMP.pointMin, rmax * Math.sqrt(b));
        s.moveTo(x + r, y);
        s.arc(x, y, r, 0, Math.PI * 2);
      }
      s.fill();
      dessiner();
    };

    const dessiner = () => {
      if (!champ || !statique) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(statique, 0, 0);
      if (champ.calme()) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = couleurs.or;
      ctx.font = POLICE;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const c = champ.c, vues = champ.ondesVues();
      for (let i = 0; i < c.n; i++) {
        const n = champ.niveau(i, vues);
        if (!n) continue;
        // Le point de la cellule cède sa place au caractère (le point tient dans sa cellule : les voisins restent intacts).
        const x = c.x[i]!, y = c.y[i]!;
        ctx.clearRect(x - c.cl / 2, y - c.ch / 2, c.cl, c.ch);
        ctx.fillText(CHAMP.rampe.charAt(n), x, y);
      }
    };

    const boucle = (t: number) => {
      const encore = champ ? champ.avancer((t - avant) / 1000) : false;
      avant = t;
      dessiner();
      if (encore) raf = requestAnimationFrame(boucle);
      else { raf = 0; el.dataset.champ = "repos"; }
    };
    const reveiller = () => {
      if (raf || !champ) return;
      avant = performance.now();
      el.dataset.champ = "actif";
      raf = requestAnimationFrame(boucle);
    };

    const ici = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
    // Survol et sillage : souris et stylet (règle du site : pas de survol au doigt, où un glissement est un défilement).
    const bouge = (e: PointerEvent) => { if (!champ || e.pointerType === "touch") return; champ.bouger(...ici(e)); reveiller(); };
    const sort = () => { if (!champ) return; champ.sortir(); reveiller(); };
    const touche = (e: PointerEvent) => { if (!champ) return; champ.toucher(...ici(e)); reveiller(); };

    // Préparé quand le pied approche (le pied est sur toutes les pages : rien n'est calculé tant qu'il est loin).
    let pret = false;
    const preparer = () => {
      if (pret) return;
      pret = true;
      construire();
      void document.fonts?.load(POLICE).then(() => { if (raf === 0) dessiner(); }).catch(() => undefined);
      if (mouvement) {
        el.addEventListener("pointermove", bouge);
        el.addEventListener("pointerleave", sort);
        el.addEventListener("pointerdown", touche);
      }
    };
    el.dataset.champ = "repos";
    let vue: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === "undefined") preparer();
    else {
      vue = new IntersectionObserver((entrees) => { if (entrees.some((e) => e.isIntersecting)) { vue?.disconnect(); preparer(); } }, { rootMargin: "600px 0px" });
      vue.observe(el);
    }
    const taille = new ResizeObserver(() => { if (pret) construire(); });
    taille.observe(el);
    // Thème changé (Apparence, autre onglet) : couleurs relues, points repeints.
    const theme = () => { if (pret) construire(); };
    const racine = document.documentElement;
    racine.addEventListener("eg-theme", theme);
    const attributs = new MutationObserver(theme);
    attributs.observe(racine, { attributes: true, attributeFilter: ["data-eg-theme"] });

    return () => {
      cancelAnimationFrame(raf);
      vue?.disconnect();
      taille.disconnect();
      attributs.disconnect();
      racine.removeEventListener("eg-theme", theme);
      el.removeEventListener("pointermove", bouge);
      el.removeEventListener("pointerleave", sort);
      el.removeEventListener("pointerdown", touche);
    };
  }, [mouvement]);

  return (
    <div ref={boite} className={className} aria-hidden="true" data-champ="repos">
      <canvas ref={toile} className="pd-champ" />
      {children}
    </div>
  );
}
