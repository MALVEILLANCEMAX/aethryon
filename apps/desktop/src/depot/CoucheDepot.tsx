// Glisser-déposer, par-dessus la page, seulement quand il se passe quelque chose :
//  - des fichiers arrivent de Windows : toute la fenêtre les accepte (zone « bibliotheque ») ;
//  - un média part d'ici et Premiere Pro est relié : un quai s'ouvre en bas (zone « premiere »), puis dit le résultat ;
//  - une copie est en cours, ou un dossier entier est déposé : une carte en bas à gauche.
import { useEffect, useRef, useState } from "react";
import type { OpImport, OpSurveiller } from "../lib/flux";
import { AFFICHAGE_RESULTAT, estFinal, etatDock, flux, socleDisponible, useFlux, vueImport } from "../lib/fluxVue";
import { dossierAmical, pluriel, typo } from "../lib/format";
import { useMagasin } from "../lib/magasin";
import { Chouette } from "../pixel/Chouette";
import { Icone, IconeProduit } from "../pixel/Icone";
import { useToast } from "../pixel/superpositions";
import { Bouton, Jauge } from "../pixel/ui";

function Calque() {
  const { inst } = useMagasin();
  const s = useFlux().survol;
  if (!s.actif || s.provenance !== "externe") return null;
  const c = s.classement;
  const nombre = c ? c.fichiers.length : s.chemins.length;
  const dossier = !!c && c.fichiers.length === 0 && c.dossiers.some((d) => d.surveillable);
  const refus = s.zone === "bibliotheque" && s.verdict && !s.verdict.acceptable && !s.verdict.enAttente ? s.verdict.raison : null;
  return (
    <div className="calque" data-zone="bibliotheque" data-refus={refus ? "" : undefined} aria-hidden="true">
      <div className="calque-centre">
        <Chouette humeur={refus ? "perplexe" : "contente"} points="calc(2 * var(--i))" />
        <p className="t2">{typo(refus ? "Pas ce fichier-là" : dossier ? "Lâche ce dossier ici" : nombre > 1 ? `Lâche ces ${nombre} fichiers ici` : "Lâche ce fichier ici")}</p>
        <p className="c2">{typo(refus ?? (dossier ? "Il reste à sa place, AETHRYON le suit." : `Copie dans ${dossierAmical(inst.config.dossierMedias)}`))}</p>
      </div>
    </div>
  );
}

function Quai() {
  const { inst } = useMagasin();
  const e = useFlux();
  const boite = useRef<HTMLDivElement>(null);
  const [finales] = useState(() => new Map<string, number>());
  const [, relire] = useState(0);
  // Instant où chaque envoi a son résultat : il reste affiché un moment, puis s'en va.
  useEffect(() => {
    for (const o of e.operations) {
      if (o.type !== "envoi" || !estFinal(o.envoi) || finales.has(o.id)) continue;
      finales.set(o.id, Date.now());
      window.setTimeout(() => relire((n) => n + 1), (AFFICHAGE_RESULTAT[o.envoi.etat as keyof typeof AFFICHAGE_RESULTAT] ?? 4000) + 30);
    }
  }, [e.operations, finales]);
  const r = boite.current?.getBoundingClientRect(), p = e.survol.actif ? e.survol.position : null;
  const v = etatDock(e, inst, finales, Date.now(), !!(r && p && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom));
  // Premiere fermé : on glisse sans doute vers un dossier, le quai n'aurait rien à dire.
  if (!v || (v.etat === "invalide" && !inst.liaison.connecte)) return null;
  return (
    <div ref={boite} className="quai" data-etat={v.etat} data-zone={v.accepte ? "premiere" : undefined} aria-hidden="true">
      <IconeProduit nom="premiere" points="var(--u)" />
      <span><b>{typo(v.titre)}</b>{v.sousTitre && <small className="c2">{typo(v.sousTitre)}</small>}</span>
      {(v.etat === "reussie" || v.etat === "echec") && <Icone nom={v.etat === "reussie" ? "coche" : "alerte"} />}
    </div>
  );
}

