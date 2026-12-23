// La famille des tuiles d'AETHRYON (refaite le 2026-10-29 : brief « Harmonisation des icônes » du propriétaire). Une
// même grammaire pour toutes, puis six symboles :
//   - la tuile : carré aux coins doux (r 15 sur 64), obsidienne chaude (anthracite en haut, obsidienne en bas), biseau
//     éclairé d'en haut à gauche (arête claire en haut, sombre en bas), liseré champagne, ombre discrète (CSS) ;
//   - le pictogramme : ORIGINAL, en ivoire et or désaturé, GRAVÉ — trois passes du même dessin : son ombre portée
//     (décalée en bas à droite), un rehaut (décalé en haut à gauche), puis la matière (dégradé ivoire → or). La lumière
//     vient du même endroit sur les cinq ; même épaisseur visuelle (traits d'environ 3,5 unités sur 64) ;
//   - trois pixels lumineux en haut à droite, cousins de ceux de la capsule de conversion : éteints au repos, allumés au
//     survol (en cascade), allumés aussi quand la tuile est active (porte ouverte, page courante) — accueil.css/tuiles.css.
// Premiere Pro garde la tête maître EXACTE (HEAD, générée depuis brand/master) au-dessus d'une piste de montage.
// Aucune marque tierce (docs/MARQUES.md) : ni logo de navigateur, ni pomme, ni silhouette d'iPhone (pas d'encoche), ni
// manette ou tête ronde pour Discord (une bulle, avec deux yeux en amande de chouette) ; le nom reste écrit à côté.
// Couleurs fixes : un objet précieux, comme une icône d'application, lisible de 26 à 72 px.
import { useId, type ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { PH_PLEIN, type NomPlein } from "../ph/ph.ts";
import { HEAD } from "./head.ts";

export type Produit = "extension" | "premiere" | "smartcut" | "iphone" | "discord" | "tools" | "web" | "desktop";

/** Les symboles dessinés pour AETHRYON sur la grille de 64 (zone utile ≈ 16 à 48). */
const SYMBOLE = {
  // une pièce de puzzle : corps carré aux coins doux, tenons en haut et à droite (arcs de 4,6 sur une corde de 6,8)
  extension: ["M21 26.5H25.1A4.6 4.6 0 1 1 31.9 26.5H36A3.5 3.5 0 0 1 39.5 30V34.1A4.6 4.6 0 1 1 39.5 40.9V45A3.5 3.5 0 0 1 36 48.5H21A3.5 3.5 0 0 1 17.5 45V30A3.5 3.5 0 0 1 21 26.5Z"],
  // un téléphone générique aux bords doux (le cadre ; l'écran sombre et son reflet sont posés par-dessus)
  iphone: ["M26.5 12H37.5A6.5 6.5 0 0 1 44 18.5V45.5A6.5 6.5 0 0 1 37.5 52H26.5A6.5 6.5 0 0 1 20 45.5V18.5A6.5 6.5 0 0 1 26.5 12Z"],
  // une bulle de conversation, large et basse, avec sa queue en bas à gauche (les yeux sont posés par-dessus)
  discord: ["M23 16.5H41A9 9 0 0 1 50 25.5V33A9 9 0 0 1 41 42H28.6L20.4 48.6A1 1 0 0 1 18.8 47.8L19.9 41.5A9 9 0 0 1 14 33V25.5A9 9 0 0 1 23 16.5Z"],
  // deux outils croisés de l'atelier antique : un ciseau (lame biseautée, virole, manche) et un marteau d'Héphaïstos
  tools: [
    "M29.8 33.4V18L32 13.6L34.2 18V33.4ZM28.4 33.4H35.6V36.4H28.4ZM29.1 36.4H34.9A0.7 0.7 0 0 1 35.6 37.1V48.6A2.6 2.6 0 0 1 33 51.2H31A2.6 2.6 0 0 1 28.4 48.6V37.1A0.7 0.7 0 0 1 29.1 36.4Z",
    "M29.9 22.4H34.1V49A2.1 2.1 0 0 1 32 51.1A2.1 2.1 0 0 1 29.9 49ZM25 13.6H39A2.2 2.2 0 0 1 41.2 15.8V20.6A2.2 2.2 0 0 1 39 22.8H25A2.2 2.2 0 0 1 22.8 20.6V15.8A2.2 2.2 0 0 1 25 13.6Z",
  ],
  // SmartCut : deux plans gardés sur la piste, la coupe entre eux (le silence retiré), et un losange au-dessus (le repère
  // d'un passage gardé)
  smartcut: [
    "M13 35.5A2.5 2.5 0 0 1 15.5 33H26.5A2.5 2.5 0 0 1 29 35.5V43.5A2.5 2.5 0 0 1 26.5 46H15.5A2.5 2.5 0 0 1 13 43.5Z",
    "M35 35.5A2.5 2.5 0 0 1 37.5 33H48.5A2.5 2.5 0 0 1 51 35.5V43.5A2.5 2.5 0 0 1 48.5 46H37.5A2.5 2.5 0 0 1 35 43.5Z",
    "M32 14.6L38.6 21.8L32 29L25.4 21.8Z",
  ],
} as const;
/** Le ciseau penche à gauche, le marteau à droite : l'un sous l'autre, ils se croisent au centre. */
const OUTILS_T = ["rotate(-42 32 32.5)", "rotate(42 32 32.5)"];

/** Glyphes Phosphor (pleins, MIT, ui/ph/ph.ts) des autres façons d'utiliser AETHRYON, dans la même matière. */
const GLYPHE: Partial<Record<Produit, NomPlein>> = { web: "profil", desktop: "navigateur" };
/** Glyphe de 34 unités centré dans la tuile de 64 (grille Phosphor de 256). */
const GLYPHE_T = "translate(15 15) scale(0.1328125)";

/** Un dessin GRAVÉ : son ombre portée, son rehaut, puis sa matière d'ivoire et d'or. */
function Grave({ d, fill, transform }: { d: readonly string[] | string; fill: string; transform?: string }) {
  const chemins = typeof d === "string" ? [d] : d;
  return (
    <g transform={transform}>
      {chemins.map((p, i) => (
        <g key={i}>
          <path d={p} transform="translate(0.9 1.1)" fill="#000" fillOpacity="0.55" />
          <path d={p} transform="translate(-0.45 -0.55)" fill="#FFF6E4" fillOpacity="0.26" />
          <path d={p} fill={fill} />
        </g>
      ))}
    </g>
  );
}

/** La tuile (fond, biseau, liseré), son contenu, et ses trois pixels. `label` la nomme ; sinon elle est décorative. */
function Tuile({ size, label, className, produit, children }: { size: number; label?: string; className?: string; produit?: string; children: (ids: { or: string }) => ReactNode }) {
  const id = useId().replace(/[^\w-]/g, "");
  const ids = { fond: `tp-fond-${id}`, lumiere: `tp-lumiere-${id}`, biseau: `tp-biseau-${id}`, or: `tp-or-${id}`, halo: `tp-halo-${id}` };
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} fill="none" className={cn("tuile-produit shrink-0", className)} data-produit={produit}
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false" overflow="visible">
      <defs>
        <linearGradient id={ids.fond} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#201E1A" />
          <stop offset="1" stopColor="#111010" />
        </linearGradient>
        <radialGradient id={ids.lumiere} cx="28%" cy="16%" r="72%">
          <stop offset="0" stopColor="#F4E4C1" stopOpacity="0.16" />
          <stop offset="0.6" stopColor="#F4E4C1" stopOpacity="0.03" />
          <stop offset="1" stopColor="#F4E4C1" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={ids.biseau} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF4DE" stopOpacity="0.2" />
          <stop offset="0.42" stopColor="#FFF4DE" stopOpacity="0" />
          <stop offset="0.75" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={ids.or} x1="0.15" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#F6EAD2" />
          <stop offset="0.5" stopColor="#D8BB86" />
          <stop offset="1" stopColor="#A2804E" />
        </linearGradient>
        <filter id={ids.halo} x="-200%" y="-200%" width="500%" height="500%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${ids.fond})`} />
      <rect className="tp-lumiere" width="64" height="64" rx="15" fill={`url(#${ids.lumiere})`} />
      <rect x="1.25" y="1.25" width="61.5" height="61.5" rx="13.75" stroke={`url(#${ids.biseau})`} strokeWidth="1.5" />
      <rect className="tp-lisere" x="0.5" y="0.5" width="63" height="63" rx="14.5" stroke="#D4AF7C" strokeOpacity="0.26" />
      {children({ or: `url(#${ids.or})` })}
      {/* Trois pixels lumineux (survol, état actif) : un halo flou derrière, des carrés nets devant. */}
      <g className="tp-pixels" aria-hidden="true">
        <g filter={`url(#${ids.halo})`}>
          <rect className="tp-pixel tp-p1" x="47" y="8.5" width="3" height="3" fill="#F3DC9C" />
          <rect className="tp-pixel tp-p2" x="51" y="8.5" width="3" height="3" fill="#F3DC9C" />
          <rect className="tp-pixel tp-p3" x="51" y="12.5" width="3" height="3" fill="#F3DC9C" />
        </g>
        <rect className="tp-pixel tp-p1" x="47" y="8.5" width="3" height="3" rx="0.4" fill="#FFF4DC" />
        <rect className="tp-pixel tp-p2" x="51" y="8.5" width="3" height="3" rx="0.4" fill="#FFF4DC" />
        <rect className="tp-pixel tp-p3" x="51" y="12.5" width="3" height="3" rx="0.4" fill="#FFF4DC" />
      </g>
    </svg>
  );
}

