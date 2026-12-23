// L'aperçu d'un média : le lecteur, son nom, et ce qu'on peut en faire. Clavier : Espace (lecture), J K L (navette), ← →
// (image par image), Ctrl I (Premiere), Ctrl Maj C (chemin), Échap (retour).
import { useCallback, useEffect, useRef, useState, type PointerEvent as PE } from "react";
import { api, messageErreur, urlFichier, urlMiniature } from "../lib/api";
import { filtrer, trier } from "../lib/bibliotheque";
import { cadence, codeTemporel, codec, definition, dossierAmical, quand, taille, typo } from "../lib/format";
import { indexApi } from "../lib/index-medias";
import { useMagasin } from "../lib/magasin";
import { registreIndex } from "../lib/sourceIndex";
import type { Media } from "../lib/types";
import { Icone } from "../pixel/Icone";
import { useToast } from "../pixel/superpositions";
import { Bouton, BoutonIcone } from "../pixel/ui";
import { ailleurs } from "./actions";

function Lecteur({ m, onde }: { m: Media; onde?: string | null }) {
  const el = useRef<HTMLMediaElement | null>(null);
  const [t, setT] = useState(0);
  const [total, setTotal] = useState(m.duree ?? 0);
  const [joue, setJoue] = useState(false);
  const [boucle, setBoucle] = useState(false);
  const [muet, setMuet] = useState(false);
  const [erreur, setErreur] = useState(false);
  const recul = useRef(0);
  const pas = 1 / (m.ips && m.ips > 0 ? m.ips : 30);

  const basculer = useCallback(() => {
    const e = el.current;
    if (!e) return;
    window.clearInterval(recul.current);
    if (e.paused) e.play().catch(() => setErreur(true)); else e.pause();
  }, []);
  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      const e = el.current;
      if (!e || ev.ctrlKey || ev.altKey || (ev.target as HTMLElement).closest("input, .menu, .voile")) return;
      const c = ev.key.toLowerCase();
      if (c === " " && (ev.target as HTMLElement).closest("button")) return;
      if (![" ", "j", "k", "l", "arrowleft", "arrowright"].includes(c)) return;
      ev.preventDefault();
      if (c === " ") { basculer(); return; }
      window.clearInterval(recul.current);
      if (c === "l") { e.playbackRate = e.paused ? 1 : Math.min(4, e.playbackRate * 2); e.play().catch(() => setErreur(true)); return; }
      e.pause();
      // Chromium ne lit pas à l'envers : on recule d'un dixième de seconde, dix fois par seconde.
      if (c === "j") recul.current = window.setInterval(() => { if (e.currentTime <= 0) window.clearInterval(recul.current); e.currentTime = Math.max(0, e.currentTime - 0.1); }, 100);
      else if (c === "arrowright") e.currentTime = Math.min(e.duration || 0, e.currentTime + pas);
      else if (c === "arrowleft") e.currentTime = Math.max(0, e.currentTime - pas);
    };
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); window.clearInterval(recul.current); };
  }, [basculer, pas]);

  const src = urlFichier(m.chemin);
  if (erreur) return <div className="lecteur-ecran lecteur-ecran--texte"><p className="c2">{typo("Ce format ne se lit pas ici. « Ouvrir » le confie à Windows.")}</p></div>;
  if (m.type === "image") return <div className="lecteur-ecran"><img src={src} alt={m.nom} onError={() => setErreur(true)} /></div>;
  const commun = {
    src, loop: boucle, muted: muet, preload: "metadata" as const,
    onTimeUpdate: (e: { currentTarget: HTMLMediaElement }) => setT(e.currentTarget.currentTime), onSeeked: (e: { currentTarget: HTMLMediaElement }) => setT(e.currentTarget.currentTime),
    onLoadedMetadata: (e: { currentTarget: HTMLMediaElement }) => { if (Number.isFinite(e.currentTarget.duration)) setTotal(e.currentTarget.duration); },
    onPlay: () => setJoue(true), onPause: () => setJoue(false), onError: () => setErreur(true),
  };
  const aller = (e: PE<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (el.current && total) el.current.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total;
  };
  return (
    <>
      <div className="lecteur-ecran" onClick={basculer}>
        {m.type === "video" ? <video ref={(x) => { el.current = x; }} playsInline {...commun} /> : <>{onde ? <img className="lecteur-onde" src={onde} alt="" /> : <Icone nom="audio" points="calc(3 * var(--u))" className="c3" />}<audio ref={(x) => { el.current = x; }} {...commun} /></>}
      </div>
      <div className="lecteur-barre">
        <BoutonIcone nom={joue ? "pause" : "lecture"} libelle={joue ? "Pause (Espace)" : "Lecture (Espace)"} onClick={basculer} />
        <div className="piste" role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(t)} aria-valuetext={codeTemporel(t, m.ips)}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); aller(e); }} onPointerMove={(e) => { if (e.buttons === 1) aller(e); }}>
          <i style={{ width: `${total ? (t / total) * 100 : 0}%` }} />
        </div>
        <span className="lecteur-temps">{codeTemporel(t, m.ips)}<span className="c3">{codeTemporel(total, m.ips)}</span></span>
        <Bouton variante="nu" aria-pressed={boucle} onClick={() => setBoucle(!boucle)}>Boucle</Bouton>
        <Bouton variante="nu" aria-pressed={muet} onClick={() => setMuet(!muet)}>Muet</Bouton>
      </div>
    </>
  );
}

