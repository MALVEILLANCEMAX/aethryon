// La vidéo des nouveautés de décembre 2026 (29 s, sans parole). Servie par le site,
// lue par plages ; rien n'est téléchargé avant le clic. Avant la lecture : l'affiche et un bouton (les commandes du
// navigateur y poseraient un rond de chargement) ; le bouton est un lien vers le fichier, donc utilisable sans JavaScript.
import { useRef, useState } from "react";
import { cn } from "../lib/cn.ts";

const DOSSIER = "/media/film/aethryon-smartcut-05";
export const VIDEO_NOUVEAUTES = `${DOSSIER}-1080.mp4`;

export function VideoNouveautes({ className }: { className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [lancee, setLancee] = useState(false);
  const lire = () => {
    const v = video.current;
    if (!v) return;
    setLancee(true);
    v.focus({ preventScroll: true });
    void v.play().catch(() => undefined); // refusée par le navigateur : les commandes sont là
  };
  return (
    <figure className={cn("vn", className)} data-video-nouveautes="" data-lancee={lancee ? "" : undefined}>
      <video ref={video} controls={lancee} playsInline preload="none" width={1920} height={1080} poster={`${DOSSIER}-affiche.webp`} tabIndex={lancee ? 0 : -1}
        aria-label="Les nouveautés de SmartCut et du site, 29 secondes, sans parole">
        <source src={`${DOSSIER}-720.mp4`} type="video/mp4" media="(max-width: 700px)" />
        <source src={VIDEO_NOUVEAUTES} type="video/mp4" />
      </video>
      {!lancee && (
        <a href={VIDEO_NOUVEAUTES} className="vn-lire" aria-label="Lire la vidéo des nouveautés, 29 secondes, sans parole" onClick={(e) => { e.preventDefault(); lire(); }}>
          <span><svg viewBox="0 0 24 24" width={34} height={34} aria-hidden="true" focusable="false"><path d="M8 5.2v13.6L19 12z" fill="currentColor" /></svg></span>
        </a>
      )}
    </figure>
  );
}
