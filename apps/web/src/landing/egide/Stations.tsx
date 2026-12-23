// « Partout où tu es » (« Pixel Atelier », 2026-11-17 ; en grille bento depuis le 2026-12-22, pixel/bento.css) : la
// vitrine des produits AETHRYON. À gauche, sept tuiles (onglets ; AETHRYON pour Windows en large, en tête, 2026-12-23) : l'icône pixel du produit, son nom, son état s'il n'est
// pas « Disponible » ; un curseur pixel dans celle qu'on regarde. À droite, la scène : la DÉMONSTRATION du produit (Demos.tsx) en trois étapes de son vrai usage, qui se
// joue une fois quand on la regarde ; les trois pixels d'étape permettent d'y revenir, la flèche de la rejouer. Puis le
// nom, l'état s'il n'est pas « Disponible » (badge pixel), une phrase et l'action. Données et actions inchangées, sauf
// SmartCut : la suppression des silences, sans téléchargement tant que la 0.3 n'est pas validée dans Premiere Pro.
// Mouvement réduit : la dernière étape, d'emblée ; les étapes restent cliquables. Pré-rendu : la dernière étape aussi.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { cn } from "../../lib/cn.ts";
import { useCalm } from "../../lib/hooks.ts";
import { EXTENSION_AVAILABLE, EXTENSION_STATUS } from "../../lib/extension.ts";
import { DISCORD_INSTALL, DISCORD_PUBLIC, DISCORD_STATUS } from "../../lib/discord.ts";
import { usePrerender, useSiteOrigin } from "../../lib/prerender.ts";
import { isSolution, type SolutionId } from "../../lib/solutions.ts";
import { InstallQr } from "../../ui/InstallQr.tsx";
import { IconeProduit } from "../../ui/brand/IconeProduit.tsx";
import { Icone } from "../../ui/egide/Egide.tsx";
import { useT } from "../../i18n/accueil.ts";
import { Demo, type DemoId } from "./Demos.tsx";
import { SETUP_WINDOWS } from "../../lib/windows.ts";

type PorteId = DemoId;
/** Porte ↔ ancien sélecteur ?solution= (extension, ios, discord ; « web », l'usage sans rien installer, ouvre Tools). */
const SOLUTION_DE: Partial<Record<PorteId, SolutionId>> = { extension: "extension", iphone: "ios", discord: "discord", tools: "web" };
const PORTE_DE: Record<SolutionId, PorteId> = { extension: "extension", ios: "iphone", discord: "discord", web: "tools" };

interface Porte {
  id: PorteId;
  nom: string;
  court: string;
  /** « Disponible », ou l'état réel (bêta, en développement) : écrit à côté du nom quand ce n'est pas « Disponible ». */
  statut: string;
  phrase: string;
  actions?: ReactNode;
  extra?: ReactNode;
  attrs: Record<string, string>;
}

/** Durée de chaque étape de la démonstration (ms) : le temps de voir ce qui change. */
const ETAPES_MS = [1500, 1700];
const DERNIERE = 2;

/** Le curseur pixel devant le produit regardé (comme dans un menu de jeu) : une flèche de 3 × 5 points, en or. */
const Curseur = () => (
  <svg className="ap-curseur" viewBox="0 0 3 5" width={9} height={15} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <rect x={0} y={0} width={1} height={5} /><rect x={1} y={1} width={1} height={3} /><rect x={2} y={2} width={1} height={1} />
  </svg>
);

