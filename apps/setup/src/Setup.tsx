// AETHRYON Setup : la petite fenêtre à la chouette. Installer (un écran, un bouton), mettre à jour (rien à faire), réparer,
// désinstaller. Tout ce qui est affiché vient du moteur : détection, étapes et octets réels.
import { useEffect, useState, type ReactNode } from "react";
import { dossierAmical, pluriel, taille, typo } from "../../desktop/src/lib/format";
import type { Humeur } from "../../desktop/src/pixel/Chouette";
import { Icone } from "../../desktop/src/pixel/Icone";
import { Avancee, Petite } from "../../desktop/src/pixel/Petite";
import { Dialogue } from "../../desktop/src/pixel/superpositions";
import { Bouton, Interrupteur } from "../../desktop/src/pixel/ui";
import { api, messageErreur, type Pont } from "./lib/api";
import type { Action, Avancement, EtatInitial, Operation, Options } from "./lib/types";

type Ecran = "chargement" | "erreur" | "accueil" | "maintenance" | "confirmer" | "travail";
type Op = Avancement["operation"];

const TITRES: Record<Op, { cours: string; fini: string; rate: string }> = {
  installer: { cours: "Installation", fini: "C'est prêt", rate: "Installation ratée" },
  mettreAJour: { cours: "Installation", fini: "C'est à jour", rate: "Mise à jour ratée" },
  reparer: { cours: "Réparation", fini: "C'est réparé", rate: "Réparation ratée" },
  desinstaller: { cours: "Désinstallation", fini: "C'est désinstallé", rate: "Reste à finir" },
};
const ACTIONS: Record<Action, string> = { mettreAJour: "Mettre à jour", reparer: "Réparer", desinstaller: "Désinstaller" };
/** L'application s'ouvre et le setup se ferme tout seul ; au-delà, un bouton permet de l'ouvrir à la main. */
const TROP_LONG = 8000;

/** Part faite : chaque étape compte autant, celle en cours pour ses octets réels. */
export function part(a: Avancement): number {
  const faites = a.etapes.reduce((s, e) => s + (e.etat === "termine" || e.etat === "ignore" ? 1 : e.total > 0 ? e.fait / e.total : 0), 0);
  return faites / Math.max(1, a.etapes.length);
}

function Option({ icone, libelle, actif, onChange }: { icone: Parameters<typeof Icone>[0]["nom"]; libelle: string; actif: boolean; onChange: (v: boolean) => void }) {
  return <div className="petite-ligne"><Icone nom={icone} /><span>{typo(libelle)}</span><Interrupteur actif={actif} onChange={onChange} libelle={libelle} /></div>;
}

