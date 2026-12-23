// « Avant, après » : SmartCut essayé à la main sur l'accueil. Le curseur coupe les silences un par un, de gauche à
// droite : l'image et le son se referment ensemble, la durée baisse. Mêmes données que la démonstration de la grille
// (demo-smartcut.gen.ts) : 40 s d'un vrai enregistrement, 15 coupes décidées par le moteur. Rien n'est inventé.
// Un seul SVG, dessiné par attributs (CSP : aucun style en ligne) ; un vrai <input type="range"> : clavier et tactile.
// Sans JavaScript : la séquence d'origine, ses silences hachurés, et les deux durées en texte.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useCalm } from "../../lib/hooks.ts";
import { Icone } from "../../ui/egide/Egide.tsx";
import { useT } from "../../i18n/accueil.ts";
import { SC, SC_SEGMENTS } from "./demo-smartcut.gen.ts";

const BARRES_S = 4; // une barre = 0,25 s
const TOTAL = SC_SEGMENTS.reduce((s, x) => s + x.largeur, 0);
const HAUT_V = 9, ECART = 3, HAUT_A = SC.hauteur, HAUTEUR = HAUT_V + ECART + HAUT_A;
const DUREE_MS = 2600;

export const horloge = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

/** Montage à un point du curseur (0 à 1) : chaque coupe se referme à son tour. Rend la place de chaque morceau. */
export function monter(p: number) {
  let x = 0, k = 0, retire = 0, faites = 0;
  const morceaux = SC_SEGMENTS.map((s) => {
    const part = s.type === "g" ? 0 : Math.max(0, Math.min(1, p * SC.coupes - k++));
    if (part >= 1) faites++;
    retire += s.largeur * part;
    const m = { ...s, x, echelle: 1 - part };
    x += s.largeur * (1 - part);
    return m;
  });
  return { morceaux, fin: x, faites, duree: (TOTAL - retire) / BARRES_S };
}

export function AvantApres() {
  const t = useT().avantApres;
  const calm = useCalm();
  const [p, setP] = useState(0);
  const image = useRef(0);
  const arreter = () => cancelAnimationFrame(image.current);
  useEffect(() => arreter, []);
  const { morceaux, fin, faites, duree } = monter(p);
  const fini = p >= 1;

  const jouer = () => {
    arreter();
    const de = fini ? 1 : p, vers = fini ? 0 : 1;
    if (calm) { setP(vers); return; }
    const debut = performance.now(), ms = DUREE_MS * Math.abs(vers - de) * (fini ? 0.4 : 1);
    const pas = (maintenant: number) => {
      const f = Math.min(1, (maintenant - debut) / ms);
      setP(de + (vers - de) * f);
      if (f < 1) image.current = requestAnimationFrame(pas);
    };
    image.current = requestAnimationFrame(pas);
  };

  return (
    <section id="avant-apres" aria-labelledby="t-aa" className="at-section aa" data-avant-apres="">
      <div className="aa-tete">
        <h2 id="t-aa" className="at-h2">{t.titre}</h2>
        <p className="aa-phrase">{t.phrase}</p>
      </div>
      <div className="aa-cadre" data-ui="">
        <div className="aa-chiffres">
          <p className="aa-duree"><span className="eg-vh">{t.duree} </span><b>{horloge(duree)}</b>{p > 0 && <s>{SC.avant}</s>}</p>
          <p className="aa-compte pix" data-coupes={faites}>{t.compte(faites, SC.coupes)}</p>
        </div>
        <svg className="aa-piste" viewBox={`0 0 ${TOTAL} ${HAUTEUR}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <rect className="aa-fond" width={TOTAL} height={HAUT_V} /><rect className="aa-fond" y={HAUT_V + ECART} width={TOTAL} height={HAUT_A} />
          {morceaux.map((m, i) => m.echelle > 0.001 && (
            <g key={i} data-t={m.type === "g" ? "g" : "s"} transform={`translate(${m.x.toFixed(3)} 0) scale(${m.echelle.toFixed(4)} 1)`}>
              <rect className="aa-image" width={m.largeur} height={HAUT_V} />
              <rect className="aa-silence" y={HAUT_V + ECART} width={m.largeur} height={HAUT_A} />
              {/* Rognée à son morceau : une barre à cheval sur une coupe ne déborde pas sur la voisine. */}
              <svg y={HAUT_V + ECART} width={m.largeur} height={HAUT_A} viewBox={`0 0 ${m.largeur} ${HAUT_A}`}><path className="aa-onde" d={m.traits} /></svg>
            </g>
          ))}
          <rect className="aa-fin" x={Math.max(0, fin - 0.35)} width={0.35} height={HAUTEUR} />
        </svg>
        <div className="aa-commande" data-js-only="">
          <span aria-hidden="true">{t.avant}</span>
          <input type="range" min={0} max={1000} step={1} value={Math.round(p * 1000)} aria-label={t.curseur} aria-valuetext={`${t.compte(faites, SC.coupes)}, ${horloge(duree)}`}
            onChange={(e) => { arreter(); setP(Number(e.target.value) / 1000); }} />
          <span aria-hidden="true">{t.apres}</span>
        </div>
        <div className="aa-pied">
          <p className="aa-note">{t.source(SC.avant, SC.apres)}</p>
          <div className="aa-actions">
            <button type="button" className="ac-bouton" data-js-only="" onClick={jouer}><Icone nom={fini ? "actualiser" : "ciseaux"} taille="s" />{fini ? t.rejouer : t.couper}</button>
            <Link to="/smartcut" className="ac-bouton ac-bouton--second">{t.voir}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
