// Ligne supprimable (« liquid delete row », d'après dev_ya-delete-row.mp4) : au clic sur la corbeille, la ligne ne
// disparaît pas — une matière obsidienne naît SUR la corbeille et s'étend jusqu'aux bords de la ligne (bord droit
// ancré), pendant que le fichier se floute et s'éteint dessous ; « nom supprimé » et « Annuler » apparaissent quand la
// matière a la place. « Annuler » refait le chemin en sens inverse et le fichier revient, à la même place. À l'échéance,
// la capsule s'estompe et la place se referme ; les lignes suivantes remontent, la carte se resserre, le compteur suit.
//
// ── deux couches ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Le contenu normal (fourni par la surface) et la capsule coexistent, superposés : l'une s'efface pendant que l'autre
// apparaît, le retour est donc continu. La silhouette (fond) est animée par ses bords (left/top/right/bottom, rayon) à
// partir d'UNE progression ; le texte de la capsule n'est jamais mis à l'échelle : il est posé à sa place finale et
// découpé par la même silhouette (clip-path calculé des mêmes valeurs). Aucune transformation scaleX. Les couches sont
// animées par des valeurs Motion lancées dans le même tick (rien ne part une image après l'autre).
//
// ── ce que la ligne ne sait pas ──────────────────────────────────────────────────────────────────────────────────────
// Ce que « supprimer » veut dire (route, réversibilité) : c'est l'adaptateur de la surface (controleur.ts). La ligne lit
// la phase de SON élément et appelle le contrôleur ; un « Annuler » n'est montré que si la machine le permet vraiment.
//
// Politique de sécurité (style-src 'self') : aucun <style> injecté (pas de AnimatePresence « popLayout ») ; les styles
// posés pendant l'animation passent par le CSSOM. Ces lignes ne sont jamais pré-rendues (données du compte).
import { AnimatePresence, animate, motion, useIsPresent, useMotionValue, usePresence, useTransform, type MotionValue } from "motion/react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { useMouvementComplet } from "../../lib/mouvement.ts";
import { IconAlert, IconTrash } from "../Icon.tsx";
import type { ControleurSuppressions } from "./controleur.ts";
import { annulable, capsuleVisible, type EtatSuppression, type ModeSuppression } from "./machine.ts";
import { CALME, COMPTEUR, RATTRAPAGE, RESSORT_ESPACE, SUPPRESSION as S } from "./motion.ts";
import "./suppression.css";

const NB = " ";

// ---- modalité de la dernière interaction : un focus clavier dans la capsule suspend la période d'annulation ----------
let clavier = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey) clavier = true; }, true);
  window.addEventListener("pointerdown", () => { clavier = false; }, true);
}

/** Mouvement réduit (réglage d'Égide ou demande du système) : pas de morphose ni de flou, des fondus courts. */
function useCalme(): boolean { return !useMouvementComplet(); }

// ---- liste ----------------------------------------------------------------------------------------------------------

const ListeCtx = createContext<{ montee: boolean }>({ montee: false });

/**
 * Liste animée : arrivées (la place s'ouvre, le contenu arrive flou), départs (la place se referme), et l'état vide qui
 * prend la place de la dernière ligne. Pas d'écart CSS entre les lignes (une place à zéro en garderait un) : l'espace
 * vient de chaque ligne. `annonce` : la région polie des suppressions (useSuppressions).
 */
export function ListeSupprimable({ children, vide, annonce, className, label }: {
  children: ReactNode;
  /** État vide réel du produit, montré quand la dernière ligne est partie (même entrée que les lignes). */
  vide?: ReactNode;
  annonce?: string;
  className?: string;
  label?: string;
}) {
  const [montee, setMontee] = useState(false);
  useEffect(() => { setMontee(true); }, []);
  const lignes = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <ListeCtx.Provider value={{ montee }}>
      <ul className={cn("sl-liste", className)} aria-label={label} data-sl-liste="">
        <AnimatePresence initial={false}>
          {lignes.length ? lignes : vide ? <EspaceAnime key="sl-vide" className="sl-vide-place" data-sl-vide="">{vide}</EspaceAnime> : null}
        </AnimatePresence>
      </ul>
      <p className="sr-only" aria-live="polite" data-sl-annonce="">{annonce ?? ""}</p>
    </ListeCtx.Provider>
  );
}

