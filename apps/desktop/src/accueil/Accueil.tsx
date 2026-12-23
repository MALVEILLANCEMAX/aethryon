// L'accueil : coller un lien, convertir, retrouver ses conversions. Rien d'autre. La chouette montre où on en est.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api, messageErreur } from "../lib/api";
import { enCours, garderFormat, lignes, lireFormat, type Format } from "../lib/conversions";
import { dossierCourt, typo } from "../lib/format";
import { liensDe, nomDuSite } from "../lib/liens";
import { useMoteur } from "../lib/local";
import { useMagasin } from "../lib/magasin";
import { DialogueDossier } from "../coque/Dossier";
import { Chouette, type Humeur } from "../pixel/Chouette";
import { Icone } from "../pixel/Icone";
import { Neige, NeigePosee, rafale } from "../pixel/Neige";
import { useNoel } from "../pixel/noel";
import { Scene } from "../pixel/Scene";
import { useToast } from "../pixel/superpositions";
import { Bouton, Choix, Jauge } from "../pixel/ui";
import { Historique } from "./Historique";

const FETE_MS = 4000, PEINE_MS = 6000;
const LUNE = { x: 0.5, y: 0.5, r: 36 };

/** Préparation du moteur : la toute première fois seulement. Ensuite, il se tient à jour sans rien dire. */
function Preparation() {
  const m = useMoteur();
  if (!m || m.etat === "pret" || (m.etat === "installation" && m.versions)) return null;
  if (m.etat === "erreur") {
    return (
      <div className="prepa" role="alert">
        <Icone nom="alerte" className="err" />
        <span className="grow">{typo(m.message ?? "Ton PC n'a pas pu se préparer.")}</span>
        <Bouton icone="relancer" onClick={() => void api.moteurInstaller()}>Réessayer</Bouton>
      </div>
    );
  }
  if (m.etat !== "installation") return null;
  return (
    <div className="prepa" role="status">
      <Icone nom="pc" />
      <span className="grow">{typo("Ton PC se prépare, une seule fois.")}</span>
      <Jauge p={m.etape === "telechargement" && m.total ? m.fait / m.total : null} n={18} libelle="Préparation" />
    </div>
  );
}

/** Humeur passagère de la chouette quand une conversion se termine pendant que la page est ouverte. */
function useFin(transferts: ReturnType<typeof useMagasin>["inst"]["transferts"]): "joie" | "triste" | null {
  const [fin, setFin] = useState<"joie" | "triste" | null>(null);
  const avant = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    const vus = avant.current;
    avant.current = new Map(transferts.map((t) => [t.id, t.etat]));
    if (!vus) return;
    for (const t of transferts) {
      const e = vus.get(t.id);
      if (e === t.etat || e === "pret" || e === "erreur" || (e === undefined && enCours(t))) continue;
      if (t.etat === "pret") { setFin("joie"); rafale(); }
      else if (t.etat === "erreur" && t.code !== "annule") setFin("triste");
    }
  }, [transferts]);
  useEffect(() => {
    if (!fin) return;
    const t = window.setTimeout(() => setFin(null), fin === "joie" ? FETE_MS : PEINE_MS);
    return () => window.clearTimeout(t);
  }, [fin]);
  return fin;
}

