// Médias : tout ce qui est dans tes dossiers, à part de l'accueil. Grille virtuelle : seules les cartes visibles existent.
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { analyser } from "../analyse/Analyseur";
import { api, messageErreur } from "../lib/api";
import { progressionMedia, selectionner, TRIS, type Filtre, type Tri } from "../lib/bibliotheque";
import { flux, socleDisponible, useFluxChoix } from "../lib/fluxVue";
import { dossierAmical, pluriel, typo } from "../lib/format";
import { defilementPour, disposer, hauteurTotale, plage, position } from "../lib/grilleVirtuelle";
import { analyserVisibles } from "../lib/index-medias";
import { useMagasin } from "../lib/magasin";
import { registreIndex, useScannes, useSourceIndex, type Origine } from "../lib/sourceIndex";
import { empreinteMedias, vueInstantane } from "../lib/sourceMedias";
import type { Media } from "../lib/types";
import { Icone } from "../pixel/Icone";
import { Menu, Selecteur, useToast } from "../pixel/superpositions";
import { Bouton, BoutonIcone, Choix } from "../pixel/ui";
import { ailleurs, elementsMenu } from "./actions";
import { Carte } from "./Carte";
import { ChercherDisques } from "./ChercherDisques";

const REGLES = { min: 204, ecartX: 20, ecartY: 18, ratio: 0.5625, texte: 36, minCol: 2, maxCol: 10 };
const FILTRES: { id: Filtre; libelle: string }[] = [
  { id: "tout", libelle: "Tout" }, { id: "video", libelle: "Vidéos" }, { id: "audio", libelle: "Sons" }, { id: "image", libelle: "Images" },
];
// Gardés d'une visite à l'autre (retour d'un aperçu).
const garde = { recherche: "", filtre: "tout" as Filtre, tri: "ajout" as Tri, origine: "dossiers" as Origine, haut: 0 };