export function Setup() {
  const [pont, setPont] = useState<Pont | null>(null);
  const [init, setInit] = useState<EtatInitial | null>(null);
  const [opts, setOpts] = useState<Options | null>(null);
  const [ecran, setEcran] = useState<Ecran>("chargement");
  const [souci, setSouci] = useState<string | null>(null);
  const [operation, setOperation] = useState<Op>("installer");
  const [av, setAv] = useState<Avancement | null>(null);
  const [arret, setArret] = useState(false);
  const [tarde, setTarde] = useState(false);
  const [medias, setMedias] = useState<[number, number] | null>(null);
  const [effacerMedias, setEffacerMedias] = useState(false);
  const [effacerExtension, setEffacerExtension] = useState(false);

  useEffect(() => {
    let p: Pont | null = null;
    (async () => {
      try {
        p = await api();
        await p.suivre(setAv);
        const e = await p.etatInitial();
        setPont(p);
        setInit(e);
        setOpts(e.options);
        if (e.automatique) {
          setOperation(e.operation ?? "mettreAJour");
          setAv((deja) => deja ?? e.avancement);
        }
        setEcran(e.automatique ? "travail" : e.mode === "installation" ? "accueil" : e.demande === "desinstaller" ? "confirmer" : "maintenance");
      } catch (e) {
        setSouci(messageErreur(e));
        setEcran("erreur");
      }
      // La fenêtre n'apparaît qu'après le premier rendu : jamais d'éclair blanc.
      requestAnimationFrame(() => requestAnimationFrame(() => p?.pret().catch(() => {})));
    })();
  }, []);

  useEffect(() => {
    if (ecran === "confirmer" && pont && opts) pont.inventaireMedias(opts.dossierMedias).then(setMedias).catch(() => setMedias(null));
  }, [ecran, pont, opts]);
  const reussi = !!av?.termine && av.succes;
  useEffect(() => {
    if (!reussi) return setTarde(false);
    const t = window.setTimeout(() => setTarde(true), TROP_LONG);
    return () => window.clearTimeout(t);
  }, [reussi]);

  const rater = (e: unknown) => setSouci(messageErreur(e));
  const suivi = (op: Op, f: () => Promise<Avancement>) => {
    setSouci(null);
    setOperation(op);
    setAv(null);
    setEcran("travail");
    f().then(setAv).catch((e) => { rater(e); setEcran("erreur"); });
  };
  const lancer = (op: Operation) => pont && opts && suivi(op, () => pont.lancer(op, opts));
  const ouvrir = (quoi: "aethryon" | "journal") => void pont?.ouvrir(quoi).catch(rater);
  const fermer = () => void (pont ? pont.fenetre("fermer") : api().then((p) => p.fenetre("fermer"))).catch(() => {});

  const enCours = ecran === "travail" && !av?.termine;
  const page = (humeur: Humeur, contenu: ReactNode, vole = false) => (
    <Petite humeur={humeur} vole={vole} porte={vole} onReduire={() => void pont?.fenetre("reduire")} onFermer={() => (enCours ? setArret(true) : fermer())}>{contenu}</Petite>
  );

  if (ecran === "chargement") return page("curieuse", null);
  if (ecran === "erreur" || !init || !opts) {
    return page("perplexe", <>
      <h1 className="t2">Ça ne démarre pas</h1>
      <p className="petite-detail c2" role="alert">{typo(souci ?? "État inconnu.")}</p>
      <p className="petite-detail c3">{typo("Rien n'a changé sur ton PC. Télécharge AETHRYON à nouveau.")}</p>
    </>);
  }

  if (ecran === "accueil") {
    const changer = () => void pont?.choisirDossier().then((d) => d && setOpts({ ...opts, dossierMedias: d })).catch(rater);
    const premiere = init.detection.principale;
    return page("neutre", <>
      <Bouton variante="or" grand bloc data-focus="" onClick={() => lancer("installer")}>Installer</Bouton>
      <div className="petite-lignes">
        <button type="button" className="petite-ligne" aria-label={`Changer le dossier de tes fichiers : ${dossierAmical(opts.dossierMedias)}`} onClick={changer}>
          <Icone nom="dossier" /><span className="coupe">{typo(dossierAmical(opts.dossierMedias))}</span><Icone nom="crayon" />
        </button>
        <Option icone="pc" libelle="Ouvrir avec Windows" actif={opts.demarrageAuto} onChange={(demarrageAuto) => setOpts({ ...opts, demarrageAuto })} />
        {premiere && premiere.compatible !== false && <div className="petite-ligne"><Icone nom="coche" /><span>Avec le panneau Premiere Pro</span></div>}
      </div>
      {souci && <p className="petite-detail err" role="alert">{typo(souci)}</p>}
    </>);
  }

  if (ecran === "maintenance") {
    return page("contente", <>
      <h1 className="t2">{typo(`Version ${init.detection.installation?.version ?? ""}`)}</h1>
      <div className="petite-boutons petite-boutons--pile">
        {init.actions.map((a, i) => (
          <Bouton key={a} bloc variante={i === 0 ? "or" : a === "desinstaller" ? "nu" : undefined} onClick={() => (a === "desinstaller" ? setEcran("confirmer") : lancer(a))}>{ACTIONS[a]}</Bouton>
        ))}
      </div>
    </>);
  }

  if (ecran === "confirmer") {
    return page("triste", <>
      <h1 className="t2">{typo("Désinstaller ?")}</h1>
      <div className="petite-lignes">
        <Option icone="video" libelle={`Effacer aussi tes fichiers${medias?.[0] ? ` (${pluriel(medias[0], "fichier", "fichiers")}, ${taille(medias[1])})` : ""}`} actif={effacerMedias} onChange={setEffacerMedias} />
        <Option icone="applis" libelle="Effacer aussi l'extension" actif={effacerExtension} onChange={setEffacerExtension} />
      </div>
      <div className="petite-boutons petite-boutons--pile">
        <Bouton variante="danger" bloc onClick={() => pont && suivi("desinstaller", () => pont.desinstaller(!effacerMedias, !effacerExtension))}>Désinstaller</Bouton>
        <Bouton variante="nu" bloc onClick={() => (init.demande === "desinstaller" ? fermer() : setEcran("maintenance"))}>Annuler</Bouton>
      </div>
    </>);
  }

  // Opération en cours, réussie ou échouée.
  const t = TITRES[operation];
  if (!av?.termine) {
    const etape = av?.etapes[av.courante], sous = etape?.sous[etape.sous.length - 1];
    return page(operation === "desinstaller" ? "neutre" : "contente", <>
      <Avancee titre={t.cours} p={av ? part(av) : null} detail={sous?.libelle ?? etape?.titre ?? "Un instant"} />
      {arret && (
        <Dialogue titre={typo("Arrêter ?")} onFermer={() => setArret(false)}
          pied={<><Bouton variante="nu" onClick={() => { setArret(false); void pont?.annuler(); }}>Arrêter</Bouton><Bouton variante="or" data-focus="" onClick={() => setArret(false)}>Continuer</Bouton></>}>
          <p className="c2">{typo("Tout sera remis comme avant.")}</p>
        </Dialogue>
      )}
    </>, operation !== "desinstaller");
  }
  if (av.succes) {
    const ouverture = !!av.resultat?.exeDesktop;
    return page(operation === "desinstaller" ? "endormie" : "joie", <>
      <Avancee titre={t.fini} p={1} detail={ouverture ? "AETHRYON s'ouvre" : ""} />
      {av.resultat?.avertissements.map((a) => <p key={a} className="petite-detail c3">{typo(a)}</p>)}
      {(!ouverture || tarde) && <Bouton onClick={() => (ouverture ? ouvrir("aethryon") : fermer())}>{ouverture ? "Ouvrir AETHRYON" : "Fermer"}</Bouton>}
      {souci && <p className="petite-detail err" role="alert">{typo(souci)}</p>}
    </>);
  }
  const intact = !av.retourArriere.some((r) => r.startsWith("ÉCHEC"));
  return page("perplexe", <>
    <h1 className="t2">{av.annule ? "Arrêté" : t.rate}</h1>
    <p className="petite-detail c2" role="alert" title={av.erreur ?? undefined}>{typo(souci ?? av.erreur ?? "")}</p>
    {operation !== "desinstaller" && <p className="petite-detail c3">{intact ? "Tout a été remis comme avant." : "Une partie n'a pas pu être remise comme avant."}</p>}
    {operation !== "desinstaller" && <Bouton variante="or" bloc onClick={() => lancer(operation)}>Réessayer</Bouton>}
    <span className="petite-liens">
      {init.mode === "maintenance" && operation !== "desinstaller" && <button type="button" className="lien" onClick={() => ouvrir("aethryon")}>Ouvrir AETHRYON</button>}
      <button type="button" className="lien" onClick={() => ouvrir("journal")}>Voir le journal</button>
    </span>
  </>);
}