export function Accueil() {
  const { inst, rafraichir } = useMagasin();
  const moteur = useMoteur();
  const noel = useNoel();
  const toast = useToast();
  const [texte, setTexte] = useState("");
  const [format, setFormat] = useState<Format>(lireFormat);
  const [focus, setFocus] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [dossier, setDossier] = useState(false);
  const [saut, setSaut] = useState(0);
  const champ = useRef<HTMLInputElement>(null);
  const liens = useMemo(() => liensDe(texte), [texte]);
  const site = liens.length === 1 ? nomDuSite(liens[0]!) : null;
  const liste = useMemo(() => lignes(inst.transferts, moteur), [inst.transferts, moteur]);
  const fin = useFin(inst.transferts);
  const actives = inst.transferts.filter(enCours);

  // Premier affichage de la V3 : le moteur s'installe tout de suite, pour que la première conversion n'attende pas.
  useEffect(() => { if (moteur?.etat === "absent") void api.moteurInstaller().catch(() => {}); }, [moteur?.etat]);

  const poser = useCallback((t: string) => {
    const l = liensDe(t);
    setTexte(l.length ? l.join(" ") : t.trim().slice(0, 2000));
    if (l.length) setSaut((n) => n + 1);
    champ.current?.focus();
  }, []);
  // Ctrl V n'importe où sur la page remplit le champ.
  useEffect(() => {
    const coller = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, .dialogue") && e.target !== champ.current) return;
      const t = e.clipboardData?.getData("text/plain");
      if (!t?.trim()) return;
      e.preventDefault();
      poser(t);
    };
    window.addEventListener("paste", coller);
    return () => window.removeEventListener("paste", coller);
  }, [poser]);

  const convertir = async (e?: FormEvent) => {
    e?.preventDefault();
    if (envoi) return;
    if (!texte.trim()) {
      try {
        const t = await api.pressePapiers();
        if (liensDe(t).length) poser(t);
        else { champ.current?.focus(); toast({ etat: "info", titre: "Aucun lien copié", texte: "Copie d'abord l'adresse d'une vidéo, puis reviens ici." }); }
      } catch { champ.current?.focus(); }
      return;
    }
    if (!liens.length) { toast({ etat: "erreur", titre: "Ce n'est pas un lien", texte: "Colle l'adresse d'une vidéo, elle commence par https://." }); return; }
    setEnvoi(true);
    const rates: string[] = [];
    for (const l of liens) {
      try { await api.convertirLien(l, format); }
      catch (x) { rates.push(l); toast({ etat: "erreur", titre: "Conversion impossible", texte: messageErreur(x) }); }
    }
    setTexte(rates.join(" "));
    setEnvoi(false);
    rafraichir();
  };

  const humeur: Humeur = fin ?? (actives.length ? "concentree" : texte.trim() ? (liens.length ? "contente" : "perplexe") : focus ? "curieuse" : "neutre");
  const vole = !fin && actives.some((t) => t.etat === "telechargement" && !t.pause);

  return (
    <>
      <section className="scene" aria-label="Convertir un lien">
        <Scene lune={LUNE} clairiere={700} />
        {noel && <Neige />}
        <div className="perchoir">
          <Chouette humeur={humeur} saut={saut} vole={vole} porte={fin === "joie"} points="calc(2 * var(--i))" />
          <form className="saisie" data-lien={site ? "" : undefined} onSubmit={(e) => void convertir(e)}>
            {noel && <NeigePosee />}
            <Icone nom="lien" />
            <input ref={champ} type="text" value={texte} placeholder="Colle un lien" aria-label="Lien de la vidéo" spellCheck={false} autoComplete="off" autoFocus
              onChange={(e) => setTexte(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
              onKeyDown={(e) => { if (e.key === "Escape" && texte) { e.stopPropagation(); setTexte(""); } }} />
            {site && <span className="or saisie-site">{site}</span>}
            <Bouton type="submit" variante="or" grand disabled={envoi}>{!texte.trim() ? "Coller" : liens.length > 1 ? `Convertir ${liens.length} liens` : "Convertir"}</Bouton>
          </form>
        </div>
      </section>
      <div className="reglettes">
        <Choix valeur={format} libelle="Format" onChange={(f) => { setFormat(f); garderFormat(f); }} options={[{ id: "mp4", libelle: "Vidéo", icone: "video" }, { id: "mp3", libelle: "Son", icone: "audio" }]} />
        <Bouton variante="nu" icone="dossier" className="reglettes-dossier" data-bulle="Changer de dossier" onClick={() => setDossier(true)}><span className="coupe">{typo(dossierCourt(inst.config.dossierMedias))}</span><Icone nom="crayon" /></Bouton>
      </div>
      <div className="colonne">
        <Preparation />
        <Historique liste={liste} />
      </div>
      {dossier && <DialogueDossier onFermer={() => setDossier(false)} />}
    </>
  );
}