export function Medias() {
  const { inst, ouvrirApercu, importer, copierChemins, actionMedia, rafraichir } = useMagasin();
  const toast = useToast();
  const [recherche, setRecherche] = useState(garde.recherche);
  const [filtre, setFiltre] = useState(garde.filtre);
  const [tri, setTri] = useState(garde.tri);
  const [origine, setOrigine] = useState(garde.origine);
  const [selection, setSelection] = useState<string[]>([]);
  const [ancre, setAncre] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; m: Media; point: { x: number; y: number } } | null>(null);
  const [menuAjout, setMenuAjout] = useState<HTMLElement | null>(null);
  const [chercher, setChercher] = useState(false);
  const [largeur, setLargeur] = useState(0);
  const [fenetre, setFenetre] = useState({ debut: 0, fin: 0 });
  const grille = useRef<HTMLDivElement>(null);
  const outils = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const aFocaliser = useRef<string | null>(null);
  const requete = useDeferredValue(recherche);
  const glisser = useFluxChoix((e) => e.glisser);
  Object.assign(garde, { recherche, filtre, tri, origine });

  // Même contenu qu'à la lecture précédente : même liste, aucun nouveau tri.
  const brut = inst.index.medias;
  const empreinte = useMemo(() => empreinteMedias(brut), [brut]);
  const stable = useRef({ e: empreinte, l: brut });
  if (stable.current.e !== empreinte) stable.current = { e: empreinte, l: brut };
  const medias = stable.current.l;
  const instantane = useMemo(() => vueInstantane(medias, { filtre, recherche: requete, tri }), [medias, filtre, requete, tri]);
  const scannes = useScannes(true);
  const unifiee = scannes > 0 && origine !== "dossiers";
  const parId = useMemo(() => new Map(medias.map((m) => [m.id, m])), [medias]);
  const index = useSourceIndex(unifiee, { filtre, recherche: requete, tri, origine }, parId);
  const source = unifiee && index ? index : instantane;
  const choisis = useMemo(() => new Set(selection), [selection]);
  const lus = useMemo(() => selection.map((id) => source.media(id)).filter((m): m is Media => !!m), [selection, source]);
  useEffect(() => {
    const ids = new Set(medias.map((m) => m.id));
    const connu = (id: string) => ids.has(id) || registreIndex.has(id);
    setSelection((s) => (s.every(connu) ? s : s.filter(connu)));
  }, [medias]);

  // ---- Grille virtuelle ----------------------------------------------------------------------------------------------
  const disp = disposer(largeur, REGLES);
  const total = source.total;
  const courant = useRef({ disp, total });
  courant.current = { disp, total };
  useLayoutEffect(() => {
    const el = grille.current;
    if (!el) return;
    setLargeur(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setLargeur(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const mesurer = useCallback(() => {
    const g = grille.current, page = g?.closest<HTMLElement>(".page");
    if (!g || !page) return;
    const rp = page.getBoundingClientRect(), rg = g.getBoundingClientRect();
    const p = plage(courant.current.disp, courant.current.total, Math.max(0, rp.top - rg.top), Math.max(0, rp.bottom - Math.max(rg.top, rp.top)), 2);
    setFenetre((f) => (f.debut === p.debut && f.fin === p.fin ? f : p));
  }, []);
  useLayoutEffect(() => {
    const page = grille.current?.closest<HTMLElement>(".page");
    if (!page) return;
    let image = 0;
    const planifier = () => { if (!image) image = requestAnimationFrame(() => { image = 0; garde.haut = page.scrollTop; mesurer(); }); };
    page.addEventListener("scroll", planifier, { passive: true });
    window.addEventListener("resize", planifier);
    return () => { page.removeEventListener("scroll", planifier); window.removeEventListener("resize", planifier); cancelAnimationFrame(image); };
  }, [mesurer]);
  useLayoutEffect(mesurer, [mesurer, total, disp.colonnes, disp.pas, requete, filtre]);
  // Retour d'un aperçu : la page reprend où elle était, une fois la grille haute.
  const repris = useRef(false);
  useEffect(() => {
    if (repris.current || !largeur || !total) return;
    repris.current = true;
    const page = grille.current?.closest<HTMLElement>(".page");
    if (page && garde.haut) requestAnimationFrame(() => { page.scrollTop = garde.haut; });
  }, [largeur, total]);

  const debut = Math.min(fenetre.debut, total), fin = Math.min(fenetre.fin, total);
  useEffect(() => { source.charger(debut, fin); }, [source, debut, fin]);
  const visibles = source.lire(debut, fin);
  const rangFocus = focus ? source.rang(focus) : -1;
  const rendus = visibles.map((m, k) => ({ i: debut + k, m: m as Media | undefined }));
  if (rangFocus >= 0 && (rangFocus < debut || rangFocus >= fin)) { const m = source.media(focus!); if (m) rendus.push({ i: rangFocus, m }); }
  const focusId = focus && rangFocus >= 0 ? focus : source.lire(0, 1)[0]?.id ?? null;

  // Miniatures des médias trouvés sur les disques : demandées une seule fois, pour les cartes visibles.
  const demandees = useRef(new Set<string>());
  const sansImage = visibles.filter((m): m is Media => !!m && ailleurs(m) && !m.indexe!.miniatureUrl && m.indexe!.etatFichier === "present" && !demandees.current.has(m.id)).map((m) => m.id);
  const cle = sansImage.join("|");
  useEffect(() => {
    if (!cle) return;
    const ids = cle.split("|").slice(0, 200);
    const t = window.setTimeout(() => { for (const id of ids) demandees.current.add(id); void analyserVisibles(ids, analyser).catch(() => {}); }, 250);
    return () => window.clearTimeout(t);
  }, [cle]);

  useLayoutEffect(() => {
    const id = aFocaliser.current, el = id && grille.current?.querySelector<HTMLElement>(`[data-media="${CSS.escape(id)}"]`);
    if (el) { el.focus({ preventScroll: true }); aFocaliser.current = null; }
  });
  useEffect(() => {
    const k = (e: globalThis.KeyboardEvent) => {
      if (!e.ctrlKey || e.shiftKey || !/^[fk]$/i.test(e.key)) return;
      e.preventDefault();
      champ.current?.focus();
      champ.current?.select();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // ---- Actions -------------------------------------------------------------------------------------------------------
  const cibles = (m: Media) => (choisis.has(m.id) && lus.length > 1 ? lus : [m]);
  const importerDans = async (l: Media[]) => {
    const ok = l.filter((x) => x.etat === "disponible" && !ailleurs(x));
    if (ok.length) await importer(ok.map((x) => x.id));
    else if (l.some(ailleurs)) toast({ etat: "info", titre: "Dossier non suivi", texte: "Premiere importe les médias de tes dossiers : choisis d'abord « Suivre ce dossier »." });
  };
  const suivre = async (chemin: string) => {
    try {
      await api.dossierAjouter(chemin);
      toast({ etat: "ok", titre: "Dossier suivi", texte: dossierAmical(chemin) });
      rafraichir();
    } catch (e) { toast({ etat: "erreur", titre: "Dossier non ajouté", texte: messageErreur(e) }); }
  };
  const faire = (id: string, m: Media) => {
    if (id === "apercu") ouvrirApercu(m.id);
    else if (id === "ouvrir" || id === "explorateur") void actionMedia(m, id);
    else if (id === "importer") void importerDans(cibles(m));
    else if (id === "suivre") void suivre(m.indexe!.dossier);
    else if (id === "copier") void copierChemins(cibles(m));
    else if (id === "rien") setSelection([]);
  };
  const ajouter = async (quoi: string) => {
    try {
      if (quoi === "disques") setChercher(true);
      else if (quoi === "dossier") { const d = await api.choisirDossier("Choisis un dossier de médias"); if (d) await suivre(d); }
      else {
        const f = await api.choisirFichiers();
        if (!f.length) return;
        const c = await api.ajouterFichiers(f);
        toast({ etat: "ok", titre: pluriel(c.length, "fichier copié", "fichiers copiés"), texte: `Dans ${dossierAmical(inst.config.dossierMedias)}.` });
        rafraichir();
      }
    } catch (e) { toast({ etat: "erreur", titre: "Ajout impossible", texte: messageErreur(e) }); }
  };

  const ordre = source.ordre ?? [];
  const cliquer = (e: MouseEvent, m: Media) => {
    const mode = e.shiftKey ? "plage" : e.ctrlKey || e.metaKey ? "bascule" : "simple";
    setSelection(selectionner(selection, ordre, m.id, mode, ancre));
    if (mode !== "plage") setAncre(m.id);
    setFocus(m.id);
  };
  const allerA = (j: number, etendre: string | null) => {
    if (!total) return;
    const k = Math.max(0, Math.min(total - 1, j)), cible = source.lire(k, k + 1)[0];
    const page = grille.current?.closest<HTMLElement>(".page");
    if (!cible || !page || !grille.current) return;
    const G = grille.current.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop;
    const t = defilementPour(disp, k, page.scrollTop - G, page.clientHeight, (outils.current?.offsetHeight ?? 0) + 8);
    if (t != null) page.scrollTop = t + G;
    setFocus(cible.id);
    aFocaliser.current = cible.id;
    if (etendre) setSelection(selectionner(selection, ordre, cible.id, "plage", ancre ?? etendre));
  };
  const clavier = (e: KeyboardEvent, m: Media) => {
    const page = grille.current?.closest<HTMLElement>(".page");
    const i = source.rang(m.id), c = disp.colonnes, ecran = Math.max(1, Math.floor((page?.clientHeight ?? 600) / disp.pas)) * c;
    const sauts: Record<string, number> = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + c, ArrowUp: i - c, PageDown: i + ecran, PageUp: i - ecran, Home: 0, End: total - 1 };
    const k = e.key.toLowerCase();
    let pris = true;
    if (e.key in sauts) allerA(sauts[e.key]!, e.shiftKey ? m.id : null);
    else if (e.key === " " && e.ctrlKey) setSelection(selectionner(selection, ordre, m.id, "bascule", ancre));
    else if (e.key === "Enter" || e.key === " ") { if (m.etat === "disponible") ouvrirApercu(m.id); }
    else if (e.ctrlKey && k === "i") faire("importer", m);
    else if (e.ctrlKey && e.shiftKey && k === "c") faire("copier", m);
    else if (e.ctrlKey && k === "a") setSelection(ordre);
    else if (e.key === "Escape" && selection.length) { e.stopPropagation(); setSelection([]); }
    else if ((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") { const r = e.currentTarget.getBoundingClientRect(); setMenu({ el: e.currentTarget as HTMLElement, m, point: { x: r.left + 12, y: r.top + 12 } }); }
    else pris = false;
    if (pris) e.preventDefault();
  };
  const glisserDepuis = (m: Media) => {
    const ids = cibles(m).filter((x) => x.etat === "disponible").map((x) => x.id);
    flux.glisserMedias(ids).catch((e) => toast({ etat: "erreur", titre: "Glisser impossible", texte: messageErreur(e) }));
  };

  const partis = new Set(glisser?.ids ?? []);
  const vide = total === 0;
  const aucun = medias.length === 0 && !unifiee;
  return (
    <div className="medias">
      <div className="medias-outils" ref={outils}>
        <h1 className="cache">Médias</h1>
        <label className="champ medias-recherche"><Icone nom="recherche" />
          <input ref={champ} type="search" value={recherche} placeholder="Chercher" aria-label="Chercher un média" onChange={(e) => setRecherche(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); if (recherche) setRecherche(""); else e.currentTarget.blur(); } else if (e.key === "ArrowDown") { e.preventDefault(); allerA(0, null); } }} />
        </label>
        <Choix valeur={filtre} options={FILTRES} onChange={setFiltre} libelle="Type" />
        <span className="grow" />
        {scannes > 0 && <Choix valeur={origine === "dossiers" ? "dossiers" : "tout"} onChange={(o) => setOrigine(o as Origine)} libelle="Où chercher" options={[{ id: "dossiers", libelle: "Mes dossiers" }, { id: "tout", libelle: "Tous mes disques" }]} />}
        <Selecteur variante="nu" libelle="Trier par" valeur={tri} options={TRIS} onChange={setTri} />
        <Bouton icone="plus" aria-haspopup="menu" onClick={(e) => setMenuAjout(e.currentTarget)}>Ajouter</Bouton>
      </div>
      {inst.erreursDossiers.map(([d, r]) => <p key={d} className="medias-souci" role="alert"><Icone nom="alerte" className="err" /><span>{typo(`${dossierAmical(d)} : ${r}`)}</span></p>)}
      <div className="medias-grille" ref={grille} role="listbox" aria-label="Médias" aria-multiselectable="true" data-choix={selection.length ? "" : undefined} style={{ height: hauteurTotale(disp, total) || undefined }}>
        {largeur > 0 && rendus.map(({ i, m }) => {
          const p = position(disp, i);
          const style = { transform: `translate(${p.x}px, ${p.y}px)`, width: disp.largeurCarte, height: disp.hauteurCarte };
          return (
            <div key={m?.id ?? `v${i}`} className="medias-place" style={style}>
              {m ? <Carte m={m} racine={inst.racine} choisi={choisis.has(m.id)} focusable={m.id === focusId} avance={progressionMedia(m, inst.transferts)} glissable={socleDisponible() && m.etat === "disponible"} source={partis.has(m.id)} rang={i} total={total}
                onClic={(e) => cliquer(e, m)} onOuvrir={() => ouvrirApercu(m.id)} onClavier={(e) => clavier(e, m)} onFocus={() => setFocus(m.id)}
                onBascule={() => { setSelection(selectionner(selection, ordre, m.id, "bascule", ancre)); setAncre(m.id); }} onGlisser={() => glisserDepuis(m)}
                onMenu={(e) => { e.preventDefault(); if (!choisis.has(m.id)) setSelection([m.id]); setMenu({ el: e.currentTarget as HTMLElement, m, point: { x: e.clientX, y: e.clientY } }); }} /> : <span className="carte carte--vide"><span className="carte-image" /></span>}
            </div>
          );
        })}
      </div>
      {vide && (
        <div className="vide vide--page">
          <p className="c2">{typo(aucun ? "Tes vidéos et tes sons convertis arrivent ici." : requete ? `Rien pour « ${requete} ».` : "Rien de ce type ici.")}</p>
          {aucun ? <Bouton icone="plus" onClick={() => void ajouter("dossier")}>Ajouter un dossier</Bouton> : <Bouton onClick={() => { setRecherche(""); setFiltre("tout"); }}>Tout montrer</Bouton>}
        </div>
      )}
      {selection.length > 1 && (
        <div className="medias-lot" role="toolbar" aria-label="Sélection">
          <b>{pluriel(selection.length, "média", "médias")}</b>
          <Bouton icone="externe" onClick={() => void importerDans(lus)}>Vers Premiere Pro</Bouton>
          <Bouton icone="lien" onClick={() => void copierChemins(lus)}>Copier les chemins</Bouton>
          <BoutonIcone nom="croix" libelle="Ne rien sélectionner (Échap)" variante="nu" onClick={() => setSelection([])} />
        </div>
      )}
      {menu && <Menu ancre={menu.el} point={menu.point} libelle={menu.m.nom} elements={elementsMenu(menu.m, cibles(menu.m).length)} onChoisir={(id) => faire(id, menu.m)} onFermer={() => setMenu(null)} />}
      {menuAjout && (
        <Menu ancre={menuAjout} libelle="Ajouter" onFermer={() => setMenuAjout(null)} onChoisir={(id) => void ajouter(id)} elements={[
          { id: "dossier", libelle: "Un dossier", icone: "dossier" }, { id: "fichiers", libelle: "Des fichiers", icone: "plus" }, { id: "disques", libelle: "Chercher sur mes disques", icone: "recherche", separateurAvant: true },
        ]} />
      )}
      {chercher && <ChercherDisques onFermer={() => setChercher(false)} onVoir={() => { setChercher(false); setOrigine("tout"); }} />}
    </div>
  );
}