/** Une tuile de la famille avec un glyphe Phosphor (pages intérieures : aide, pages légales…). */
export function TuileGlyphe({ glyphe, size = 40, label, className, produit }: { glyphe: NomPlein; size?: number; label?: string; className?: string; produit?: string }) {
  return (
    <Tuile size={size} label={label} className={className} produit={produit}>
      {({ or }) => <Grave d={PH_PLEIN[glyphe]} fill={or} transform={GLYPHE_T} />}
    </Tuile>
  );
}

/** Œil en amande, comme ceux de la chouette maître (pointe intérieure plus basse), avec son reflet. */
const oeil = (cx: number, cy: number, miroir: boolean) => {
  const s = miroir ? -1 : 1;
  return `M${cx - 3.4 * s} ${cy - 0.6}C${cx - 1.6 * s} ${cy - 3.2} ${cx + 2.2 * s} ${cy - 2.6} ${cx + 3.4 * s} ${cy + 0.8}C${cx + 1.4 * s} ${cy + 2.9} ${cx - 2.2 * s} ${cy + 2.6} ${cx - 3.4 * s} ${cy - 0.6}Z`;
};

export function TuileProduit({ produit, size = 40, label, className }: { produit: Produit; size?: number; label?: string; className?: string }) {
  const g = GLYPHE[produit];
  if (g) return <TuileGlyphe glyphe={g} size={size} label={label} className={className} produit={produit} />;
  return (
    <Tuile size={size} label={label} className={className} produit={produit}>
      {({ or }) => {
        switch (produit) {
          case "extension":
            return <Grave d={SYMBOLE.extension} fill={or} transform="translate(2.5 -0.5)" />;
          case "iphone":
            return (
              <>
                <Grave d={SYMBOLE.iphone} fill={or} />
                {/* l'écran sombre, serti dans le cadre, et un reflet d'or en biais */}
                <rect x="24.4" y="16.4" width="15.2" height="31.2" rx="3.2" fill="#0E0D0C" />
                <path d="M24.4 26.8L33.9 16.4H38.4L24.4 32Z" fill="#D4AF7C" fillOpacity="0.32" />
                <path d="M29.6 44.6h4.8" stroke="#D4AF7C" strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round" />
              </>
            );
          case "discord":
            return (
              <>
                <Grave d={SYMBOLE.discord} fill={or} />
                {/* deux yeux en amande de chouette, sertis dans la bulle, chacun avec son reflet */}
                <path d={oeil(25.6, 29.4, false)} fill="#14120F" />
                <path d={oeil(38.4, 29.4, true)} fill="#14120F" />
                <circle cx="24.8" cy="28.6" r="0.9" fill="#FFF6E4" />
                <circle cx="37.6" cy="28.6" r="0.9" fill="#FFF6E4" />
              </>
            );
          case "smartcut":
            return (
              <>
                <Grave d={SYMBOLE.smartcut} fill={or} />
                {/* la coupe : un trait pointillé dans l'écart entre les deux plans */}
                <path d="M32 34.6v9.8" stroke="#D4AF7C" strokeOpacity="0.5" strokeWidth="1.4" strokeDasharray="2 2.2" strokeLinecap="round" />
              </>
            );
          case "tools":
            return (
              <>
                <Grave d={[SYMBOLE.tools[0]]} fill={or} transform={OUTILS_T[0]} />
                <Grave d={[SYMBOLE.tools[1]]} fill={or} transform={OUTILS_T[1]} />
              </>
            );
          case "premiere":
            return (
              <>
                {/* la tête maître EXACTE, réduite, avec l'ombre portée de sa coque comme les autres symboles */}
                <g transform="translate(13.6 5.4) scale(0.575)">
                  <path d={HEAD.shell.d} transform="translate(1.6 1.9)" fill="#000" fillOpacity="0.5" />
                  <path d={HEAD.shell.d} fill={HEAD.shell.fill} />
                  <path d={HEAD.faceLeft.d} fill={HEAD.faceLeft.fill} />
                  <path d={HEAD.faceRight.d} fill={HEAD.faceRight.fill} />
                  <path d={HEAD.eyeLeft.d} fill={HEAD.eyeLeft.fill} />
                  <path d={HEAD.eyeRight.d} fill={HEAD.eyeRight.fill} />
                  <circle cx={HEAD.glintLeft.cx} cy={HEAD.glintLeft.cy} r={HEAD.glintLeft.r} fill={HEAD.glintLeft.fill} />
                  <circle cx={HEAD.glintRight.cx} cy={HEAD.glintRight.cy} r={HEAD.glintRight.r} fill={HEAD.glintRight.fill} />
                  <path d={HEAD.browLeft.d} fill={HEAD.browLeft.fill} />
                  <path d={HEAD.browRight.d} fill={HEAD.browRight.fill} />
                  <path d={HEAD.browLine.d} stroke={HEAD.browLine.stroke} strokeWidth={HEAD.browLine.strokeWidth} />
                  <path d={HEAD.beakLeft.d} fill={HEAD.beakLeft.fill} />
                  <path d={HEAD.beakRight.d} fill={HEAD.beakRight.fill} />
                </g>
                {/* la piste de montage, dans la même matière gravée : trois plans et la tête de lecture */}
                <Grave d={["M11 48.6A1.6 1.6 0 0 1 12.6 47H23.4A1.6 1.6 0 0 1 25 48.6V52.4A1.6 1.6 0 0 1 23.4 54H12.6A1.6 1.6 0 0 1 11 52.4Z",
                  "M27 48.6A1.6 1.6 0 0 1 28.6 47H34.4A1.6 1.6 0 0 1 36 48.6V52.4A1.6 1.6 0 0 1 34.4 54H28.6A1.6 1.6 0 0 1 27 52.4Z",
                  "M38 48.6A1.6 1.6 0 0 1 39.6 47H51.4A1.6 1.6 0 0 1 53 48.6V52.4A1.6 1.6 0 0 1 51.4 54H39.6A1.6 1.6 0 0 1 38 52.4Z"]} fill={or} />
                <path d="M36.9 44.6v12" stroke="#F3DC9C" strokeWidth="1.4" strokeLinecap="round" />
                <path d="M34.6 43h4.6l-2.3 2.6Z" fill="#F3DC9C" />
              </>
            );
          default:
            return null;
        }
      }}
    </Tuile>
  );
}