/** Média trouvé sur les disques : le cœur ouvre d'abord CE fichier à l'application. */
function LecteurIndex({ m }: { m: Media }) {
  const [chemin, setChemin] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    let vivant = true;
    indexApi.apercu(m.id).then((c) => { if (vivant) setChemin(c); }).catch((e) => { if (vivant) setErreur(messageErreur(e)); });
    return () => { vivant = false; };
  }, [m.id]);
  if (erreur) return <div className="lecteur-ecran lecteur-ecran--texte"><p className="c2">{typo(erreur)}</p></div>;
  return chemin ? <Lecteur m={{ ...m, chemin }} /> : <div className="lecteur-ecran" aria-busy="true" />;
}

export function Apercu({ id }: { id: string }) {
  const { inst, ouvrirApercu, importer, copierChemins, actionMedia, rafraichir } = useMagasin();
  const toast = useToast();
  const liste = trier(filtrer(inst.index.medias, "tout", ""), "ajout");
  const i = liste.findIndex((x) => x.id === id);
  const m = liste[i] ?? registreIndex.get(id);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!m || !e.ctrlKey || (e.target as HTMLElement).closest("input, .voile, .menu")) return;
      const c = e.key.toLowerCase();
      if (c === "i" && !e.shiftKey && m.etat === "disponible" && !ailleurs(m)) { e.preventDefault(); void importer([m.id]); }
      else if (c === "c" && e.shiftKey) { e.preventDefault(); void copierChemins([m]); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [m, importer, copierChemins]);
  if (!m) return <div className="vide vide--page"><p className="c2">{typo("Ce média n'est plus là.")}</p><Bouton icone="gauche" onClick={() => ouvrirApercu(null)}>Retour</Bouton></div>;

  const dispo = m.etat === "disponible";
  const suivre = async () => {
    try { await api.dossierAjouter(m.indexe!.dossier); toast({ etat: "ok", titre: "Dossier suivi", texte: dossierAmical(m.indexe!.dossier) }); rafraichir(); }
    catch (e) { toast({ etat: "erreur", titre: "Dossier non ajouté", texte: messageErreur(e) }); }
  };
  const infos: [string, string | null][] = [
    ["Durée", m.type === "image" || m.duree == null ? null : codeTemporel(m.duree, m.ips)],
    ["Image", m.type === "audio" ? null : [definition(m.largeur, m.hauteur), codec(m.codecVideo), cadence(m.ips)].filter(Boolean).join(", ") || null],
    ["Son", codec(m.codecAudio)],
    ["Taille", taille(m.taille)],
    ["Ajouté", quand(m.ajouteLe)],
    ["Dossier", dossierAmical(m.chemin.replace(/[\\/][^\\/]*$/, ""))],
  ];
  return (
    <div className="apercu">
      <div className="apercu-tete">
        <BoutonIcone nom="gauche" libelle="Retour (Échap)" onClick={() => ouvrirApercu(null)} />
        <h1 className="t2 coupe" title={`${m.nom}.${m.ext}`}>{typo(m.nom)}</h1>
        <span className="grow" />
        <BoutonIcone nom="gauche" libelle="Précédent" variante="nu" disabled={i <= 0} onClick={() => ouvrirApercu(liste[i - 1]!.id)} />
        <BoutonIcone nom="droite" libelle="Suivant" variante="nu" disabled={i < 0 || i >= liste.length - 1} onClick={() => ouvrirApercu(liste[i + 1]!.id)} />
      </div>
      <div className="lecteur">{!dispo ? <div className="lecteur-ecran lecteur-ecran--texte"><p className="c2">{m.etat === "en-cours" ? "Le fichier arrive." : "Le fichier a été déplacé ou renommé."}</p></div> : ailleurs(m) ? <LecteurIndex key={m.id} m={m} /> : <Lecteur key={m.id} m={m} onde={m.type === "audio" ? urlMiniature(inst.racine, m) : null} />}</div>
      <div className="apercu-actions">
        {ailleurs(m) ? <Bouton variante="or" icone="plus" onClick={() => void suivre()}>Suivre ce dossier</Bouton> : <Bouton variante="or" icone="externe" disabled={!dispo} onClick={() => void importer([m.id])}>Envoyer dans Premiere Pro</Bouton>}
        <Bouton icone="lecture" disabled={!dispo} onClick={() => void actionMedia(m, "ouvrir")}>Ouvrir</Bouton>
        <BoutonIcone nom="dossier" libelle="Voir dans le dossier" disabled={m.etat === "introuvable"} onClick={() => void actionMedia(m, "explorateur")} />
        <BoutonIcone nom="lien" libelle="Copier le chemin (Ctrl Maj C)" onClick={() => void copierChemins([m])} />
      </div>
      {m.premiereCompatible === false && <p className="medias-souci"><Icone nom="alerte" className="err" /><span>{typo("Premiere Pro ne lira pas ce fichier tel quel : convertis-le en MP4 depuis son lien.")}</span></p>}
      <dl className="apercu-infos">{infos.filter((x): x is [string, string] => !!x[1]).map(([n, v]) => <div key={n}><dt className="c3">{n}</dt><dd>{typo(v)}</dd></div>)}</dl>
    </div>
  );
}