function CarteImport({ o }: { o: OpImport }) {
  const v = vueImport(o);
  const [arret, setArret] = useState(false);
  return (
    <div className="op">
      <b>{v.fini ? "Copie terminée" : `Copie de ${pluriel(v.fichiers.length, "fichier", "fichiers")}`}</b>
      <small className="c2 coupe">{typo(v.erreur ?? v.courant?.nom ?? "")}</small>
      {!v.fini && <span className="op-pied"><Jauge p={v.progression} n={16} libelle="Copie" /><Bouton variante="nu" disabled={arret} onClick={() => { setArret(true); void flux.annulerImport(o.lot); }}>Annuler</Bouton></span>}
    </div>
  );
}
function CarteDossier({ o }: { o: OpSurveiller }) {
  const d = o.dossiers[0];
  if (!d) return null;
  const demande = o.etat === "proposee" || o.etat === "en-cours";
  return (
    <div className="op">
      <b>{typo(o.etat === "acceptee" ? "Dossier suivi" : o.etat === "erreur" ? "Dossier non ajouté" : o.dossiers.length > 1 ? `Suivre ces ${o.dossiers.length} dossiers ?` : `Suivre « ${d.nom} » ?`)}</b>
      <small className="c2">{typo(o.etat === "erreur" ? o.message ?? "" : o.etat === "acceptee" ? "Ses médias arrivent dans Médias." : "Il reste à sa place, ses médias apparaissent dans Médias.")}</small>
      {demande && <span className="op-pied"><Bouton variante="nu" disabled={o.etat === "en-cours"} onClick={() => flux.refuserProposition(o.id)}>Non merci</Bouton><Bouton variante="or" disabled={o.etat === "en-cours"} onClick={() => void flux.accepterProposition(o.id)}>Suivre</Bouton></span>}
    </div>
  );
}

/** Les opérations en cours, et un avis par opération terminée. */
function Plateau() {
  const { rafraichir } = useMagasin();
  const e = useFlux();
  const toast = useToast();
  const dits = useRef(new Set<string>());
  useEffect(() => {
    for (const o of e.operations) {
      if (dits.current.has(o.id)) continue;
      const finir = (delai: number) => { dits.current.add(o.id); window.setTimeout(() => flux.oublier(o.id), delai); };
      if (o.type === "import" && (o.bilan || o.erreur)) {
        rafraichir();
        if (o.erreur) toast({ etat: "erreur", titre: "Copie impossible", texte: o.erreur });
        else {
          const b = o.bilan!, ecartes = b.fichiers.filter((f) => f.etat === "deja-la" || f.etat === "refuse" || f.etat === "echec"), f = ecartes[0];
          if (b.importes) toast({ etat: "ok", titre: pluriel(b.importes, "fichier ajouté", "fichiers ajoutés"), texte: "Dans Médias." });
          if (f) toast({ etat: b.echecs ? "erreur" : "info", titre: pluriel(ecartes.length, "fichier laissé de côté", "fichiers laissés de côté"), texte: `${f.nom}${"raison" in f ? ` : ${f.raison}` : ""}` });
          if (b.annules && !b.importes) toast({ etat: "info", titre: "Copie annulée" });
        }
        finir(0);
      } else if (o.type === "envoi" && (o.envoi.etat === "non-connecte" || (o.envoi.etat === "echec" && !o.envoi.nom))) {
        dits.current.add(o.id);
        toast({ etat: "erreur", titre: o.envoi.etat === "non-connecte" ? "Rien n'est parti" : "Import impossible", texte: o.envoi.message });
      } else if (o.type === "refus") {
        toast({ etat: "info", titre: "Pas ce fichier-là", texte: o.raison });
        finir(0);
      } else if (o.type === "glisser") {
        if (o.fin.resultat === "erreur") toast({ etat: "erreur", titre: "Glisser impossible", texte: o.fin.message ?? "Windows n'a pas pu prendre le fichier." });
        finir(0);
      } else if (o.type === "surveiller" && (o.etat === "acceptee" || o.etat === "refusee")) {
        if (o.etat === "acceptee") rafraichir();
        finir(o.etat === "acceptee" ? 3000 : 0);
      }
    }
  }, [e.operations, toast, rafraichir]);
  const visibles = e.operations.filter((o) => (o.type === "import" && !o.bilan && !o.erreur) || (o.type === "surveiller" && o.etat !== "refusee"));
  if (!visibles.length) return null;
  return <div className="plateau" role="region" aria-label="Opérations" aria-live="polite">{visibles.map((o) => (o.type === "import" ? <CarteImport key={o.id} o={o} /> : o.type === "surveiller" ? <CarteDossier key={o.id} o={o} /> : null))}</div>;
}

export function CoucheDepot() {
  if (!socleDisponible()) return null;
  return <><Calque /><Quai /><Plateau /></>;
}
