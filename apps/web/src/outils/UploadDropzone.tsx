// Zone de dépôt des fichiers d'AETHRYON Tools (demande du propriétaire, 2026-10-29), d'après le bloc « Upload dropzone »
// de Bencho — MIT, Copyright (c) 2026 Lorenzo Cabra (bencho.dev/licence ; avis complet dans web/LICENCES-TIERS.md).
// Adaptée aux VRAIS fichiers : on glisse depuis le bureau (glisser-déposer du navigateur) ou on choisit dans le
// sélecteur ; l'envoi reste celui de Tools (startUpload, puis sendFile dans l'éditeur, progression réelle). motion
// (déjà dans le projet) au lieu de framer-motion, icônes Phosphor au lieu de lucide. Les commentaires en anglais sont
// ceux du bloc d'origine : ils disent pourquoi les nombres sont ce qu'ils sont.
//
// Différences voulues avec le bloc : pas de plateau de fichiers d'exemple (les fichiers viennent de l'appareil) ;
// lâcher un fichier n'importe où sur la page l'ouvre aussi (OutilsPage) — la boîte l'avale quand même ; la limite est
// celle du serveur ; les refus disent la vraie taille.
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { motion, useAnimationControls } from "motion/react";
import { useCalm } from "../lib/hooks.ts";
import { Icone } from "../ui/egide/Egide.tsx";
import { bytes } from "./format.ts";

/* ══ Upload dropzone ══════════════════════════════════════
   ── THE BOX INHALES, AND SWALLOWS ───────────────────────
   A plain filled box, no edge. A file carried over it is
   answered before it is let go: the box grows with a small
   bounce and the arrow lifts toward the hand. Let go and the
   box gives a little gulp before the upload appears in it. */

/** Ce que dit la boîte quand elle refuse un fichier trop lourd, la deuxième fois et après (la dernière se répète). */
const ENCORE = (taille: string) => [
  `Toujours ${taille}. Il n'a pas maigri.`,
  "Pousser plus fort n'y changera rien",
  "Un fichier plus léger passera",
  "Non.",
];

const VIDEO = new Set(["MP4", "MOV", "M4V", "WEBM", "MKV"]);
const SON = new Set(["MP3", "M4A", "AAC", "WAV", "OGG", "OGA", "OPUS", "FLAC"]);
/** Extension en capitales (quatre lettres au plus, celles qui tiennent sur l'étiquette). */
export const extension = (nom: string) => {
  const e = nom.includes(".") ? nom.split(".").pop()!.toUpperCase() : "";
  return /^[A-Z0-9]{1,4}$/.test(e) ? e : "FICH";
};
/* the colour carries the kind before the word is read : vidéo en bleu, son en vert, le reste en or */
const teinte = (ext: string) => (VIDEO.has(ext) ? "#155EEF" : SON.has(ext) ? "#079455" : "#a8813f");

/* ── the file icon ─────────────────────────────────────────
   After Untitled UI's: a rounded page on a 40 grid with a thin
   grey outline and a folded corner, and the extension on a
   coloured label that sticks out past the page's left edge —
   the colour carries the kind before the word is read. */
export function PageFichier({ ext, size = 40 }: { ext: string; size?: number }) {
  return (
    <svg className="upl-page" width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path
        className="upl-page-line"
        d="M7.75 4A3.25 3.25 0 0 1 11 .75h16c.121 0 .238.048.323.134l10.793 10.793a.46.46 0 0 1 .134.323v24A3.25 3.25 0 0 1 35 39.25H11A3.25 3.25 0 0 1 7.75 36z"
      />
      <path className="upl-page-line" d="M27 .5V8a4 4 0 0 0 4 4h7.5" />
      <rect width="29" height="16" x="1" y="18" rx="8" fill={teinte(ext)} />
      {/* 9 units on the 40 grid: the mark is part of the drawing and
          scales with it, so its size lives here, not in the stylesheet */}
      <text x="15.5" y="29.1" textAnchor="middle" fontSize={ext.length > 3 ? 7.5 : 9} className="upl-page-ext">{ext}</text>
    </svg>
  );
}

