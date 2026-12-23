// Une icône en pixels : la forme suit la couleur du texte, le détail est d'or. `points` = taille d'un point (nette).
import { memo } from "react";
import { bandes, GLYPHES, PRODUITS, type Bande, type NomGlyphe, type NomProduit } from "./grilles";

const B12 = Object.fromEntries(Object.entries(GLYPHES).map(([k, g]) => [k, bandes(g)])) as Record<NomGlyphe, Bande[]>;
const B14 = Object.fromEntries(Object.entries(PRODUITS).map(([k, g]) => [k, bandes(g)])) as Record<NomProduit, Bande[]>;

function Dessin({ b, cote, points, className = "", libelle }: { b: Bande[]; cote: number; points: string; className?: string; libelle?: string }) {
  const t = `calc(${cote} * ${points})`;
  return (
    <svg className={`px ${className}`} viewBox={`0 0 ${cote} ${cote}`} style={{ width: t, height: t }} shapeRendering="crispEdges" focusable="false"
      role={libelle ? "img" : undefined} aria-label={libelle} aria-hidden={libelle ? undefined : true}>
      {b.map((r) => <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} className={r.t === "o" ? "px-o" : r.t === "+" ? "px-d" : undefined} />)}
    </svg>
  );
}

export const Icone = memo(function Icone({ nom, points = "var(--i)", className, libelle }: { nom: NomGlyphe; points?: string; className?: string; libelle?: string }) {
  return <Dessin b={B12[nom]} cote={12} points={points} className={className} libelle={libelle} />;
});
export const IconeProduit = memo(function IconeProduit({ nom, points = "var(--u)", className }: { nom: NomProduit; points?: string; className?: string }) {
  return <Dessin b={B14[nom]} cote={14} points={points} className={className} />;
});
