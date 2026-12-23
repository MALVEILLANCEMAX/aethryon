// « Face aux autres » (2026-11-18, demande du propriétaire) : le comparatif de l'accueil, à la place de « Ce qui marche
// aujourd'hui » (la liste complète des plateformes et de leurs exceptions vit désormais sur /aide#plateformes, lien sous
// les tableaux). Deux tableaux, un par besoin, pour que chaque produit soit jugé sur ce qu'il fait (publicité
// comparative loyale, Code de la consommation, art. L122-1 et suivants) : télécharger ou convertir une vidéo (AETHRYON
// face à 4K Video Downloader Plus, Stacher7 et YouTube Premium) ; supprimer les silences dans Premiere Pro (AETHRYON
// SmartCut, EN BÊTA, face à AutoCut). Chaque fait sur un concurrent vient de sa source officielle, relevée le
// 18 novembre 2026 (docs/COMPARATEUR.md) ; ce qui n'a pas pu être vérifié n'est pas écrit. Noms en texte, aucun logo de
// tiers (docs/MARQUES.md) ; la date du relevé, la mention des marques et la non-affiliation sont écrites.
// Un vrai <table> : <caption>, <th scope>, l'état (oui, en partie, non) lu en toutes lettres ; marques d'état en pixel
// (« le pixel informe », docs/DESIGN.md §P), icônes des lignes Phosphor. Notre colonne : une teinte d'or légère. Sur
// téléphone, chaque tableau défile dans son propre cadre, première colonne collante. Aucun style en ligne (CSP), rien
// ne bouge ; tout est écrit dans le HTML pré-rendu (lisible sans JavaScript).
// Allégé le 2026-12-22 : l'essentiel d'abord (un « oui » se lit à sa marque, les nuances restent écrites, les lignes
// secondaires arrivent avec « Tout comparer ») ; sur téléphone, un concurrent à la fois face à AETHRYON. Ces deux aides
// ne s'activent qu'après l'hydratation : sans JavaScript, les tableaux restent entiers.
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { EN_LIGNE } from "../../lib/catalogue.ts";
import { DISCORD_PUBLIC } from "../../lib/discord.ts";
import { EXTENSION_AVAILABLE } from "../../lib/extension.ts";
import { useConfig, useMe } from "../../lib/hooks.ts";
import { planById } from "../../lib/offres.ts";
import { Icone, type NomIcone } from "../../ui/egide/Egide.tsx";
import { useT, type Textes } from "../../i18n/accueil.ts";

type Etat = "oui" | "partiel" | "non" | "beta";
type Marque = Exclude<Etat, "beta">;

/** Les marques d'état, dessinées en pixels (grille de 7 × 7, un carré = 2 px : nettes à 14 px). */
const GRILLES: Record<Marque, readonly string[]> = {
  oui: ["......#", ".....##", "#...##.", "##.##..", ".###...", "..#....", "......."],
  partiel: ["..###..", ".###.#.", "####..#", "####..#", "####..#", ".###.#.", "..###.."],
  non: [".......", ".#...#.", "..#.#..", "...#...", "..#.#..", ".#...#.", "......."],
};
const TRACES = Object.fromEntries(Object.entries(GRILLES).map(([k, g]) =>
  [k, g.flatMap((ligne, y) => [...ligne].map((c, x) => (c === "#" ? `M${x} ${y}h1v1h-1z` : ""))).join("")])) as Record<Marque, string>;

function MarqueEtat({ etat }: { etat: Marque }) {
  return (
    <svg className="cmp-marque-etat" data-marque={etat} viewBox="0 0 7 7" width={14} height={14} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path d={TRACES[etat]} />
    </svg>
  );
}

/** Une cellule : la marque d'état (son nom pour les lecteurs d'écran), puis la précision en texte. En bêta : le badge. */
function Cellule({ etat, texte, nous, loin, produit, c }: { etat: Etat; texte: string; nous: boolean; loin: string | undefined; produit: string; c: Textes["comparatif"] }) {
  return (
    <td className={nous ? "cmp-nous" : undefined} data-produit={produit} data-etat={etat} data-loin={loin}>
      <span className="cmp-cellule">
        {etat === "beta"
          ? <span className="pix-badge cmp-badge">{c.beta}<span className="eg-vh">. </span></span>
          : <><MarqueEtat etat={etat} /><span className="eg-vh">{c.etats[etat]}. </span></>}
        <span className="cmp-texte">{texte}</span>
      </span>
    </td>
  );
}

type Prix = readonly string[];
interface Ligne { id: string; icone: NomIcone; nom: string; secondaire?: boolean; cellules: readonly { etat: Etat; texte: string }[] }