/** Pourcentage aux chiffres qui roulent (décoratif : le texte d'état dit la même chose aux lecteurs d'écran). */
function Roll({ value }: { value: number }) {
  const s = String(Math.round(value));
  return (
    <span className="upl-roll" aria-hidden="true">
      {s.split("").map((d, i) => (
        <span key={s.length - i} className="upl-roll-col">
          <span className="upl-roll-strip" style={{ transform: `translateY(${-Number(d)}em)` }}>
            {"0123456789".split("").map((n) => <span key={n}>{n}</span>)}
          </span>
        </span>
      ))}
      {" "}%
    </span>
  );
}

/** La ligne d'un envoi : la page, le nom, « taille · pourcentage », la barre, la coche à la fin. */
export function LigneEnvoi({ nom, taille, part, fini = false, note, envoye }: {
  nom: string; taille: number;
  /** Octets déjà partis (éditeur) : « 12 Mo / 30 Mo ». */
  envoye?: number;
  /** 0 à 1 ; null : rien d'envoyé encore (préparation). */
  part: number | null;
  fini?: boolean;
  /** Remplace le pourcentage (« Préparation… », « Envoyé »). */
  note?: string;
}) {
  return (
    <span className="upl-now" data-upl-ligne="">
      <PageFichier ext={extension(nom)} size={36} />
      <span className="upl-text">
        <span className="upl-name">{nom}</span>
        <span className="upl-meta">{envoye && !fini ? `${bytes(envoye)} / ` : ""}{bytes(taille)} · {note ?? <Roll value={(part ?? 0) * 100} />}</span>
        <span className="upl-track"><span className="upl-bar" style={{ transform: `scaleX(${fini ? 1 : part ?? 0})` }} /></span>
      </span>
      {/* the tick's room is kept from the start, so the box
          is its final size before the tick arrives */}
      <span className="upl-end">{fini && <span className="upl-tick"><Icone nom="ok" taille="s" /></span>}</span>
    </span>
  );
}

export interface UploadDropzoneHandle {
  /** Refus : trop lourd (taille réelle) ou vide ; la boîte tremble et le dit en rouge. */
  refuse(r: { kind: "lourd"; size: number } | { kind: "vide" }): void;
  element(): HTMLButtonElement | null;
}

