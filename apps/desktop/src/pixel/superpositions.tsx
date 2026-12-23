// Ce qui se pose par-dessus la page : menu, dialogue, avis (trois au plus, 5 s ; 8 s pour une erreur) et bulles d'aide.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { typo } from "../lib/format";
import { naviguer, positionAuPoint, premierActif } from "../lib/menu";
import type { NomGlyphe } from "./grilles";
import { Icone } from "./Icone";
import { Bouton, BoutonIcone } from "./ui";

// ---- Menu ------------------------------------------------------------------------------------------------------------
// Le focus reste sur le conteneur (`aria-activedescendant`) : flèches, Début, Fin, première lettre, Entrée, Échap.
export interface ElementMenu {
  id: string;
  libelle: string;
  icone?: NomGlyphe;
  kbd?: string;
  danger?: boolean;
  desactive?: boolean;
  /** Pourquoi il est désactivé (infobulle). */
  raison?: string;
  separateurAvant?: boolean;
}
let compteur = 0;

export function Menu({ ancre, point, elements, onChoisir, onFermer, aligne = "droite", libelle }: {
  /** Reprend le focus à la fermeture ; sans `point`, le menu s'ouvre sous lui. */
  ancre: HTMLElement;
  point?: { x: number; y: number };
  elements: ElementMenu[];
  onChoisir: (id: string) => void;
  onFermer: () => void;
  aligne?: "droite" | "gauche";
  libelle: string;
}) {
  const boite = useRef<HTMLDivElement>(null);
  const [ident] = useState(() => `menu-${++compteur}`);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [hl, setHl] = useState(() => premierActif(elements));
  const icones = elements.some((e) => e.icone);
  const fermer = useRef(onFermer);
  fermer.current = onFermer;
  useLayoutEffect(() => {
    const l = boite.current?.offsetWidth || 220, h = boite.current?.offsetHeight || 200;
    const vue = { largeur: window.innerWidth, hauteur: window.innerHeight };
    if (point) setPos(positionAuPoint(point.x, point.y, l, h, vue));
    else {
      const r = ancre.getBoundingClientRect();
      const y = r.bottom + 8 + h > vue.hauteur - 8 ? r.top - h - 8 : r.bottom + 8;
      setPos({ x: Math.round(Math.max(8, Math.min(aligne === "droite" ? r.right - l : r.left, vue.largeur - l - 8))), y: Math.round(Math.max(8, y)) });
    }
    boite.current?.focus({ preventScroll: true });
  }, [ancre, aligne, point?.x, point?.y]);
  useEffect(() => {
    const dehors = (e: MouseEvent) => { if (!boite.current?.contains(e.target as Node)) fermer.current(); };
    const ouvert = performance.now();
    const defile = (e: Event) => { if (performance.now() - ouvert > 150 && !boite.current?.contains(e.target as Node)) fermer.current(); };
    const flou = () => fermer.current();
    window.addEventListener("mousedown", dehors);
    window.addEventListener("scroll", defile, true);
    window.addEventListener("blur", flou);
    return () => { window.removeEventListener("mousedown", dehors); window.removeEventListener("scroll", defile, true); window.removeEventListener("blur", flou); };
  }, []);
  const executer = (i: number) => {
    const el = elements[i];
    if (!el || el.desactive) return;
    onFermer();
    onChoisir(el.id);
  };
  return createPortal(
    <div ref={boite} className="menu" role="menu" tabIndex={-1} aria-label={libelle} aria-activedescendant={hl >= 0 ? `${ident}-${elements[hl]!.id}` : undefined}
      style={{ left: pos?.x ?? -9999, top: pos?.y ?? -9999 }}
      onKeyDown={(e) => {
        const n = naviguer(elements, hl, e.key);
        if (n !== null && !e.ctrlKey && !e.altKey) { e.preventDefault(); setHl(n); return; }
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); executer(hl); }
        else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); onFermer(); ancre.focus({ preventScroll: true }); }
      }}>
      {elements.map((el, i) => (
        <div key={el.id} role="none">
          {el.separateurAvant && <div className="sep" role="separator" />}
          <div id={`${ident}-${el.id}`} role="menuitem" aria-disabled={el.desactive || undefined} title={el.desactive ? el.raison : undefined}
            className={`mi${i === hl ? " is-hl" : ""}${el.danger ? " mi--danger" : ""}${el.desactive ? " mi--off" : ""}`}
            onMouseEnter={() => !el.desactive && setHl(i)} onClick={() => executer(i)}>
            {el.icone ? <Icone nom={el.icone} /> : icones && <span className="mi-sans" />}
            <span className="mi-lbl">{el.libelle}</span>
            {el.kbd && <span className="kbd">{el.kbd}</span>}
          </div>
        </div>
      ))}
    </div>,
    document.body,
  );
}