/** Un tableau du comparatif : la légende, la ligne des produits (le nôtre d'abord), les fonctions, le prix, l'action. */
function Tableau({ groupe, titre, resume, produits, lignes, prix, prixNom, action }: {
  groupe: string; titre: string; resume: string;
  produits: readonly { id: string; entete: ReactNode }[];
  lignes: readonly Ligne[]; prix: readonly Prix[]; prixNom: string; action: ReactNode;
}) {
  const id = useId();
  const c = useT().comparatif;
  const [pret, setPret] = useState(false);
  const [tout, setTout] = useState(false);
  const [face, setFace] = useState(1);
  useEffect(() => { setPret(true); }, []);
  const aChoisir = produits.length > 2;
  const secondaires = lignes.some((l) => l.secondaire);
  /** Colonne masquée sur téléphone : ni la nôtre, ni celle du concurrent choisi. */
  const loin = (i: number) => (aChoisir && i > 0 && i !== face ? "" : undefined);
  // Le titre du groupe reste en place au-dessus du cadre (une légende de tableau défilerait avec lui) ; la légende, elle,
  // nomme le tableau en entier pour les lecteurs d'écran.
  return (
    <div className="cmp-groupe" data-essentiel={pret && !tout && secondaires ? "" : undefined} data-face={pret && aChoisir ? face : undefined}>
      <h3 id={id} className="cmp-legende">{titre}</h3>
      {aChoisir && (
        <div className="cmp-face" role="group" aria-label={c.face} data-js-only="">
          {produits.slice(1).map((p, i) => <button key={p.id} type="button" aria-pressed={face === i + 1} onClick={() => setFace(i + 1)}>{p.entete}</button>)}
        </div>
      )}
      <div className="cmp-defile" role="region" aria-labelledby={id} tabIndex={0}>
        <table className="cmp-table" data-comparatif={groupe}>
          <caption className="eg-vh">{titre}{resume}</caption>
          <colgroup>
            <col className="cmp-col-fonction" />
            {produits.map((p, i) => <col key={p.id} className="cmp-col-produit" data-loin={loin(i)} />)}
          </colgroup>
          <thead>
            <tr>
              <td className="cmp-coin" />
              {produits.map((p, i) => (
                <th key={p.id} scope="col" className={i === 0 ? "cmp-nous" : undefined} data-produit={p.id} data-loin={loin(i)}>{p.entete}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.id} data-ligne={l.id} data-secondaire={l.secondaire ? "" : undefined}>
                <th scope="row"><span className="cmp-fonction"><Icone nom={l.icone} /><span>{l.nom}</span></span></th>
                {l.cellules.map((x, i) => <Cellule key={produits[i]!.id} etat={x.etat} texte={x.texte} nous={i === 0} loin={loin(i)} produit={produits[i]!.id} c={c} />)}
              </tr>
            ))}
            <tr className="cmp-ligne-prix" data-ligne="prix">
              <th scope="row"><span className="cmp-fonction"><Icone nom="carte" /><span>{prixNom}</span></span></th>
              {prix.map(([montant, offre, detail], i) => (
                <td key={produits[i]!.id} className={i === 0 ? "cmp-nous" : undefined} data-produit={produits[i]!.id} data-loin={loin(i)}>
                  <span className="cmp-prix">{montant}</span>
                  <span className="cmp-offre">{offre}</span>
                  {detail && <span className="cmp-detail">{detail}</span>}
                </td>
              ))}
            </tr>
          </tbody>
          <tfoot>
            <tr className="cmp-ligne-action">
              <td className="cmp-coin" />
              <td className="cmp-nous">{action}</td>
              {produits.slice(1).map((p, i) => <td key={p.id} data-loin={loin(i + 1)} />)}
            </tr>
          </tfoot>
        </table>
      </div>
      {secondaires && (
        <button type="button" className="ac-bouton ac-bouton--second cmp-plus" data-js-only="" data-comparatif-tout="" aria-expanded={tout} onClick={() => setTout((v) => !v)}>
          {tout ? c.essentiel : c.toutComparer}
        </button>
      )}
    </div>
  );
}

const nomAethryon = (suite?: string) => (
  <span className="cmp-nom-nous"><span className="cmp-marque">AETHRYON</span>{suite && <span className="cmp-suite">{suite}</span>}</span>
);