export const UploadDropzone = forwardRef<UploadDropzoneHandle, {
  limite: string;
  accept: string;
  /** Un fichier est porté au-dessus de la page (OutilsPage) : la boîte se tient prête. */
  near: boolean;
  /** Fichier en cours de préparation (création de l'envoi) : la boîte l'a avalé, elle se resserre autour. */
  pending: { name: string; size: number } | null;
  disabled?: boolean;
  onFile: (f: File) => void;
}>(function UploadDropzone({ limite, accept, near, pending, disabled = false, onFile }, ref) {
  const calm = useCalm();
  const [over, setOver] = useState(false);
  /* what the box says when it refuses — null while it is not */
  const [refus, setRefus] = useState<string | null>(null);
  const [gulp, setGulp] = useState(false);
  // Écran tactile : on ne glisse pas de fichier, on le choisit (lu après le rendu : la page pré-rendue dit « Glisse »).
  const [tactile, setTactile] = useState(false);
  useEffect(() => { setTactile(!!window.matchMedia?.("(hover: none) and (pointer: coarse)").matches); }, []);
  const tries = useRef(0);
  const cool = useRef(0);
  const depth = useRef(0);
  const zone = useRef<HTMLButtonElement>(null);
  const now = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const shake = useAnimationControls();
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => { timers.current.forEach(clearTimeout); clearTimeout(cool.current); }, []);

  /* ── trying again ─────────────────────────────────────────
     The first refusal is plain. Try the same file again and the
     box starts to answer back, a new line each time, the last one
     repeating — until a file that fits goes through, which puts it
     back to being polite. */
  useImperativeHandle(ref, () => ({
    refuse(r) {
      const n = tries.current++;
      const encore = r.kind === "lourd" ? ENCORE(bytes(r.size)) : [];
      setRefus(r.kind === "vide" ? "Ce fichier est vide" : n === 0 || !encore.length ? `Trop lourd : ${limite} au plus` : encore[Math.min(n - 1, encore.length - 1)]!);
      if (!calm) void shake.start({ x: [0, -7, 6, -4, 2, 0], transition: { duration: 0.42 } });
      later(() => setRefus(null), 2400);
      /* "in a row" means close together: leave it alone a while and
         the next refusal is the polite one again */
      clearTimeout(cool.current);
      cool.current = window.setTimeout(() => { tries.current = 0; }, 8000);
    },
    element: () => zone.current,
  }));

  // La boîte avale : un petit hoquet quand le fichier arrive (choisi ou lâché n'importe où).
  useEffect(() => {
    if (!pending) return;
    tries.current = 0;
    if (calm) return;
    setGulp(true);
    later(() => setGulp(false), 460);
  }, [pending, calm]); // eslint-disable-line react-hooks/exhaustive-deps

  // Plus rien n'est porté au-dessus de la page : la boîte se relâche.
  useEffect(() => { if (!near) { depth.current = 0; setOver(false); } }, [near]);

  /* ── the box hugs the upload ─────────────────────────────
     While a file is in it the box closes in round the upload row
     — measured, because the row is as wide as its name — and
     back to idle it opens out to the full drop box again. Width
     and height, never a scale, so its corner stays the corner. It
     shrinks inside a slot of fixed size, so nothing below it moves. */
  useLayoutEffect(() => {
    const z = zone.current;
    const n = now.current;
    if (!z) return;
    if (!pending || !n) { z.style.width = ""; z.style.height = ""; return; }
    z.style.width = `${n.offsetWidth + 32}px`;
    z.style.height = `${n.offsetHeight + 28}px`;
  }, [pending]);

  const fichiers = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  const dit = refus ?? (over ? "Lâche pour l'envoyer" : near ? "Lâche ton fichier" : tactile ? "Choisis un fichier" : "Glisse un fichier ici");

  return (
    <div className="upl" data-near={near || undefined}>
      <motion.div animate={shake} className="upl-zone-wrap">
        <button
          ref={zone}
          type="button"
          className="upl-zone"
          disabled={disabled}
          data-over={over || undefined}
          data-refuse={refus ? true : undefined}
          data-busy={pending ? true : undefined}
          data-gulp={gulp || undefined}
          data-upl-zone=""
          data-intake-file=""
          onClick={() => input.current?.click()}
          onDragEnter={(e) => { if (!fichiers(e)) return; depth.current += 1; setOver(true); }}
          onDragLeave={(e) => { if (!fichiers(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
          onDragOver={(e) => { if (fichiers(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
          // Le dépôt lui-même est reçu par la page (OutilsPage), où qu'on lâche : ici, seulement l'état de la boîte.
          onDrop={() => { depth.current = 0; setOver(false); }}
        >
          {!pending ? (
            <>
              <span className="upl-icon"><Icone nom="exporter" /></span>
              <span className="upl-say">
                <b>{dit}</b>
                <span>{over || near || tactile ? "" : "ou clique pour choisir · "}vidéo ou son, {limite} au plus</span>
              </span>
            </>
          ) : (
            <span ref={now} key={pending.name}>
              <LigneEnvoi nom={pending.name} taille={pending.size} part={null} note="Préparation…" />
            </span>
          )}
        </button>
      </motion.div>
      <input ref={input} type="file" accept={accept} className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
      <span className="sr-only" aria-live="polite">{refus ?? (pending ? `Préparation de l'envoi de ${pending.name}` : "")}</span>
    </div>
  );
});
