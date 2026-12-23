// AETHRYON SmartCut (/smartcut, page publique pré-rendue, 2026-12-23) : ce que fait la bêta, la vidéo des nouveautés,
// trois captures du vrai panneau, l'installation, et ce qui n'est pas encore prouvé. Même paquet que la porte de l'accueil
// (lib/smartcut.ts). La vidéo ne se charge qu'à la demande (preload="none") ; elle ne porte aucune parole.
import { Link } from "react-router";
import { useDocumentTitle } from "../lib/hooks.ts";
import { SMARTCUT_PAQUET, SMARTCUT_POIDS_MO, SMARTCUT_VERSION } from "../lib/smartcut.ts";
import { SETUP_WINDOWS } from "../lib/windows.ts";
import { IconeProduit } from "../ui/brand/IconeProduit.tsx";
import { Icone, type NomIcone } from "../ui/egide/Egide.tsx";
import { VideoNouveautes } from "../ui/VideoNouveautes.tsx";

const NB = "\u00a0";

const ETAPES: readonly { image: string; alt: string; titre: string; texte: string }[] = [
  { image: "accueil", titre: "Règle", texte: "Choisis la piste à écouter et un rythme. Un clic, et l'analyse part.",
    alt: "Le panneau SmartCut : la séquence, les pistes à écouter, la méthode et quatre rythmes" },
  { image: "revue", titre: "Relis et écoute", texte: "Chaque coupe dit pourquoi elle est là. Écoute le raccord, déplace un bord d'une image, annule.",
    alt: "La revue : la forme d'onde, une coupe choisie avec sa raison, les boutons Garder et Écouter, et les bords à l'image près" },
  { image: "texte", titre: "Ou monte par le texte", texte: `Ouvre tes sous-titres et clique un mot${NB}: il quitte le montage. Les «${NB}euh${NB}» partent d'un geste.`,
    alt: "La transcription : des phrases et des mots barrés, coupés du montage" },
];

const AUSSI: readonly [NomIcone, string, string][] = [
  ["film", "Une nouvelle séquence", "La tienne n'est jamais modifiée."],
  ["exporter", "Resolve, Avid, tableur", "Export EDL, XML, ou liste des coupes."],
  ["reglages", "Tes profils", "Podcast, tuto… tes réglages gardés sous un nom."],
  ["cadenas", "Tout sur ton PC", "Sans compte, sans réseau, sans envoi."],
];

export default function SmartCut() {
  useDocumentTitle("SmartCut, couper les silences dans Premiere Pro");
  return (
    <div className="sm container-site">
      <section className="sm-hero" aria-labelledby="sm-titre">
        <div className="sm-texte">
          <p className="sm-nom"><IconeProduit produit="smartcut" size={42} />SmartCut <span className="pix-badge">Bêta</span></p>
          <h1 id="sm-titre" className="sm-titre">Coupe les silences, garde la main</h1>
          <p className="sm-phrase">Le panneau écoute ta séquence Premiere Pro, te montre ce qu'il retire, puis en crée une nouvelle, montée.</p>
          <div className="sm-actions">
            <a href={SETUP_WINDOWS} download className="eg-btn eg-btn--principal" data-smartcut-setup=""><Icone nom="importer" taille="s" />Télécharger AETHRYON</a>
            <a href="#installer" className="eg-btn eg-btn--secondaire">Comment l'installer</a>
          </div>
          <p className="sm-note">SmartCut {SMARTCUT_VERSION}, gratuit, s'installe depuis AETHRYON pour Windows. Windows{NB}11 et Premiere Pro{NB}25 ou plus récent.</p>
        </div>
        <VideoNouveautes className="sm-video" />
      </section>

      <section className="sm-section" aria-labelledby="sm-comment">
        <h2 id="sm-comment" className="sm-h2">Trois écrans, un seul geste à la fois</h2>
        <ol className="sm-etapes">
          {ETAPES.map((e) => (
            <li key={e.image} className="sm-etape">
              <div className="sm-capture"><img src={`/media/smartcut/${e.image}.webp`} alt={e.alt} width={760} height={1520} loading="lazy" decoding="async" /></div>
              <h3>{e.titre}</h3>
              <p>{e.texte}</p>
            </li>
          ))}
        </ol>
        <p className="sm-note">Le vrai panneau, avec des données de démonstration.</p>
      </section>

      <section className="sm-section" aria-label="Aussi dans SmartCut">
        <ul className="sm-aussi">
          {AUSSI.map(([icone, titre, texte]) => <li key={titre}><Icone nom={icone} /><h3>{titre}</h3><p>{texte}</p></li>)}
        </ul>
      </section>

      <section id="installer" className="sm-section sm-deux" aria-labelledby="sm-installer">
        <div>
          <h2 id="sm-installer" className="sm-h2">Installer en un clic</h2>
          <ol className="sm-pas">
            <li><p><b>Installe AETHRYON pour Windows</b>, puis ferme Premiere Pro.</p></li>
            <li><p><b>Dans Applis</b>, clique sur Installer, à côté de SmartCut. AETHRYON le tient ensuite à jour.</p></li>
            <li><p><b>Dans Premiere</b>, ouvre Fenêtre, Extensions, AETHRYON SmartCut.</p></li>
            <li><p><b>Lance l'essai</b>{NB}: il vérifie ce que ton Premiere accepte, sur une séquence qu'il efface ensuite.</p></li>
          </ol>
          <p className="sm-note">Sans AETHRYON{NB}: <a href={SMARTCUT_PAQUET} download data-smartcut-download="">le ZIP à installer à la main</a>, {SMARTCUT_POIDS_MO}{NB}Mo.</p>
        </div>
        <aside className="sm-avant" aria-labelledby="sm-avant">
          <h2 id="sm-avant">À savoir avant</h2>
          <p>SmartCut n'a pas encore été essayé dans un vrai Premiere Pro, seulement contre une imitation qui suit la documentation d'Adobe. La création reste fermée tant que l'essai n'a pas réussi chez toi.</p>
          <p>Commence sur une copie de ton projet, et <Link to="/aide">dis-nous ce que tu obtiens</Link>.</p>
        </aside>
      </section>
    </div>
  );
}