/**
 * La place d'une ligne dans la liste : elle s'ouvre à l'arrivée et se referme au départ, au ressort mesuré sur la
 * référence (la carte, qui n'a pas de hauteur imposée, suit d'elle-même). Le dépassement d'un départ est rendu par une
 * marge négative passagère (une hauteur ne descend pas sous zéro). Au repos, aucun style : hauteur naturelle.
 */
function EspaceAnime({ children, className, onSortieDebut, onSortieFin, "data-sl-vide": dataVide, enfantRef }: {
  children: ReactNode;
  className?: string;
  "data-sl-vide"?: string;
  /** Départ : la place commence à se refermer (la capsule s'estompe en même temps). */
  onSortieDebut?: () => void;
  onSortieFin?: () => void;
  enfantRef?: (el: HTMLLIElement | null) => void;
}) {
  const { montee } = useContext(ListeCtx);
  const calme = useCalme();
  const [present, retirer] = usePresence();
  const ref = useRef<HTMLLIElement | null>(null);
  const espace = useMotionValue(-1);
  const arrivee = useRef(montee); // lu au montage seulement : les lignes du premier rendu n'entrent pas
  useEffect(() => espace.on("change", (v) => {
    const el = ref.current;
    if (!el) return;
    if (v < 0 && !el.dataset.anime) return;
    el.style.height = `${Math.max(0, v)}px`;
    el.style.marginBottom = v < 0 ? `${v}px` : "";
  }), [espace]);
  const libre = () => {
    const el = ref.current;
    if (!el) return;
    delete el.dataset.anime;
    el.style.height = ""; el.style.marginBottom = ""; el.style.overflow = "";
  };
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !arrivee.current) return;
    const h = el.scrollHeight;
    el.dataset.anime = "1";
    el.style.overflow = "clip";
    espace.jump(0); // jump : aucune vitesse héritée (set() en donnerait une énorme au ressort)
    const a = animate(espace, h, calme ? { duration: 0 } : RESSORT_ESPACE);
    a.then(libre);
    return () => a.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (present) return;
    const el = ref.current;
    if (!el) { retirer(); return; }
    onSortieDebut?.();
    el.dataset.anime = "1";
    el.style.overflow = "clip";
    espace.jump(el.offsetHeight);
    // Mouvement réduit : un fondu court (la ligne), puis la place se ferme d'un coup.
    const a = animate(espace, 0, calme ? { duration: 0, delay: CALME.sortie } : { ...RESSORT_ESPACE, delay: -RATTRAPAGE });
    a.then(() => { onSortieFin?.(); retirer(); });
    return () => a.stop();
  }, [present]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <li ref={(el) => { ref.current = el; enfantRef?.(el); }} className={cn("sl-place", className)} data-sl-vide={dataVide}>
      {arrivee.current ? <Arrivee calme={calme}>{children}</Arrivee> : children}
    </li>
  );
}

