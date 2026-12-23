// Une carte de la grille : l'image domine, le nom dessous. Survol à la souris (450 ms) : la vidéo joue sans le son. Au-delà
// de 6 px bouton tenu, la carte (ou la sélection) part en glisser natif vers Premiere Pro ou un dossier.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { urlFichier, urlMiniature } from "../lib/api";
import { duree, typo } from "../lib/format";
import type { Media } from "../lib/types";
import { Icone } from "../pixel/Icone";
import { calme } from "../pixel/theme";
import { Jauge } from "../pixel/ui";
import { ailleurs, PAS_PRET } from "./actions";

const SEUIL_GLISSER = 6, INTENTION = 450;
const LISIBLES = /^(mp4|m4v|mov|webm)$/i;
/** Une seule vidéo d'aperçu à la fois dans toute la fenêtre. */
let arreter: (() => void) | null = null;

function etat(m: Media): string | null {
  if (m.etat === "introuvable") return "Introuvable";
  if (m.etat === "erreur") return "Illisible";
  if (ailleurs(m) && m.indexe!.etatFichier === "indisponible") return "Disque débranché";
  return null;
}

export function Carte({ m, racine, choisi, focusable, avance, glissable, source, rang, total, onClic, onOuvrir, onClavier, onMenu, onFocus, onBascule, onGlisser }: {
  m: Media; racine: string; choisi: boolean; focusable: boolean; avance: number | null; glissable: boolean; source: boolean; rang: number; total: number;
  onClic: (e: MouseEvent) => void; onOuvrir: () => void; onClavier: (e: KeyboardEvent) => void; onMenu: (e: MouseEvent) => void; onFocus: () => void; onBascule: () => void; onGlisser: () => void;
}) {
  const [rate, setRate] = useState(false);
  const [joue, setJoue] = useState(false);
  const [illisible, setIllisible] = useState(false);
  const depart = useRef<{ x: number; y: number } | null>(null);
  const aGlisse = useRef(false);
  const intention = useRef(0);
  const dispo = m.etat === "disponible";
  const url = rate ? null : urlMiniature(racine, m);
  const souci = etat(m);

  useEffect(() => () => window.clearTimeout(intention.current), []);
  useEffect(() => {
    if (!joue) return;
    const fin = () => setJoue(false);
    arreter?.();
    arreter = fin;
    return () => { if (arreter === fin) arreter = null; };
  }, [joue]);
  const finir = () => { window.clearTimeout(intention.current); setJoue(false); };

  return (
    <div className="carte" role="option" aria-selected={choisi} aria-setsize={total} aria-posinset={rang + 1} tabIndex={focusable ? 0 : -1}
      data-media={m.id} data-source={source ? "" : undefined} title={dispo ? undefined : souci ?? PAS_PRET} draggable={false}
      onClickCapture={(e) => { if (aGlisse.current) { aGlisse.current = false; e.stopPropagation(); e.preventDefault(); } }}
      onClick={onClic} onDoubleClick={() => dispo && onOuvrir()} onKeyDown={onClavier} onContextMenu={onMenu} onFocus={onFocus}
      onPointerEnter={(e: PointerEvent) => {
        if (e.pointerType !== "mouse" || calme() || m.type !== "video" || !dispo || illisible || !LISIBLES.test(m.ext)) return;
        window.clearTimeout(intention.current);
        intention.current = window.setTimeout(() => setJoue(true), INTENTION);
      }}
      onPointerDown={(e) => {
        aGlisse.current = false;
        finir();
        if (e.button === 0 && e.pointerType !== "touch" && glissable && !(e.target as Element).closest(".carte-case")) depart.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        const d = depart.current;
        if (!d || !(e.buttons & 1) || Math.hypot(e.clientX - d.x, e.clientY - d.y) < SEUIL_GLISSER) return;
        depart.current = null;
        aGlisse.current = true;
        onGlisser();
      }}
      onPointerUp={() => { depart.current = null; }} onPointerCancel={() => { depart.current = null; }}
      onPointerLeave={(e) => { finir(); if (!(e.buttons & 1)) depart.current = null; }}>
      <span className="carte-image" data-souci={souci ? "" : undefined}>
        {url ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setRate(true)} />
          : <Icone nom={m.type === "audio" ? "audio" : m.type === "image" ? "image" : "video"} points="calc(2 * var(--i))" />}
        {joue && (
          <video src={urlFichier(m.chemin)} muted playsInline autoPlay loop preload="auto" aria-hidden="true" tabIndex={-1}
            onLoadedMetadata={(e) => { const v = e.currentTarget; if (Number.isFinite(v.duration) && v.duration > 6) v.currentTime = Math.min(5, v.duration * 0.1); }}
            onPlaying={(e) => { e.currentTarget.dataset.lecture = ""; }} onError={() => { setIllisible(true); setJoue(false); }} />
        )}
        {souci ? <span className="carte-marque t1 carte-souci">{souci}</span> : m.duree != null && m.type !== "image" && <span className="carte-marque t1">{duree(m.duree)}</span>}
        {m.etat === "en-cours" && <span className="carte-avance"><Jauge p={avance} n={12} libelle={m.nom} /></span>}
        {dispo && <span className="carte-case" aria-hidden="true" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onBascule(); }}>{choisi && <Icone nom="coche" points="var(--p)" />}</span>}
      </span>
      <span className="carte-nom"><b className="coupe" title={m.nom}>{typo(m.nom)}</b><span className="t1 c3">{m.ext.toUpperCase()}</span></span>
    </div>
  );
}
