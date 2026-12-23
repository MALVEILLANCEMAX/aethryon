// La petite fenêtre de mise à jour : elle montre, le cœur (src-tauri/src/maj.rs) décide. Trois commandes, un événement.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { typo } from "../lib/format";
import type { EtatMaj } from "../lib/types";
import { demarrerNettete } from "../pixel/net";
import { demarrerNoel } from "../pixel/noel";
import { Avancee, Petite } from "../pixel/Petite";
import { demarrerTheme } from "../pixel/theme";
import { Bouton } from "../pixel/ui";
import "../pixel/jetons.css";
import "../pixel/ui.css";
import "../pixel/pages.css";
import { vueMaj } from "./vue";

function Maj() {
  const [etat, setEtat] = useState<EtatMaj | null>(null);
  useEffect(() => {
    let recu = false;
    const suite = listen<EtatMaj>("maj", (e) => { recu = true; setEtat(e.payload); });
    // L'état d'avant l'abonnement ; un événement arrivé entre-temps est plus récent.
    void suite.then(() => invoke<EtatMaj>("maj_etat")).then((e) => { if (!recu) setEtat(e); }).catch(() => {});
    return () => { void suite.then((f) => f()); };
  }, []);
  const v = vueMaj(etat);
  const ouvrir = () => void invoke("maj_fermer").catch(() => {});
  return (
    <Petite humeur={v.humeur} vole={v.vole} porte={v.vole}>
      {v.boutons === "erreur" ? (
        <>
          <h1 className="t2">{typo(v.titre)}</h1>
          <p className="petite-detail c2" role="alert" title={v.detail}>{typo(v.detail)}</p>
          <Bouton variante="or" bloc onClick={() => void invoke("maj_installer").catch(() => {})}>Réessayer</Bouton>
          <Bouton variante="nu" bloc onClick={ouvrir}>Ouvrir AETHRYON</Bouton>
        </>
      ) : (
        <>
          <Avancee titre={v.titre} p={v.p} detail={v.detail} />
          {v.boutons === "plus-tard" && <Bouton variante="nu" onClick={ouvrir}>Plus tard</Bouton>}
        </>
      )}
    </Petite>
  );
}

demarrerNettete();
demarrerTheme();
demarrerNoel();
document.addEventListener("contextmenu", (e) => e.preventDefault());
createRoot(document.getElementById("racine")!).render(<Maj />);
