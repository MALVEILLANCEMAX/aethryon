// La fenêtre du cadeau de Noël (demande du propriétaire, 2026-12-23) : un paquet en pixels à ouvrir. Le cadeau est déjà
// donné par le serveur à tous les comptes (account, CADEAU_JOURS) : l'ouvrir ou non n'y change rien.
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useT } from "../i18n/accueil.ts";
import { useMe } from "../lib/hooks.ts";
import { bourrasque } from "../lib/noel.ts";
import { ChouettePixel } from "../landing/accueil/ChouettePixel.tsx";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import "./cadeau.css";

const TEINTES: Record<string, string> = { O: "#e0b765", o: "#b98a4a", R: "#c83d30", r: "#9c2a20", n: "#6f1c15" };
const COUVERCLE = [
  "....OOOO.....OOOO....",
  "...OO..oO...Oo..OO...",
  "...OO...oO.Oo...OO...",
  "....OOOOOoOoOOOOO....",
  "........OOOOO........",
  ".RRRRRRRROOORRRRRRRr.",
  ".RRRRRRRROOORRRRRRRr.",
  ".rrrrrrrrooorrrrrrrr.",
];
const BOITE = [
  "..nnnnnnnnnnnnnnnnn..",
  ...Array.from({ length: 7 }, () => "..RRRRRRROOORRRRRRr.."),
  "..rrrrrrrooorrrrrrr..",
];
/** Les pixels qui jaillissent : où ils finissent (en pixels du dessin), leur teinte. */
const ECLATS: [number, number, string][] = [
  [-12, -7, "O"], [-9, -12, "R"], [-5, -9, "V"], [-3, -14, "O"], [3, -13, "R"], [5, -9, "O"], [9, -12, "V"], [12, -7, "O"], [-14, -1, "R"], [14, -2, "R"], [-7, -4, "O"], [7, -5, "V"],
];

function Pixels({ rangs, y0 }: { rangs: string[]; y0: number }) {
  return (
    <>
      {rangs.flatMap((rang, y) => [...rang.matchAll(/([A-Za-z])\1*/g)].map((m) => (
        <rect key={`${m.index}-${y}`} x={m.index} y={y0 + y} width={m[0].length} height={1} fill={TEINTES[m[1]!]} />
      )))}
    </>
  );
}

export default function Cadeau({ conversions, onVu }: { conversions: number; onVu(): void }) {
  const t = useT().cadeau;
  const connecte = !!useMe().data;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [montre, setMontre] = useState(true);
  const [ouvert, setOuvert] = useState(false);

  // La fenêtre native donne le focus à la croix : on le passe à « Ouvrir ».
  useEffect(() => { document.querySelector<HTMLElement>("[data-cadeau]")?.focus(); }, []);

  const fermer = () => { onVu(); setMontre(false); };
  const ouvrir = () => { onVu(); setOuvert(true); bourrasque(); };
  const profiter = () => {
    fermer();
    if (!connecte) navigate("/connexion?suite=%2F");
    else if (pathname !== "/") navigate("/");
  };

  return (
    <Dialog open={montre} onClose={fermer} centered className="cadeau"
      title={ouvert ? t.ouvert(conversions) : t.titre}
      description={<p role="status" className="cadeau-texte">{ouvert ? t.texte : t.mot}</p>}
      hero={(
        <div className="cadeau-scene" data-ouvert={ouvert ? "" : undefined} onClick={ouvert ? undefined : ouvrir}>
          <ChouettePixel taille={80} humeur={ouvert ? "joie" : "curieuse"} saut={ouvert ? 1 : 0} />
          <span className="cadeau-paquet" aria-hidden="true">
            <svg viewBox="0 0 21 17" width={147} height={119} shapeRendering="crispEdges" overflow="visible" focusable="false">
              {ouvert && ECLATS.map(([x, y, c]) => (
                <rect key={`${x}${y}`} className={`cadeau-eclat cadeau-eclat--${c}`} x={10} y={8} width={1} height={1} style={{ "--x": `${x}px`, "--y": `${y}px` } as React.CSSProperties} />
              ))}
              <Pixels rangs={BOITE} y0={8} />
              <g className="cadeau-couvercle"><Pixels rangs={COUVERCLE} y0={0} /></g>
            </svg>
            {ouvert && <b className="cadeau-nombre">+{conversions}</b>}
          </span>
        </div>
      )}
      // Le même bouton du début à la fin : il garde le focus quand le paquet s'ouvre.
      footer={<Button variant="light" onClick={ouvert ? profiter : ouvrir} data-cadeau={ouvert ? "profiter" : "ouvrir"}>{!ouvert ? t.ouvrir : connecte ? t.profiter : t.connexion}</Button>}
    />
  );
}