/** Une valeur parmi quelques-unes, dans un menu : pour les choix trop longs pour des boutons collés. */
export function Selecteur<T extends string>({ valeur, options, onChange, libelle, variante }: { valeur: T; options: readonly { id: T; libelle: string }[]; onChange: (v: T) => void; libelle: string; variante?: "nu" }) {
  const [ancre, setAncre] = useState<HTMLElement | null>(null);
  const choix = options.find((o) => o.id === valeur)?.libelle ?? "";
  return (
    <>
      <Bouton variante={variante} aria-haspopup="menu" aria-label={`${libelle} : ${choix}`} onClick={(e) => setAncre(e.currentTarget)}>{choix}<Icone nom="bas" points="var(--p)" /></Bouton>
      {ancre && <Menu ancre={ancre} libelle={libelle} elements={options.map((o) => ({ id: o.id, libelle: o.libelle, icone: o.id === valeur ? "coche" as const : undefined }))} onChoisir={(id) => onChange(id as T)} onFermer={() => setAncre(null)} />}
    </>
  );
}

// ---- Dialogue --------------------------------------------------------------------------------------------------------
export function Dialogue({ titre, children, pied, onFermer, large }: { titre: string; children: ReactNode; pied?: ReactNode; onFermer: () => void; large?: boolean }) {
  const boite = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const avant = document.activeElement as HTMLElement | null;
    if (!boite.current?.contains(avant)) (boite.current?.querySelector<HTMLElement>("[data-focus]") ?? boite.current)?.focus();
    return () => avant?.focus?.();
  }, []);
  return createPortal(
    <div className="voile" onMouseDown={(e) => e.target === e.currentTarget && onFermer()}>
      <div ref={boite} className={`dialogue${large ? " dialogue--large" : ""}${pied ? " dialogue--pied" : ""}`} role="dialog" aria-modal="true" aria-label={titre} tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.stopPropagation(); onFermer(); }
          if (e.key !== "Tab") return;
          const f = [...(boite.current?.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input:not([hidden]), select, [tabindex]:not([tabindex='-1'])") ?? [])].filter((x) => x.tabIndex >= 0 && x.offsetParent);
          const i = f.indexOf(document.activeElement as HTMLElement);
          if (f.length === 0) return;
          if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1]!.focus(); }
          else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0]!.focus(); }
        }}>
        <h2 className="t2">{titre}</h2>
        {children}
        {pied && <div className="dialogue-pied">{pied}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---- Avis ------------------------------------------------------------------------------------------------------------
export interface Toast { id: number; etat: "ok" | "erreur" | "info" | "attente"; titre: string; texte?: string; action?: { libelle: string; faire: () => void }; /** Un seul avis par clé. */ cle?: string }
const Avis = createContext<(t: Omit<Toast, "id"> | { retirer: string }) => void>(() => {});
export const useToast = () => useContext(Avis);
const ICONE_AVIS: Record<Toast["etat"], NomGlyphe> = { ok: "coche", erreur: "alerte", info: "cloche", attente: "relancer" };

function Carte({ t, onFermer }: { t: Toast; onFermer: () => void }) {
  const [pause, setPause] = useState(false);
  const fermer = useRef(onFermer);
  fermer.current = onFermer;
  useEffect(() => {
    if (pause) return;
    const m = window.setTimeout(() => fermer.current(), t.etat === "erreur" ? 8000 : 5000);
    return () => window.clearTimeout(m);
  }, [pause, t.etat]);
  return (
    <div className="avis-carte" data-etat={t.etat} role={t.etat === "erreur" ? "alert" : "status"} onMouseEnter={() => setPause(true)} onMouseLeave={() => setPause(false)} onFocus={() => setPause(true)} onBlur={() => setPause(false)}>
      <Icone nom={ICONE_AVIS[t.etat]} />
      <div className="avis-corps">
        <b>{typo(t.titre)}</b>
        {t.texte && <p>{typo(t.texte)}</p>}
        {t.action && <button type="button" className="lien" onClick={() => { t.action!.faire(); onFermer(); }}>{t.action.libelle}</button>}
      </div>
      <button type="button" className="avis-fermer" aria-label="Fermer" onClick={onFermer}><Icone nom="croix" points="var(--p)" /></button>
    </div>
  );
}

export function FournisseurToasts({ children }: { children: ReactNode }) {
  const [liste, setListe] = useState<Toast[]>([]);
  const n = useRef(0);
  const ajouter = useCallback((t: Omit<Toast, "id"> | { retirer: string }) => {
    if ("retirer" in t) { setListe((l) => (l.some((x) => x.cle === t.retirer) ? l.filter((x) => x.cle !== t.retirer) : l)); return; }
    const id = ++n.current;
    // Une fin (réussite ou erreur) remplace l'avis « en attente » qu'elle conclut.
    setListe((l) => [...(t.etat === "ok" || t.etat === "erreur" ? l.filter((x) => x.etat !== "attente") : l).filter((x) => !t.cle || x.cle !== t.cle), { ...t, id }].slice(-3));
  }, []);
  return (
    <Avis.Provider value={ajouter}>
      {children}
      <div className="avis" aria-live="polite">{liste.map((t) => <Carte key={t.id} t={t} onFermer={() => setListe((l) => l.filter((x) => x.id !== t.id))} />)}</div>
    </Avis.Provider>
  );
}

// ---- Bulles d'aide ---------------------------------------------------------------------------------------------------
// Tout élément portant `data-bulle` en a une, après 400 ms ; les voisines s'ouvrent ensuite sans attendre.
interface Bulle { texte: string; touche: string | null; x: number; y: number; dessous: boolean }
export function separerTouche(libelle: string): [string, string | null] {
  const m = libelle.match(/^(.*?)\s*\(((?:Ctrl|Maj|Échap|Espace|Entrée|Alt)[^)]*|[←→])\)$/);
  return m ? [m[1]!, m[2]!] : [libelle, null];
}
export function Bulles() {
  const [b, setB] = useState<Bulle | null>(null);
  const boite = useRef<HTMLDivElement>(null);
  // Jamais hors de la fenêtre : recalée d'un nombre entier de pixels.
  useLayoutEffect(() => {
    const el = boite.current;
    if (!el || !b) return;
    const demi = el.offsetWidth / 2 + 8;
    el.style.left = `${Math.round(Math.max(demi, Math.min(b.x, window.innerWidth - demi)))}px`;
  }, [b]);
  useEffect(() => {
    let minuterie = 0, derniere = 0, ouverte = false;
    let cible: HTMLElement | null = null;
    const montrer = (el: HTMLElement) => {
      const r = el.getBoundingClientRect(), dessous = r.top < 90;
      const [texte, touche] = separerTouche(el.dataset.bulle ?? "");
      ouverte = true;
      setB({ texte, touche, x: r.left + r.width / 2, y: Math.round(dessous ? r.bottom + 10 : r.top - 10), dessous });
    };
    const cacher = () => {
      window.clearTimeout(minuterie);
      if (ouverte) derniere = performance.now();
      ouverte = false; cible = null;
      setB(null);
    };
    const viser = (el: HTMLElement | null | undefined) => {
      if (el === cible) return;
      cacher();
      if (!el) return;
      cible = el;
      minuterie = window.setTimeout(() => { if (cible === el && el.isConnected) montrer(el); }, performance.now() - derniere < 500 ? 0 : 400);
    };
    const de = (e: Event) => (e.target as HTMLElement | null)?.closest?.<HTMLElement>("[data-bulle]");
    const survol = (e: Event) => viser(de(e));
    const focus = (e: FocusEvent) => { const el = de(e); if (el?.matches(":focus-visible")) viser(el); };
    const lot: [string, (e: never) => void, boolean][] = [["pointerover", survol, false], ["focusin", focus, false], ["focusout", cacher, false], ["pointerdown", cacher, true], ["keydown", cacher, true], ["scroll", cacher, true]];
    for (const [n, f, c] of lot) document.addEventListener(n, f as EventListener, c);
    return () => { window.clearTimeout(minuterie); for (const [n, f, c] of lot) document.removeEventListener(n, f as EventListener, c); };
  }, []);
  if (!b) return null;
  return createPortal(<div ref={boite} className={`bulle${b.dessous ? " bulle--dessous" : ""}`} style={{ left: b.x, top: b.y }} role="tooltip">{b.texte}{b.touche && <span className="kbd">{b.touche}</span>}</div>, document.body);
}
export { BoutonIcone };
