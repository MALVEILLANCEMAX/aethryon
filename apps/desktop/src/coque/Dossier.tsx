// « Où ranger tes fichiers ? » : trois dossiers habituels, ou un autre. Un dossier où Windows bloque l'écriture le dit et ne
// se choisit pas : c'est la cause de la conversion qui échouait chez certains.
import { useEffect, useState } from "react";
import { api, messageErreur } from "../lib/api";
import { dossierAmical, typo } from "../lib/format";
import { useMagasin } from "../lib/magasin";
import type { DossierPropose } from "../lib/types";
import type { NomGlyphe } from "../pixel/grilles";
import { Icone } from "../pixel/Icone";
import { Dialogue, useToast } from "../pixel/superpositions";
import { Bouton } from "../pixel/ui";

const ICONES: Record<DossierPropose["id"], NomGlyphe> = { telechargements: "bas", videos: "video", bureau: "pc" };

export function DialogueDossier({ onFermer, onChoisi }: { onFermer: () => void; onChoisi?: () => void }) {
  const { inst, modifierConfig } = useMagasin();
  const toast = useToast();
  const [liste, setListe] = useState<DossierPropose[] | null>(null);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { api.dossiersProposes().then(setListe).catch(() => setListe([])); }, [inst.config.dossierMedias]);

  const choisir = async (chemin: string) => {
    setOccupe(true);
    if (await modifierConfig({ dossierMedias: chemin })) {
      toast({ etat: "ok", titre: "Dossier changé", texte: dossierAmical(chemin) });
      onFermer();
      onChoisi?.();
    }
    setOccupe(false);
  };
  const autre = async () => {
    try {
      const d = await api.choisirDossier("Où ranger tes fichiers ?");
      if (d) await choisir(d);
    } catch (e) { toast({ etat: "erreur", titre: "Dossier non choisi", texte: messageErreur(e) }); }
  };
  const ailleurs = !!liste && !liste.some((d) => d.actuel);

  return (
    <Dialogue titre={typo("Où ranger tes fichiers ?")} onFermer={onFermer} pied={<Bouton variante="nu" onClick={onFermer}>Fermer</Bouton>}>
      <div className="dossiers" role="radiogroup" aria-label="Dossier">
        {liste?.map((d) => (
          <button key={d.id} type="button" role="radio" aria-checked={d.actuel} className="dossier" disabled={occupe || !d.inscriptible} data-focus={d.actuel ? "" : undefined} onClick={() => (d.actuel ? onFermer() : void choisir(d.chemin))}>
            <Icone nom={ICONES[d.id]} />
            <span className="dossier-nom"><b className="t2">{d.nom}</b>{!d.inscriptible && <small>{typo("Windows bloque l'écriture ici")}</small>}</span>
            {d.actuel && <Icone nom="coche" />}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={ailleurs} className="dossier" disabled={occupe} data-focus={ailleurs ? "" : undefined} onClick={() => void autre()}>
          <Icone nom="dossier" />
          <span className="dossier-nom"><b className="t2">Un autre dossier</b>{ailleurs && <small>{typo(dossierAmical(inst.config.dossierMedias))}</small>}</span>
          {ailleurs && <Icone nom="coche" />}
        </button>
      </div>
      <p className="c2 dossiers-note">{typo("Ils vont dans un dossier AETHRYON. Ceux déjà convertis restent où ils sont.")}</p>
    </Dialogue>
  );
}
