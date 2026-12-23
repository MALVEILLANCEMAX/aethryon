// Décor de l'espace personnel : les deux ailes de chouette de l'accueil (mêmes tracés, landing/accueil/ailes.gen.ts, en
// trame de points), en haut à droite et en bas à gauche de l'espace, coupées par les bords, peu contrastées, derrière
// le contenu (espace.css). Posées dans la coque : elles arrivent une fois en entrant dans l'espace, puis ne bougent plus,
// même quand on change de section ; en mouvement réduit, elles sont posées d'emblée. Chargé à part, après l'affichage
// (le fichier des tracés est partagé avec l'accueil : déjà en cache si l'on vient de là).
import { AILE_BAS, AILE_HAUT, type Aile } from "../../landing/accueil/ailes.gen.ts";

function Trace({ a, cls }: { a: Aile; cls: string }) {
  return (
    <svg className={`es-aile ${cls}`} viewBox={`0 0 ${a.w} ${a.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <g fill="none" strokeLinecap="round">
        <path className="ac-p3" d={a.s3} />
        <path className="ac-p2" d={a.s2} />
        <path className="ac-p1" d={a.s1} />
        <path className="ac-o2" d={a.o2} />
        <path className="ac-o1" d={a.o1} />
      </g>
    </svg>
  );
}

export default function AilesEspace() {
  return (
    <div className="es-ailes" aria-hidden="true" data-espace-ailes="">
      <Trace a={AILE_HAUT} cls="es-aile--haut" />
      <Trace a={AILE_BAS} cls="es-aile--bas" />
    </div>
  );
}
