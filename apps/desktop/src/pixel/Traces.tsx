// Des empreintes de chouette qui traversent une page vide : trois doigts devant, un derrière, un pas à gauche, un pas à droite.
import { bandes } from "./grilles";

const PAS = 13, ECART = 7, N = 9;
const EMPREINTE = [[3, 0], [2, 1], [0, 2], [1, 2], [2, 2], [3, 2], [2, 3], [3, 4]] as const;
/** Le chemin monte puis redescend d'un point ou deux : personne ne marche tout droit. */
const DETOUR = [0, 0, -1, -2, -2, -1, 0, 1, 1];

const GRILLE = (() => {
  const l = N * PAS, h = ECART + 5 + 3;
  const g = Array.from({ length: h }, () => Array<string>(l).fill("."));
  for (let k = 0; k < N; k++) for (const [x, y] of EMPREINTE) g[y + 2 + DETOUR[k]! + (k % 2) * ECART]![x + k * PAS] = "#";
  return g.map((r) => r.join(""));
})();

export function Traces() {
  const l = GRILLE[0]!.length, h = GRILLE.length;
  return (
    <svg className="traces" aria-hidden="true" viewBox={`0 0 ${l} ${h}`} shapeRendering="crispEdges" style={{ width: `calc(${l} * var(--u))`, height: `calc(${h} * var(--u))` }}>
      {bandes(GRILLE).map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.w} height={1} fill="currentColor" opacity={Math.min(1, 0.35 + (b.x / l) * 0.8)} />)}
    </svg>
  );
}
