// La neige posée sur le champ de l'accueil : trois petits tas en pixels de 3 px. Ils grossissent en trois crans pendant que
// la neige tombe (d'abord le sommet, puis les bords), puis plus rien ne bouge.
const TAS: { cls: string; h: readonly number[] }[] = [
  { cls: "no-tas--g", h: [1, 1, 2, 2, 3, 3, 4, 4, 3, 4, 3, 3, 2, 2, 3, 3, 2, 2, 1, 1, 1] },
  { cls: "no-tas--m", h: [1, 1, 2, 2, 3, 3, 2, 3, 2, 2, 1, 1] },
  { cls: "no-tas--d", h: [1, 1, 1, 2, 2, 3, 3, 4, 3, 3, 4, 3, 2, 2, 1, 1] },
];
const CRANS = [2, 1, 0] as const; // ce qu'il manque à chaque cran

export function NeigePosee() {
  return (
    <span className="no-posee" aria-hidden="true" data-noel-posee="">
      {TAS.map(({ cls, h }) => (
        <svg key={cls} className={`no-tas ${cls}`} viewBox={`0 0 ${h.length} 4`} width={h.length * 3} height={12} shapeRendering="crispEdges" focusable="false">
          {CRANS.map((manque, c) => (
            <g key={manque} className={`no-cran no-cran--${c + 1}`}>
              {h.map((fin, x) => {
                const n = fin - manque;
                return n > 0 ? <rect key={x} x={x} y={4 - n} width={1} height={n} /> : null;
              })}
            </g>
          ))}
        </svg>
      ))}
    </span>
  );
}