export function Comparatif() {
  const t = useT();
  const c = t.comparatif;
  const cfg = useConfig();
  const me = useMe();
  const connecte = !!me.data && !me.error;
  const quotidien = cfg.data?.quotas?.daily ?? planById("free").limits.daily;
  const T = c.telecharger.lignes;
  const S = c.silences.lignes;
  // Ce que dit AETHRYON de lui-même suit le code : plateformes EN LIGNE du catalogue (lib/catalogue.ts), applications
  // publiées seulement (extension et bot Discord selon la construction, comme les portes de l'accueil).
  const plateformes = EN_LIGNE.map((p) => p.nom).join(", ");
  const surfaces = [c.surfaces.site, c.surfaces.iphone, ...(DISCORD_PUBLIC ? [c.surfaces.discord] : []),
    ...(EXTENSION_AVAILABLE ? [c.surfaces.extension] : []), c.surfaces.premiere].join(", ");

  const ligne = (id: keyof typeof T, icone: NomIcone, etats: readonly Etat[], nous?: string): Ligne => ({
    id, icone, nom: T[id].nom, secondaire: id === "plateformes" || id === "ou",
    cellules: (["aethryon", "k4", "stacher", "youtube"] as const).map((k, i) => ({ etat: etats[i]!, texte: k === "aethryon" && nous !== undefined ? nous : T[id][k] })),
  });
  const telecharger: Ligne[] = [
    ligne("mp4", "video", ["oui", "oui", "oui", "partiel"]),
    ligne("mp3", "son", ["oui", "oui", "oui", "non"]),
    ligne("gif", "gif", ["oui", "partiel", "partiel", "non"]),
    ligne("extrait", "ciseaux", ["oui", "partiel", "oui", "non"]),
    ligne("plateformes", "monde", ["oui", "oui", "oui", "partiel"], plateformes),
    ligne("installer", "navigateur", ["oui", "non", "non", "oui"]),
    ligne("ou", "fenetre", ["oui", "oui", "oui", "oui"], surfaces),
  ];
  const ligneS = (id: keyof typeof S, icone: NomIcone, etats: readonly Etat[]): Ligne => ({
    id, icone, nom: S[id].nom, cellules: [{ etat: etats[0]!, texte: S[id].smartcut }, { etat: etats[1]!, texte: S[id].autocut }],
  });
  const silences: Ligne[] = [
    ligneS("silences", "onde", ["beta", "oui"]),
    ligneS("ou", "fenetre", ["partiel", "oui"]),
    ligneS("outils", "etincelle", ["non", "oui"]),
  ];
  const P = c.telecharger.prix;

  return (
    <section id="comparatif" aria-labelledby="t-cmp" className="at-section cmp" data-comparatif-section="">
      {/* Ancienne ancre de l'accueil (/#plateformes) : elle mène ici ; la liste complète est sur /aide#plateformes. */}
      <span id="plateformes" aria-hidden="true" />
      <h2 id="t-cmp" className="at-h2">{c.titre}</h2>
      <p className="cmp-date" data-comparatif-date="2026-11-18"><span className="pix-point" data-ton="or" aria-hidden="true" />{c.releve}</p>

      <Tableau groupe="telecharger" titre={c.telecharger.titre} resume={c.telecharger.resume}
        produits={[{ id: "aethryon", entete: nomAethryon() }, { id: "4k-video-downloader-plus", entete: "4K Video Downloader Plus" },
          { id: "stacher7", entete: "Stacher7" }, { id: "youtube-premium", entete: "YouTube Premium" }]}
        lignes={telecharger} prixNom={P.nom}
        prix={[[...P.aethryon, c.parJour(quotidien)], P.k4, P.stacher, P.youtube]}
        action={<Link to={connecte ? "/dashboard" : "/commencer"} className="ac-bouton" data-comparatif-action="">{connecte ? t.monEspace : c.commencer}</Link>} />

      <Tableau groupe="silences" titre={c.silences.titre} resume={c.silences.resume}
        produits={[{ id: "smartcut", entete: nomAethryon("SmartCut") }, { id: "autocut", entete: "AutoCut" }]}
        lignes={silences} prixNom={c.silences.prix.nom}
        prix={[c.silences.prix.smartcut, c.silences.prix.autocut]}
        action={<Link to="/smartcut" className="ac-bouton ac-bouton--second" data-comparatif-smartcut="">{c.silences.action}<span className="eg-vh">{c.silences.actionSr}</span></Link>} />

      <div className="cmp-notes">
        <p>{c.methode}</p>
        <p data-comparatif-marques="">{c.marques}</p>
        <p><Link to="/aide#plateformes" className="cmp-lien" data-comparatif-plateformes=""><span>{c.toutesPlateformes}<Icone nom="chevron" taille="s" className="cmp-lien-ico" /></span></Link></p>
      </div>
    </section>
  );
}
