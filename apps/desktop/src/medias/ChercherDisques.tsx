// « Chercher sur mes disques » : AETHRYON note où sont les médias du PC (rien n'est copié). La recherche continue si la
// fenêtre se ferme ; elle s'annonce à la fin.
import { useEffect, useState } from "react";
import { messageErreur } from "../lib/api";
import { basculerVolume, evenementsIndex, indexApi, libelleVolume, pourcentage, totalMedias, volumeCoche, type Cible, type ProgressionScan, type ResumeScan, type VolumeIndex } from "../lib/index-medias";
import { nombre, pluriel, taille, typo } from "../lib/format";
import { Icone } from "../pixel/Icone";
import { Dialogue, useToast } from "../pixel/superpositions";
import { Bouton, Jauge } from "../pixel/ui";

export function ChercherDisques({ onFermer, onVoir }: { onFermer: () => void; onVoir: () => void }) {
  const toast = useToast();
  const [volumes, setVolumes] = useState<VolumeIndex[] | null>(null);
  const [cibles, setCibles] = useState<Cible[]>([]);
  const [scan, setScan] = useState<ProgressionScan | null>(null);
  const [bilan, setBilan] = useState<ResumeScan | null>(null);
  const [attente, setAttente] = useState(false);

  useEffect(() => {
    let vivant = true;
    Promise.all([indexApi.volumes(), indexApi.reglages(), indexApi.etat()]).then(([v, r, e]) => {
      if (!vivant) return;
      setVolumes(v);
      setCibles(r.cibles.length ? r.cibles : []);
      setScan(e.scan);
    }).catch((e) => { if (vivant) { setVolumes([]); toast({ etat: "erreur", titre: "Disques illisibles", texte: messageErreur(e) }); } });
    const fins = [evenementsIndex.progression((p) => { setAttente(false); setScan(p); }), evenementsIndex.fin((r) => { setAttente(false); setScan(null); setBilan(r); })];
    return () => { vivant = false; fins.forEach((f) => f.then((u) => u()).catch(() => {})); };
  }, [toast]);

  const lancer = async () => {
    setAttente(true);
    setBilan(null);
    try { await indexApi.modifierReglages({ cibles }); await indexApi.lancerScan(cibles); }
    catch (e) { setAttente(false); toast({ etat: "erreur", titre: "Recherche impossible", texte: messageErreur(e) }); }
  };
  const occupe = attente || !!scan;
  const pct = scan ? pourcentage(scan) : null;

  return (
    <Dialogue titre="Chercher sur mes disques" onFermer={onFermer} pied={occupe
      ? <><Bouton variante="nu" onClick={onFermer}>Masquer</Bouton><Bouton icone="croix" onClick={() => void indexApi.annulerScan()}>Arrêter</Bouton></>
      : bilan ? <><Bouton variante="nu" onClick={() => setBilan(null)}>Chercher encore</Bouton><Bouton variante="or" data-focus="" onClick={onVoir}>Voir les médias</Bouton></>
        : <><Bouton variante="nu" onClick={onFermer}>Annuler</Bouton><Bouton variante="or" icone="recherche" disabled={!cibles.length} onClick={() => void lancer()}>Chercher</Bouton></>}>
      {occupe ? (
        <div className="scan" role="status">
          <Jauge p={pct == null ? null : pct / 100} n={24} libelle="Recherche" />
          <p>{scan ? typo(pluriel(totalMedias(scan.medias), "média trouvé", "médias trouvés")) : "La recherche commence"}</p>
          <p className="c2">{scan ? typo(`${nombre(scan.fichiersVus)} fichiers regardés`) : ""}</p>
        </div>
      ) : bilan ? (
        <div className="scan">
          <p className="t2">{typo(pluriel(bilan.totalMedias, "média trouvé", "médias trouvés"))}</p>
          <p className="c2">{typo(bilan.etat === "annule" ? "Recherche arrêtée : ce qui était trouvé est gardé." : bilan.etat === "erreur" ? bilan.message ?? "La recherche s'est arrêtée." : bilan.erreurs ? `${pluriel(bilan.erreurs, "dossier fermé", "dossiers fermés")} par Windows.` : "Tout a été regardé.")}</p>
        </div>
      ) : (
        <>
          <p className="c2 dossiers-note dossiers-note--haut">{typo("AETHRYON note où sont tes vidéos, tes sons et tes images. Rien n'est copié ni envoyé.")}</p>
          <div className="dossiers">
            {volumes?.map((v) => {
              const coche = volumeCoche(cibles, v);
              return (
                <button key={v.racine} type="button" role="checkbox" aria-checked={coche} className="dossier" disabled={!v.disponible} onClick={() => setCibles((c) => basculerVolume(c, v, volumes))}>
                  <Icone nom={v.genre === "reseau" ? "serveur" : v.systeme ? "pc" : "medias"} />
                  <span className="dossier-nom"><b>{typo(libelleVolume(v).replace(" — ", "  "))}</b>
                    <small>{typo(!v.disponible ? v.message ?? "Pas branché" : v.taille ? `${taille(v.taille)}${v.indexe.fichiers ? `, déjà ${pluriel(v.indexe.fichiers, "média noté", "médias notés")}` : ""}` : "Prêt")}</small></span>
                  <span className="coche" aria-hidden="true">{coche && <Icone nom="coche" points="var(--p)" />}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </Dialogue>
  );
}
