// Racine : on lit l'état du service, puis l'application. S'il tarde, la chouette attend à l'écran.
import { useEffect, useState } from "react";
import { Accueil } from "./accueil/Accueil";
import { Analyseur } from "./analyse/Analyseur";
import { Applis } from "./applis/Applis";
import { Coque } from "./coque/Coque";
import { CoucheDepot } from "./depot/CoucheDepot";
import { api } from "./lib/api";
import { typo } from "./lib/format";
import { FournisseurMagasin, useMagasin } from "./lib/magasin";
import { FournisseurRelance } from "./lib/relance";
import type { Instantane } from "./lib/types";
import { Apercu } from "./medias/Apercu";
import { Medias } from "./medias/Medias";
import { Chouette } from "./pixel/Chouette";
import { Frise } from "./pixel/Scene";
import { Bulles, FournisseurToasts } from "./pixel/superpositions";
import { appliquerAnimations } from "./pixel/theme";
import { Jauge } from "./pixel/ui";
import { Reglages } from "./reglages/Reglages";

/** La page est là. Une fenêtre encore cachée peut ne recevoir aucune image d'animation : 60 ms suffisent alors. */
function signalerPrete() {
  let dit = false;
  const dire = () => { if (!dit) { dit = true; void api.fenetrePrete().catch(() => {}); } };
  requestAnimationFrame(dire);
  window.setTimeout(dire, 60);
}

/** Lecture de l'état : le service démarre en même temps que la fenêtre, on réessaie pendant 3 s. */
const ESSAIS = 20, PAS_MS = 150;

function Page() {
  const { inst, section, apercu } = useMagasin();
  useEffect(() => { appliquerAnimations(inst.config.reduireAnimations); }, [inst.config.reduireAnimations]);
  // La fenêtre s'ouvre une fois la page peinte : jamais de cadre vide.
  useEffect(() => { signalerPrete(); }, []);
  if (apercu) return <Apercu id={apercu} />;
  if (section === "medias") return <Medias />;
  if (section === "applis") return <><Applis /><Frise /></>;
  if (section === "reglages") return <><Reglages /><Frise /></>;
  return <Accueil />;
}

function Attente({ erreur }: { erreur: string | null }) {
  useEffect(() => { signalerPrete(); }, []);
  return (
    <div className="attente" data-tauri-drag-region="deep" role="status">
      <Chouette humeur={erreur ? "triste" : "endormie"} points="calc(2 * var(--i))" />
      {erreur ? <><h1 className="t2">{typo("AETHRYON n'a pas pu s'ouvrir")}</h1><p className="c2">{typo(erreur)}</p></> : <Jauge p={null} n={12} libelle="AETHRYON s'ouvre" />}
    </div>
  );
}

export function App() {
  const [initial, setInitial] = useState<Instantane | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [lent, setLent] = useState(false);
  useEffect(() => {
    let n = 0, minuterie = 0, vivant = true;
    const lire = () => api.etat().then((i) => { if (vivant) setInitial(i); }).catch((e) => {
      if (!vivant) return;
      if (++n < ESSAIS) { if (n === 2) setLent(true); minuterie = window.setTimeout(lire, PAS_MS); } else setErreur(String(e));
    });
    void lire();
    return () => { vivant = false; window.clearTimeout(minuterie); };
  }, []);
  if (!initial) return lent || erreur ? <Attente erreur={erreur} /> : null;
  return (
    <FournisseurToasts>
      <FournisseurMagasin initial={initial}>
        <FournisseurRelance>
          <Coque><Page /></Coque>
          <CoucheDepot />
          <Analyseur />
          <Bulles />
        </FournisseurRelance>
      </FournisseurMagasin>
    </FournisseurToasts>
  );
}
