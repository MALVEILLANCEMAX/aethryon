// La pastille du réglage « Décor de Noël » : un petit sapin en pixels, à côté des pastilles rondes des thèmes.
const SAPIN = ["...O...", "...V...", "..VVV..", "..VRV..", ".VVVVV.", ".VOVVV.", "VVVVRVV", "...B..."];
const TEINTES: Record<string, string> = { O: "#e0b765", V: "#4f9068", R: "#d2493c", B: "#8a6f4a" };

export function PastilleNoel({ taille = 16 }: { taille?: number }) {
  return (
    <span className="no-pastille" aria-hidden="true">
      <svg viewBox="0 0 7 8" width={(taille * 7) / 8} height={taille} shapeRendering="crispEdges" focusable="false">
        {SAPIN.flatMap((r, y) => [...r].map((k, x) => (k === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={TEINTES[k]} />)))}
      </svg>
    </span>
  );
}
