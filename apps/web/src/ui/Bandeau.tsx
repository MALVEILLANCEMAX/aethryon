// Bandeau d'annonce, tout en haut du site (demande du propriétaire, 2026-11-17) ; depuis le 2026-12-23 : AETHRYON pour
// Windows (Desktop 3). Une seule annonce à la fois, nommée ANNONCE : la changer réaffiche le bandeau chez tous.
// - Pré-rendu : visible sans JavaScript ; « Fermer » le retient sur cet appareil (localStorage, en lecture protégée).
// - Dans la barre fixe (ui/Nav.tsx) : replié dès que la page défile, pour que la barre reste compacte ; la place qu'il
//   prend en haut de page est réservée par --s-bandeau (ui/bandeau.css), sans décalage du contenu.
// - « Le point décore, le pixel informe » (docs/DESIGN.md §P) : la pastille « Nouveau » en Departure Mono et l'icône pixel
//   du produit informent ; le filet de points or décore.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useT } from "../i18n/accueil.ts";
import { IconeProduit } from "./brand/IconeProduit.tsx";
import { Icone } from "./egide/Egide.tsx";

/** Identifiant de l'annonce en cours (le refermer ne vaut que pour elle). */
export const ANNONCE = "windows-3";
const CLE = "aethryon:bandeau:ferme";

function dejaFerme(): boolean {
  try { return localStorage.getItem(CLE) === ANNONCE; } catch { return false; }
}

export function Bandeau() {
  const t = useT().bandeau;
  const [ferme, setFerme] = useState(false);
  // Après l'hydratation seulement : le HTML pré-rendu montre toujours le bandeau.
  useEffect(() => { if (dejaFerme()) setFerme(true); }, []);
  if (ferme) return null;
  const fermer = () => {
    try { localStorage.setItem(CLE, ANNONCE); } catch { /* stockage indisponible : fermé pour cette page seulement */ }
    setFerme(true);
  };
  return (
    <div className="s-bandeau" role="region" aria-label={t.region} data-bandeau={ANNONCE}>
      <div className="s-bandeau-cadre">
        <p className="s-bandeau-ligne">
          {/* Décor de Noël : les deux textes sont pré-rendus, la saison choisit (noel/noel.css), sans clignotement. */}
          <span className="s-bandeau-pastille"><span className="hors-noel">{t.pastille}</span><span className="en-noel">{t.noel.pastille}</span></span>
          <IconeProduit produit="desktop" size={14} className="s-bandeau-icone" />
          <span className="s-bandeau-long"><span className="hors-noel">{t.texte}</span><span className="en-noel">{t.noel.texte}</span></span>
          <span className="s-bandeau-court"><span className="hors-noel">{t.court}</span><span className="en-noel">{t.noel.court}</span></span>
          <Link to="/#porte-desktop" className="s-bandeau-lien" data-bandeau-lien="">
            <span className="s-bandeau-lien-texte">{t.lien}</span><Icone nom="chevron" taille="s" />
          </Link>
        </p>
        <button type="button" className="s-bandeau-fermer" onClick={fermer} aria-label={t.fermer} data-bandeau-fermer="">
          <Icone nom="croix" taille="s" />
        </button>
      </div>
    </div>
  );
}