/** Contenu d'une nouvelle ligne : il arrive flou, de 6 px plus haut, pendant que la place s'ouvre. */
function Arrivee({ children, calme }: { children: ReactNode; calme: boolean }) {
  return (
    <motion.div className="sl-arrivee"
      initial={calme ? { opacity: 0 } : { opacity: 0, y: S.arrivee.decalage, filter: `blur(${S.arrivee.flou}px)` }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
      transition={calme ? { duration: CALME.fondu } : { delay: S.arrivee.retard, duration: S.arrivee.duree, ease: S.arrivee.ease }}>
      {children}
    </motion.div>
  );
}

// ---- ligne ----------------------------------------------------------------------------------------------------------

interface LigneCtxValeur {
  /** Demande la suppression ; `origine` : l'élément d'où naît la capsule (la corbeille, ou le bouton d'un menu). */
  demander(origine?: HTMLElement | null): void;
  etat: EtatSuppression | undefined;
  libelle: string;
}
const LigneCtx = createContext<LigneCtxValeur | null>(null);

/** Flou en px → filtre CSS (aucun filtre au repos : les glyphes restent nets, aucune couche de composition inutile). */
const filtre = (v: number) => (v > 0.05 ? `blur(${v.toFixed(2)}px)` : "none");

/** Ce que la ligne fait de la ligne d'une surface : à placer dans un <ListeSupprimable>. */
export function LigneSupprimable({ id, libelle, controleur, etat, mode, message, children, className, bande = "origine", ...data }: {
  id: string;
  /** Nom de l'élément (capsule, annonces, nom des boutons). */
  libelle: string;
  controleur: ControleurSuppressions;
  etat: EtatSuppression | undefined;
  /** Mode de CETTE suppression, s'il diffère de celui de l'adaptateur (ex. arrêter un export en cours). */
  mode?: ModeSuppression;
  /** Texte de la capsule (par défaut « nom supprimé ») : le nom se tronque, le verbe reste lisible. */
  message?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Bande du message et d'« Annuler » : sur la ligne de l'origine (lignes) ou au milieu (cartes hautes). */
  bande?: "origine" | "centre";
  [k: `data-${string}`]: string | undefined;
}) {
  const calme = useCalme();
  const ligne = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLLIElement | null>(null);
  const origine = useRef<HTMLElement | null>(null);
  const focaliser = useRef(false);
  const phase = etat?.phase ?? "idle";
  const modeEffectif = etat?.mode ?? mode ?? "differee";
  const voile = capsuleVisible(phase, modeEffectif);
  const attente = phase === "committing" && modeEffectif === "immediate";
  const [capsule, setCapsuleEtat] = useState<{ geo: Geo; ouverte: boolean; focus: boolean } | null>(null);
  const capsuleRef = useRef(capsule);
  const setCapsule = (c: typeof capsule) => { capsuleRef.current = c; setCapsuleEtat(c); };
  const [sortie, setSortie] = useState(false);
  const sortieRef = useRef(false);

  // Les couches sont animées par des valeurs Motion (en JS, sur la même horloge) lancées dans le MÊME tick que la
  // forme : le fichier commence à se flouter à l'image même où la matière avance (une animation d'élément partirait
  // une image plus tard). La progression `p` (0 : la corbeille, 1 : la ligne) porte toute la géométrie de la capsule.
  const p = useMotionValue(0);
  const contenuOpacite = useMotionValue(1);
  const contenuFlou = useMotionValue(0);
  const contenuFiltre = useTransform(contenuFlou, filtre);
  const capsuleOpacite = useMotionValue(1);
  const capsuleFlou = useMotionValue(0);
  const capsuleFiltre = useTransform(capsuleFlou, filtre);
  const anims = useRef<{ stop(): void }[]>([]);
  const jouer = (...a: { stop(): void }[]) => { for (const x of anims.current) x.stop(); anims.current = a; };
  useEffect(() => () => { for (const x of anims.current) x.stop(); }, []);

  // La capsule suit la phase : ouverte (mesurée au moment même), refermée (elle se rétracte puis disparaît). Chaque
  // mouvement repart de la position ACTUELLE : un « Annuler » pendant l'expansion la ramène de là, sans saut.
  useLayoutEffect(() => {
    if (sortieRef.current) return;
    const c = capsuleRef.current;
    if (voile) {
      if (!c) { p.jump(calme ? 1 : 0); capsuleOpacite.jump(calme ? 0 : 1); capsuleFlou.jump(0); }
      setCapsule({ geo: c?.geo ?? mesurer(ligne.current!, origine.current, bande), ouverte: true, focus: focaliser.current });
      focaliser.current = false;
      const avance = c ? 0 : -RATTRAPAGE; // une capsule rouverte repart d'où elle est : rien à rattraper
      jouer(
        animate(p, 1, calme ? { duration: 0 } : { duration: S.expansion.duree, ease: S.expansion.ease, delay: avance }),
        animate(capsuleOpacite, 1, { duration: calme ? CALME.fondu : 0 }),
        animate(contenuOpacite, 0, calme ? { duration: CALME.fondu } : { duration: S.contenuSortie.duree, ease: S.contenuSortie.ease, delay: avance }),
        animate(contenuFlou, calme ? 0 : S.contenuSortie.flou, { duration: calme ? 0 : S.contenuSortie.duree, ease: S.contenuSortie.ease, delay: avance }),
      );
    } else if (c?.ouverte) {
      // Le focus était dans la capsule (« Annuler ») : il revient à la corbeille, de nouveau accessible.
      if (ligne.current?.querySelector(".sl-capsule")?.contains(document.activeElement)) {
        const o = origine.current;
        requestAnimationFrame(() => { if (o?.isConnected) o.focus({ preventScroll: true }); });
      }
      setCapsule({ ...c, ouverte: false });
      const fermee = () => { if (capsuleRef.current && !capsuleRef.current.ouverte) setCapsule(null); };
      const retour = calme ? { duration: CALME.fondu } : { delay: S.contenuRetour.retard - RATTRAPAGE, duration: S.contenuRetour.duree, ease: S.contenuRetour.ease };
      jouer(
        // Mouvement réduit : la forme ne bouge pas, elle s'efface seulement (la progression sert alors de minuterie).
        calme ? animate(p, 1, { duration: CALME.fondu, onComplete: fermee }) : animate(p, 0, { duration: S.retraction.duree, ease: S.retraction.ease, delay: -RATTRAPAGE, onComplete: fermee }),
        animate(capsuleOpacite, 0, calme ? { duration: CALME.fondu } : { duration: S.retraction.fondu, ease: S.retraction.easeFondu, delay: -RATTRAPAGE }),
        animate(contenuOpacite, 1, retour),
        animate(contenuFlou, 0, calme ? { duration: 0 } : retour),
      );
    }
  }, [voile, bande]); // eslint-disable-line react-hooks/exhaustive-deps

  const ctx: LigneCtxValeur = {
    etat, libelle,
    demander: (o) => {
      origine.current = o ?? null;
      focaliser.current = true;
      controleur.demander(id, libelle, mode);
    },
  };

  /** Départ (la place commence à se refermer, même tick) : la capsule s'estompe et se floute ; sans capsule (élément
   *  expiré, supprimé ailleurs), c'est la ligne elle-même qui s'efface. */
  const surSortieDebut = () => {
    sortieRef.current = true;
    setSortie(true);
    const fondu = calme ? { duration: CALME.sortie } : { duration: S.disparition.duree, ease: S.disparition.ease, delay: -RATTRAPAGE };
    jouer(...(capsuleRef.current
      ? [animate(capsuleOpacite, 0, fondu), animate(capsuleFlou, calme ? 0 : S.disparition.flou, fondu)]
      : [animate(contenuOpacite, 0, fondu), animate(contenuFlou, calme ? 0 : S.disparition.flou, fondu)]));
    // Le focus était dans la ligne qui part : il va à la ligne suivante (ou précédente), jamais dans le vide.
    const li = place.current;
    if (li && li.contains(document.activeElement)) {
      const voisine = [li.nextElementSibling, li.previousElementSibling].find((x) => x instanceof HTMLElement && !x.hasAttribute("data-sl-vide"));
      const cible = voisine?.querySelector<HTMLElement>("[data-sl-corbeille], a[href], button:not([disabled])") ?? li.closest("section")?.querySelector<HTMLElement>("h2, h3");
      if (cible) { if (!cible.hasAttribute("tabindex") && /^H\d$/.test(cible.tagName)) cible.tabIndex = -1; cible.focus({ preventScroll: true }); }
    }
  };

  return (
    <EspaceAnime enfantRef={(el) => { place.current = el; }} onSortieDebut={surSortieDebut} onSortieFin={() => controleur.sortie(id)}>
      <LigneCtx.Provider value={ctx}>
        <div ref={ligne} className={cn("sl-ligne", className)} data-sl-phase={phase} data-sl-id={id} aria-busy={attente || undefined} {...data}>
          <motion.div className="sl-contenu" inert={voile || attente || sortie} style={{ opacity: contenuOpacite, filter: contenuFiltre }}>
            {children}
          </motion.div>
          {/* Son propre AnimatePresence : une ligne présente au premier rendu de la liste est un enfant « initial » de
              l'AnimatePresence de la liste (initial={false}), et Motion transmet ce refus d'animation initiale à TOUT
              composant monté plus tard dans cet enfant — le message et « Annuler » naîtraient déjà dans leur état final. */}
          <AnimatePresence>
            {capsule && (
              <Capsule key="capsule" geo={capsule.geo} ouverte={capsule.ouverte} sortie={sortie} calme={calme} etat={etat} libelle={libelle} message={message}
                p={p} opacite={capsuleOpacite} filtre={capsuleFiltre} focus={capsule.focus} onAnnuler={() => controleur.annuler(id)}
                onSuspendre={() => controleur.suspendre(id)} onReprendre={() => controleur.reprendre(id)} />
            )}
          </AnimatePresence>
          {phase === "error" && etat?.echec === "suppression" && (
            <p className="sl-erreur" role="alert" data-sl-erreur=""><IconAlert size={16} className="shrink-0" />Suppression impossible{NB}: {etat.erreur}</p>
          )}
        </div>
      </LigneCtx.Provider>
    </EspaceAnime>
  );
}

/** La corbeille d'une ligne : discrète, révélée au survol (toujours visible au toucher et au clavier). */
export function BoutonSupprimer({ className, label }: { className?: string; label?: string }) {
  const ctx = useContext(LigneCtx);
  if (!ctx) throw new Error("BoutonSupprimer hors d'une LigneSupprimable");
  const phase = ctx.etat?.phase ?? "idle";
  const occupe = phase !== "idle" && phase !== "error";
  return (
    <button type="button" className={cn("sl-corbeille", className)} aria-label={label ?? `Supprimer ${ctx.libelle}`} title="Supprimer"
      disabled={occupe} data-sl-corbeille="" onClick={(e) => ctx.demander(e.currentTarget)}>
      <IconTrash size={19} />
    </button>
  );
}

/** Pour une surface qui demande la suppression d'ailleurs (menu « ⋯ ») : la même demande, avec son origine. */
export function useDemandeSuppression(): (origine?: HTMLElement | null) => void {
  const ctx = useContext(LigneCtx);
  if (!ctx) throw new Error("useDemandeSuppression hors d'une LigneSupprimable");
  return ctx.demander;
}

// ---- capsule --------------------------------------------------------------------------------------------------------

/** Géométrie mesurée au clic, dans le repère de la ligne : la silhouette de départ (l'origine) et celle d'arrivée (la
 *  ligne entière), plus la bande du contenu. Rien n'est estimé d'après la longueur d'un texte. */
interface Geo { l: number; t: number; r: number; b: number; r0: number; r1: number; ow: number; oh: number; bandeT: number; bandeH: number }

function mesurer(ligne: HTMLElement, origine: HTMLElement | null, bande: "origine" | "centre"): Geo {
  const L = ligne.getBoundingClientRect();
  const r1 = parseFloat(getComputedStyle(ligne).borderTopLeftRadius) || 12;
  let x: number, y: number, w: number, h: number, r0: number;
  if (origine && ligne.contains(origine)) {
    const R = origine.getBoundingClientRect();
    // Taille de mise en page (sans l'échelle passagère de la pression) autour du centre réel.
    w = origine.offsetWidth || R.width; h = origine.offsetHeight || R.height;
    x = R.left + R.width / 2 - L.left - w / 2; y = R.top + R.height / 2 - L.top - h / 2;
    r0 = parseFloat(getComputedStyle(origine).borderTopLeftRadius) || 8;
    r0 = Math.min(r0, w / 2, h / 2);
  } else {
    // Sans origine (suppression reprise d'une visite précédente) : un carré de corbeille au bord droit.
    w = h = Math.min(44, L.height); x = L.width - 12 - w; y = (L.height - h) / 2; r0 = 8;
  }
  const bandeH = h;
  const bandeT = bande === "centre" ? (L.height - bandeH) / 2 : y;
  return { l: x, t: y, r: L.width - (x + w), b: L.height - (y + h), r0, r1, ow: w, oh: h, bandeT, bandeH };
}

function Capsule({ geo, ouverte, sortie, calme, etat, libelle, message, p, opacite, filtre: filtreCapsule, focus, onAnnuler, onSuspendre, onReprendre }: {
  geo: Geo; ouverte: boolean; sortie: boolean; calme: boolean; etat: EtatSuppression | undefined; libelle: string; message?: ReactNode;
  /** Progression de la forme (0 : la corbeille, 1 : la ligne), opacité et filtre de la capsule : animés par la ligne. */
  p: MotionValue<number>; opacite: MotionValue<number>; filtre: MotionValue<string>;
  focus: boolean; onAnnuler(): void; onSuspendre(): void; onReprendre(): void;
}) {
  // Les quatre bords et le rayon, tirés de la même progression : le bord droit reste près de la corbeille, le gauche
  // part vers la gauche ; le haut et le bas s'ouvrent de la hauteur de la corbeille à celle de la ligne.
  const left = useTransform(p, (v) => (1 - v) * geo.l);
  const top = useTransform(p, (v) => (1 - v) * geo.t);
  const right = useTransform(p, (v) => (1 - v) * geo.r);
  const bottom = useTransform(p, (v) => (1 - v) * geo.b);
  const rayon = useTransform(p, (v) => geo.r0 + (geo.r1 - geo.r0) * v);
  const decoupe = useTransform(p, (v) => `inset(${(1 - v) * geo.t}px ${(1 - v) * geo.r}px ${(1 - v) * geo.b}px ${(1 - v) * geo.l}px round ${geo.r0 + (geo.r1 - geo.r0) * v}px)`);
  const annuler = useRef<HTMLButtonElement>(null);
  const peutAnnuler = annulable(etat) && ouverte;
  // La période est finie et le serveur tarde à confirmer : on ne dit plus « supprimé », mais « suppression… » (après
  // 400 ms seulement, pour qu'une réponse rapide ne fasse rien clignoter). Un échec ramènera la ligne, avec le message.
  const [lent, setLent] = useState(false);
  useEffect(() => {
    if (etat?.phase !== "committing") { setLent(false); return; }
    const t = window.setTimeout(() => setLent(true), 400);
    return () => window.clearTimeout(t);
  }, [etat?.phase]);

  // « Annuler » prend le focus quand la suppression vient d'un geste dans cette ligne (clavier ou pointeur).
  useEffect(() => {
    if (!focus) return;
    const f = requestAnimationFrame(() => annuler.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(f);
  }, [focus]);

  const nom = <span className="sl-message-nom" title={libelle}>{libelle}</span>;
  const etatCapsule = sortie ? "sortie" : ouverte ? "ouverte" : "fermee";
  return (
    <motion.div className="sl-capsule" data-sl-capsule={etatCapsule} style={{ opacity: opacite, filter: filtreCapsule }}>
      <motion.div className="sl-capsule-fond" style={{ left, top, right, bottom, borderRadius: rayon }} />
      <motion.div className="sl-capsule-contenu" style={{ clipPath: decoupe }}>
        <div className="sl-capsule-bande" style={{ top: geo.bandeT, height: geo.bandeH, right: geo.r }}>
          <motion.p className="sl-message"
            initial={calme ? { opacity: 0 } : { opacity: 0, x: S.message.decalage, filter: `blur(${S.message.flou}px)` }}
            animate={ouverte && !sortie ? { opacity: 1, x: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }
              : { opacity: 0, filter: calme ? "blur(0px)" : `blur(${S.contenuCapsuleSortie.flou}px)` }}
            transition={ouverte && !sortie
              ? (calme ? { duration: CALME.fondu } : { delay: S.message.retard, duration: S.message.duree, ease: S.message.ease })
              : { duration: S.contenuCapsuleSortie.duree }}>
            {etat?.echec === "restauration" && etat.phase === "undoable"
              ? <span className="sl-message-erreur">Pas rétabli{NB}: {etat.erreur}</span>
              : etat?.phase === "requesting" ? <>{nom}<span className="sl-message-verbe">…</span></>
              : etat?.phase === "restoring" ? <span className="sl-message-verbe">Rétablissement…</span>
              : lent ? <>{nom}<span className="sl-message-verbe">suppression…</span></>
              : message ?? <>{nom}<span className="sl-message-verbe">supprimé</span></>}
          </motion.p>
          {etat?.mode !== "immediate" && (
            <motion.button ref={annuler} type="button" className="sl-annuler" disabled={!peutAnnuler} aria-label={`Annuler la suppression de ${libelle}`}
              data-sl-annuler="" onClick={() => { if (peutAnnuler) onAnnuler(); }}
              onFocus={() => { if (clavier) onSuspendre(); }} onBlur={() => onReprendre()}
              initial={calme ? { opacity: 0 } : { opacity: 0, scale: S.annuler.echelle, filter: `blur(${S.annuler.flou}px)` }}
              animate={ouverte && !sortie ? { opacity: 1, scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }
                : { opacity: 0, filter: calme ? "blur(0px)" : `blur(${S.contenuCapsuleSortie.flou}px)` }}
              transition={ouverte && !sortie
                ? (calme ? { duration: CALME.fondu } : { delay: S.annuler.retard, duration: S.annuler.duree, ease: S.annuler.ease })
                : { duration: S.contenuCapsuleSortie.duree }}>
              Annuler
            </motion.button>
          )}
          <span className="sl-capsule-corbeille" aria-hidden="true" style={{ width: geo.ow, height: geo.oh, borderRadius: geo.r0 }}>
            <IconTrash size={19} />
            {!calme && etat?.phase === "undoable" && <Decompte etat={etat} />}
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
}

/** La période d'annulation, visible : un fin anneau qui se vide dans le carré rouge (rien de plus). Suspendue, elle
 *  s'arrête ; reprise, elle repart de ce qui reste. */
function Decompte({ etat }: { etat: EtatSuppression }) {
  const fait = useMotionValue(0);
  const offset = useTransform(fait, (v) => `${v * 100}`);
  useEffect(() => {
    const total = etat.duree ?? 1;
    const reste = etat.echeance !== undefined ? Math.max(0, etat.echeance - Date.now()) : (etat.reste ?? total);
    fait.jump(1 - reste / total);
    if (etat.echeance === undefined) return; // suspendue
    const a = animate(fait, 1, { duration: reste / 1000, ease: "linear" });
    return () => a.stop();
  }, [etat.echeance, etat.reste, etat.duree, fait]);
  return (
    <svg className="sl-decompte" viewBox="0 0 36 36" aria-hidden="true" focusable="false">
      <motion.circle cx="18" cy="18" r="15.5" pathLength={100} strokeDasharray="100 100" style={{ strokeDashoffset: offset as MotionValue<string> }} />
    </svg>
  );
}

// ---- compteur -------------------------------------------------------------------------------------------------------

/** Nombre qui change sur place : l'ancien s'efface flou, le nouveau arrive flou (empilés dans la même case). */
export function CompteurAnime({ valeur, className }: { valeur: number; className?: string }) {
  const calme = useCalme();
  return (
    <span className={cn("sl-compteur", className)} data-sl-compteur={valeur}>
      <AnimatePresence initial={false}>
        <Chiffre key={valeur}
          initial={calme ? { opacity: 0 } : { opacity: 0, filter: `blur(${COMPTEUR.flou}px)` }}
          animate={{ opacity: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
          exit={calme ? { opacity: 0, transition: { duration: CALME.fondu } } : { opacity: 0, filter: `blur(${COMPTEUR.flou}px)`, transition: { duration: COMPTEUR.sortie } }}
          transition={calme ? { duration: CALME.fondu } : { delay: COMPTEUR.retard, duration: COMPTEUR.entree }}>
          {valeur}
        </Chiffre>
      </AnimatePresence>
    </span>
  );
}

function Chiffre(props: ComponentProps<typeof motion.span>) {
  const present = useIsPresent();
  return <motion.span className="sl-compteur-n tabular" aria-hidden={present ? undefined : true} {...props} />;
}