export function Stations() {
  const calm = useCalm();
  const t = useT();
  const P = t.portes;
  const prerender = usePrerender();
  const origine = useSiteOrigin();
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const demande = params.get("solution");
  const explicite = isSolution(demande) ? PORTE_DE[demande] : null;
  const [ouverte, setOuverte] = useState<PorteId>(explicite ?? "desktop");
  const onglets = useRef<(HTMLButtonElement | null)[]>([]);
  const scene = useRef<HTMLDivElement>(null);
  const focusSol: SolutionId = explicite ? SOLUTION_DE[explicite] ?? "ios" : "ios";

  // Démonstration : étape affichée (la dernière au pré-rendu et en mouvement réduit), clé qui la remonte pour rejouer les
  // entrées, minuteurs de la lecture en cours, scène à l'écran ou pas, et lecture en attente (la scène n'était pas vue).
  const [etape, setEtape] = useState(DERNIERE);
  const [lecture, setLecture] = useState(0);
  const minuteurs = useRef<number[]>([]);
  const vue = useRef(false);
  const attente = useRef(true);
  const arreter = () => { minuteurs.current.forEach((m) => window.clearTimeout(m)); minuteurs.current = []; };
  const jouer = () => {
    arreter();
    attente.current = false;
    if (calm) { setEtape(DERNIERE); return; }
    setLecture((n) => n + 1);
    setEtape(0);
    let t0 = 0;
    ETAPES_MS.forEach((ms, i) => { t0 += ms; minuteurs.current.push(window.setTimeout(() => setEtape(i + 1), t0)); });
  };
  const choisirEtape = (i: number) => { arreter(); attente.current = false; setEtape(i); };
  useEffect(() => () => arreter(), []);

  const PORTES: Porte[] = [
    {
      // AETHRYON Desktop 3 (2026-12-23) : le PC télécharge et convertit lui-même ; SmartCut et le panneau de Premiere Pro
      // s'installent depuis lui.
      id: "desktop", nom: P.desktop.nom, court: P.desktop.court, statut: "Bêta",
      phrase: P.desktop.phrase, attrs: { "data-surface-desktop": "" },
      extra: <p className="pt-note">{P.desktop.note}</p>,
      actions: <a href={SETUP_WINDOWS} download className="eg-btn eg-btn--principal" data-desktop-download=""><Icone nom="importer" taille="s" />{P.desktop.action}</a>,
    },
    {
      id: "extension", nom: P.extension.nom, court: P.extension.court,
      statut: EXTENSION_AVAILABLE ? "Disponible" : EXTENSION_STATUS.label,
      phrase: P.extension.phrase, attrs: { "data-surface-card": "extension" },
      actions: <Link to="/extension" className="eg-btn eg-btn--principal">{EXTENSION_AVAILABLE ? P.extension.installer : P.extension.decouvrir}<Icone nom="chevron" taille="s" /></Link>,
    },
    {
      id: "premiere", nom: P.premiere.nom, court: P.premiere.court, statut: "Disponible",
      phrase: P.premiere.phrase, attrs: { "data-surface-premiere": "" },
      extra: <p className="pt-note">{P.premiere.note}</p>,
      actions: <a href={SETUP_WINDOWS} download className="eg-btn eg-btn--principal" data-premiere-download=""><Icone nom="importer" taille="s" />{P.premiere.action}</a>,
    },
    {
      // SmartCut (suppression des silences), en BÊTA depuis le 2026-11-17 (lib/smartcut.ts) : AETHRYON pour Windows
      // l'installe en un clic (Applis) ; le ZIP à installer à la main reste sur /smartcut.
      id: "smartcut", nom: P.smartcut.nom, court: P.smartcut.court, statut: "Bêta",
      phrase: P.smartcut.phrase, attrs: { "data-surface-smartcut": "" },
      extra: <p className="pt-note">{P.smartcut.note}</p>,
      actions: <><a href={SETUP_WINDOWS} download className="eg-btn eg-btn--principal" data-smartcut-setup=""><Icone nom="importer" taille="s" />{P.smartcut.action}</a><Link to="/smartcut" className="eg-btn eg-btn--secondaire">{P.smartcut.page}</Link></>,
    },
    {
      id: "iphone", nom: P.iphone.nom, court: P.iphone.court, statut: "Disponible",
      phrase: P.iphone.phrase, attrs: { "data-surface-card": "iphone" },
      extra: <div className="pt-qr" data-install-qr="" data-device="desktop"><InstallQr url={`${origine}/installer`} className="size-[76px] shrink-0" /><p>{P.iphone.qr}</p></div>,
      actions: <Link to="/installer" className="eg-btn eg-btn--principal">{P.iphone.action}<Icone nom="chevron" taille="s" /></Link>,
    },
    {
      id: "discord", nom: P.discord.nom, court: P.discord.court, statut: DISCORD_STATUS.label,
      phrase: P.discord.phrase, attrs: { "data-surface-card": "discord" },
      actions: DISCORD_PUBLIC ? (
        <>
          <a href={DISCORD_INSTALL.user} target="_blank" rel="noopener noreferrer" className="eg-btn eg-btn--principal" data-install="user">
            {P.discord.ajouter}<Icone nom="ouvrir" taille="s" /><span className="eg-vh">{P.discord.nouvelOnglet}</span>
          </a>
          <a href={DISCORD_INSTALL.guild} target="_blank" rel="noopener noreferrer" className="eg-btn eg-btn--secondaire" data-install="guild">
            {P.discord.serveur}<span className="eg-vh">{P.discord.nouvelOnglet}</span>
          </a>
        </>
      ) : <Link to="/aide#etat" className="eg-btn eg-btn--secondaire">{P.discord.ou}</Link>,
    },
    {
      id: "tools", nom: P.tools.nom, court: P.tools.court, statut: "Disponible",
      phrase: P.tools.phrase, attrs: { "data-surface-tools": "" },
      actions: <Link to="/outils" className="eg-btn eg-btn--principal">{P.tools.action}<Icone nom="chevron" taille="s" /></Link>,
    },
  ];

  // Ancre #porte-<id> (panneau de l'accueil) : cette porte s'ouvre ; le navigateur fait défiler jusqu'à son onglet.
  useEffect(() => {
    const m = /^#porte-(desktop|extension|premiere|smartcut|iphone|discord|tools)$/.exec(hash);
    if (m) setOuverte(m[1] as PorteId);
  }, [hash]);

  // iPhone ou iPad : la porte du raccourci s'ouvre d'elle-même (après le premier rendu : le HTML pré-rendu reste stable).
  useEffect(() => {
    if (explicite) return;
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) setOuverte("iphone");
  }, [explicite]);

  // Lien direct ?solution= : l'accueil défile jusqu'à la porte ouverte (comme l'ancien sélecteur).
  useEffect(() => {
    if (!explicite) return;
    const id = window.setTimeout(() => {
      scene.current?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }, 450);
    return () => clearTimeout(id);
  }, [explicite]);

  // La scène à l'écran : la démonstration attendue se joue la première fois qu'on la voit.
  useEffect(() => {
    const el = scene.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((e) => {
      vue.current = e.some((x) => x.isIntersecting);
      if (vue.current && attente.current) jouer();
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [calm]); // eslint-disable-line react-hooks/exhaustive-deps

  // Une autre porte : sa démonstration se joue si la scène est à l'écran, sinon elle attend d'être vue.
  const premiere = useRef(true);
  useEffect(() => {
    if (premiere.current) { premiere.current = false; return; }
    if (vue.current) jouer();
    else { arreter(); attente.current = true; setEtape(DERNIERE); }
  }, [ouverte]); // eslint-disable-line react-hooks/exhaustive-deps

  const ouvrir = (id: PorteId) => setOuverte(id);
  const clavier = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = e.key === "ArrowDown" || e.key === "ArrowRight" ? (i + 1) % PORTES.length
      : e.key === "ArrowUp" || e.key === "ArrowLeft" ? (i - 1 + PORTES.length) % PORTES.length
      : e.key === "Home" ? 0 : e.key === "End" ? PORTES.length - 1 : -1;
    if (n < 0) return;
    e.preventDefault();
    ouvrir(PORTES[n]!.id);
    onglets.current[n]?.focus();
  };

  return (
    <section id="applications" aria-labelledby="t-partout" className="at-section ap">
      {/* Anciennes ancres de l'accueil : /#surfaces, /#solutions et /#demo arrivent ici. */}
      <span id="surfaces" aria-hidden="true" /><span id="solutions" aria-hidden="true" />
      <h2 id="t-partout" className="at-h2">{t.partout}</h2>
      <div className="ap-grille">
        <div className="ap-index" role="tablist" aria-label={t.facons} aria-orientation="vertical">
          {PORTES.map((p, i) => {
            const on = p.id === ouverte;
            return (
              <button key={p.id} ref={(el) => { onglets.current[i] = el; }} type="button" role="tab" id={`porte-${p.id}`} aria-controls={`panneau-${p.id}`}
                aria-selected={on} tabIndex={on ? 0 : -1} className="ap-nom" data-porte={p.id} onClick={() => ouvrir(p.id)} onKeyDown={(e) => clavier(e, i)}>
                <Curseur />
                <IconeProduit produit={p.id} size={42} />
                <span className="ap-nom-bas">{p.court}{p.statut !== "Disponible" && <span className="pix-badge" aria-hidden="true">{t.statuts[p.statut] ?? p.statut}</span>}</span>
              </button>
            );
          })}
        </div>

        <div className="ap-scene" ref={scene}>
          {PORTES.map((p) => {
            const on = p.id === ouverte;
            const sol = SOLUTION_DE[p.id];
            const legendes = t.demos[p.id]!;
            const e = on ? etape : DERNIERE;
            return (
              // Pré-rendu : les portes fermées n'ont pas l'attribut hidden (la règle [hidden] de Tailwind est !important) ;
              // data-sans-js les masque avec JavaScript (styles.css) et les montre sans (sans-js.css) : toutes lisibles.
              <article key={p.id} id={`panneau-${p.id}`} role="tabpanel" aria-labelledby={`porte-${p.id}`} hidden={!on && !prerender} data-sans-js={on ? undefined : ""}
                className={cn("ap-panneau", explicite === p.id && "is-focus")} data-statut={p.statut} {...p.attrs}>
                {/* Lien direct ?solution= (et accueil par défaut : le raccourci iPhone) : la surface visée est marquée. */}
                {sol && sol === focusSol && <div hidden data-panel={sol} />}
                <div className="ap-demo" data-ui="">
                  <Demo key={on ? `${p.id}-${lecture}` : p.id} id={p.id} etape={e} anime={on && lecture > 0 && !calm} />
                  <div className="ap-etapes" role="group" aria-label={`${t.demo} : ${p.court}`}>
                    <span className="ap-pas">
                      {legendes.map((l, i) => (
                        <button key={i} type="button" className="ap-pas-bouton" aria-pressed={e === i} data-fait={e >= i ? "" : undefined}
                          aria-label={`${t.etapeDemo(i + 1, legendes.length)} : ${l}`} onClick={() => choisirEtape(i)}><i /></button>
                      ))}
                    </span>
                    <span className="ap-legende" aria-hidden="true">{legendes[e]}</span>
                    <button type="button" className="ap-rejouer" aria-label={t.rejouer} onClick={jouer}><Icone nom="actualiser" taille="s" /></button>
                  </div>
                </div>
                <div className="ap-info">
                  <h3 className="ap-titre">{p.nom}{p.statut !== "Disponible" && <span className="ap-statut pix-badge">{t.statuts[p.statut] ?? p.statut}</span>}</h3>
                  <p className="ap-phrase">{p.phrase}</p>
                  {p.extra}
                  {p.actions && <div className="ap-actions">{p.actions}</div>}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
