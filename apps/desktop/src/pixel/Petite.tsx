// La petite fenêtre à la chouette (360 × 440), partagée par la mise à jour du logiciel (maj.html) et par AETHRYON Setup : même
// décor, mêmes places. Quand la fenêtre du setup recouvre celle du logiciel, rien ne saute.
import type { ReactNode } from "react";
import { typo } from "../lib/format";
import { Chouette, type Humeur } from "./Chouette";
import { Icone } from "./Icone";
import { Neige } from "./Neige";
import { useNoel } from "./noel";
import { Scene } from "./Scene";
import { Jauge } from "./ui";
import "./petite.css";

const LUNE = { x: 0.5, y: 0.47, r: 31 };
/** Hauteur de la branche, en points depuis le bas du décor (petite.css : --branche). */
const BRANCHE = 27;

export function Petite({ humeur = "neutre", vole = false, porte = false, onReduire, onFermer, children }: {
  humeur?: Humeur;
  /** Elle quitte sa branche et bat des ailes : un téléchargement, une installation. */
  vole?: boolean;
  porte?: boolean;
  onReduire?: () => void;
  onFermer?: () => void;
  children: ReactNode;
}) {
  const noel = useNoel();
  return (
    <div className="petite" data-tauri-drag-region="deep">
      <div className="petite-ciel" data-noel={noel ? "" : undefined}>
        <Scene lune={LUNE} clairiere={210} branche={BRANCHE} />
        <span className="petite-perchoir" data-vole={vole ? "" : undefined}><Chouette humeur={humeur} vole={vole} porte={porte} points="calc(2 * var(--i))" /></span>
        {noel && <Neige />}
      </div>
      <header className="petite-barre">
        <span className="t2">AETHRYON</span>
        <span className="fen">
          {onReduire && <button type="button" aria-label="Réduire" onClick={onReduire}><Icone nom="reduire" points="var(--p)" /></button>}
          {onFermer && <button type="button" className="fen-fermer" aria-label="Fermer" onClick={onFermer}><Icone nom="croix" points="var(--p)" /></button>}
        </span>
      </header>
      <main className="petite-corps">{children}</main>
    </div>
  );
}

/** Un mot en pixels, la jauge, une ligne : toujours aux mêmes places. */
export function Avancee({ titre, p, detail }: { titre: string; p: number | null; detail?: string | null }) {
  return (
    <>
      <h1 className="t2">{typo(titre)}</h1>
      <Jauge p={p} n={20} libelle={titre} />
      <p className="petite-detail c2" aria-live="polite">{typo(detail ?? "")}</p>
    </>
  );
}
