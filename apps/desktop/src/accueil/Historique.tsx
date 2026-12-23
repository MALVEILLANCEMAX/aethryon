// Les conversions : en cours devant, puis les plus récentes. Une ligne par lien, une action principale par ligne.
import { memo, useEffect, useRef, useState } from "react";
import { DialogueDossier } from "../coque/Dossier";
import { api, messageErreur, urlMiniatureTransfert } from "../lib/api";
import { serveurPeutAider, type Ligne } from "../lib/conversions";
import { useCompte } from "../lib/compte";
import { flux, socleDisponible } from "../lib/fluxVue";
import { duree, quand, taille, typo } from "../lib/format";
import { copier, useMagasin } from "../lib/magasin";
import type { Media } from "../lib/types";
import { Icone } from "../pixel/Icone";
import { Dialogue, Menu, useToast, type ElementMenu } from "../pixel/superpositions";
import { Traces } from "../pixel/Traces";
import { Bouton, BoutonIcone, Jauge } from "../pixel/ui";

const SEUIL_GLISSER = 6;

function Vignette({ l, racine }: { l: Ligne; racine: string }) {
  const [rate, setRate] = useState(false);
  const url = rate ? null : urlMiniatureTransfert(racine, l.t);
  return (
    <span className="vignette">
      {url ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setRate(true)} />
        : <Icone nom={l.etat === "erreur" ? "alerte" : l.format === "MP3" ? "audio" : "video"} points="var(--u)" />}
      {l.t.duree != null && l.t.duree > 0 && <span className="vignette-duree t1">{duree(l.t.duree)}</span>}
    </span>
  );
}

type Action = "ouvrir" | "explorateur" | "apercu" | "premiere" | "lien" | "retirer" | "recommencer" | "serveur" | "dossier" | "annuler" | "pause" | "reprendre";

const Rangee = memo(function Rangee({ l, racine, media, pilotable, premiere, agir }: {
  l: Ligne; racine: string; media: Media | null; pilotable: boolean; premiere: boolean; agir: (a: Action, l: Ligne) => void;
}) {
  const [menu, setMenu] = useState<{ ancre: HTMLElement; point?: { x: number; y: number } } | null>(null);
  const depart = useRef<{ x: number; y: number } | null>(null);
  const { t } = l;
  const elements: ElementMenu[] = [];
  if (l.etat === "pret") {
    elements.push({ id: "ouvrir", libelle: "Ouvrir", icone: "lecture" }, { id: "explorateur", libelle: "Voir dans le dossier", icone: "dossier" });
    if (media) elements.push({ id: "apercu", libelle: "Aperçu", icone: "recherche" });
    if (media && premiere) elements.push({ id: "premiere", libelle: "Envoyer dans Premiere Pro", icone: "externe" });
  }
  if (t.lien) elements.push({ id: "lien", libelle: "Copier le lien", icone: "lien", separateurAvant: elements.length > 0 });
  if (t.lien && l.etat !== "cours") elements.push({ id: "recommencer", libelle: "Convertir à nouveau", icone: "relancer" });
  if (l.etat !== "cours") elements.push({ id: "retirer", libelle: "Retirer de la liste", icone: "croix", separateurAvant: true });
  const glissable = l.etat === "pret" && !!media && socleDisponible();

  return (
    <li className="rang" data-etat={l.etat} data-transfert={t.id} data-glissable={glissable ? "" : undefined}
      onContextMenu={(e) => { e.preventDefault(); if (elements.length) setMenu({ ancre: e.currentTarget, point: { x: e.clientX, y: e.clientY } }); }}
      onDoubleClick={(e) => { if (l.etat === "pret" && !(e.target as Element).closest("button")) agir("ouvrir", l); }}
      onPointerDown={(e) => { if (glissable && e.button === 0 && !(e.target as Element).closest("button")) depart.current = { x: e.clientX, y: e.clientY }; }}
      onPointerMove={(e) => {
        const d = depart.current;
        if (!d || !(e.buttons & 1) || Math.hypot(e.clientX - d.x, e.clientY - d.y) < SEUIL_GLISSER) return;
        depart.current = null;
        void flux.glisserMedias([media!.id]);
      }}
      onPointerUp={() => { depart.current = null; }}>
      <Vignette l={l} racine={racine} />
      <span className="rang-nom">
        <b className="coupe" title={l.titre}>{typo(l.titre)}</b>
        {l.etat === "erreur" ? <span className="err rang-raison">{l.detail}</span>
          : <span className="rang-site c2">{l.site && <span>{l.site}</span>}{l.format && <span>{l.format}</span>}{l.etat === "pret" && t.taille ? <span>{taille(t.taille)}</span> : null}{l.etat === "pret" && l.detail && <span className="coupe" title={l.detail}>{l.detail}</span>}</span>}
      </span>
      {l.etat === "cours" && (
        <>
          <span className="rang-avance" aria-live="off"><Jauge p={l.fraction} n={18} libelle={l.titre} /><span className="c2 rang-mesure"><span>{l.detail}</span>{l.debit && <span>{l.debit}</span>}</span></span>
          <span className="rang-actions">
            {pilotable && t.moteur === "serveur" && t.recus != null && <BoutonIcone nom={t.pause ? "lecture" : "pause"} libelle={t.pause ? "Reprendre" : "Mettre en pause"} variante="nu" onClick={() => agir(t.pause ? "reprendre" : "pause", l)} />}
            {pilotable && <BoutonIcone nom="croix" libelle="Annuler" variante="nu" onClick={() => agir("annuler", l)} />}
          </span>
        </>
      )}
      {l.etat === "pret" && (
        <>
          <span className="rang-date c2">{typo(quand(t.creeLe ?? t.majLe))}</span>
          <span className="rang-actions">
            <BoutonIcone nom="lecture" libelle="Ouvrir" onClick={() => agir("ouvrir", l)} />
            <BoutonIcone nom="dossier" libelle="Voir dans le dossier" variante="nu" onClick={() => agir("explorateur", l)} />
            <BoutonIcone nom="points" libelle="Plus" variante="nu" aria-haspopup="menu" onClick={(e) => setMenu({ ancre: e.currentTarget })} />
          </span>
        </>
      )}
      {l.etat === "erreur" && (
        <span className="rang-actions">
          {serveurPeutAider(l) && <Bouton icone="serveur" onClick={() => agir("serveur", l)}>Passer par le serveur</Bouton>}
          {t.code === "dossier" && <Bouton icone="dossier" onClick={() => agir("dossier", l)}>Changer de dossier</Bouton>}
          {t.lien && <Bouton icone="relancer" onClick={() => agir("recommencer", l)}>Réessayer</Bouton>}
          <BoutonIcone nom="croix" libelle="Retirer de la liste" variante="nu" onClick={() => agir("retirer", l)} />
        </span>
      )}
      {menu && <Menu {...menu} libelle={l.titre} elements={elements} onChoisir={(id) => agir(id as Action, l)} onFermer={() => setMenu(null)} />}
    </li>
  );
}, (a, b) => a.media === b.media && a.pilotable === b.pilotable && a.premiere === b.premiere && a.racine === b.racine && JSON.stringify(a.l) === JSON.stringify(b.l));

export function Historique({ liste }: { liste: Ligne[] }) {
  const { inst, rafraichir, ouvrirApercu, importer } = useMagasin();
  const compte = useCompte();
  const toast = useToast();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [effacer, setEffacer] = useState(false);
  /** Aucun dossier n'a accepté ce fichier : en choisir un relance la conversion. */
  const [aRanger, setARanger] = useState<Ligne | null>(null);
  const parChemin = new Map(inst.index.medias.map((m) => [m.chemin, m]));
  const media = (l: Ligne) => (l.t.chemin ? parChemin.get(l.t.chemin) ?? null : null);
  const pilotables = new Set(inst.transfertsPilotables);
  const finies = liste.some((l) => l.etat !== "cours");

  const agir = async (a: Action, l: Ligne) => {
    const { t } = l;
    try {
      if (a === "ouvrir" || a === "explorateur") await api.transfertOuvrir(t.id, a);
      else if (a === "annuler" || a === "pause" || a === "reprendre") await api.transfertPiloter(t.id, a);
      else if (a === "retirer") await api.historiqueRetirer(t.id);
      else if (a === "dossier") setARanger(l);
      else if (a === "apercu") ouvrirApercu(media(l)?.id ?? null);
      else if (a === "premiere") { const m = media(l); if (m) await importer([m.id]); }
      else if (a === "lien") { if (await copier(t.lien!)) toast({ etat: "ok", titre: "Lien copié" }); }
      else {
        if (a === "serveur" && !compte?.relie) {
          toast({ etat: "info", titre: "Il faut un compte", texte: "Le serveur d'AETHRYON est réservé aux comptes reliés.", action: { libelle: "Relier mon compte", faire: () => window.dispatchEvent(new Event("aethryon:profil")) } });
          return;
        }
        await api.convertirLien(t.lien!, t.format === "mp3" ? "mp3" : "mp4", a === "serveur" || t.moteur === "serveur" ? "serveur" : "auto");
        // La nouvelle demande remplace la ligne en erreur ; un fichier déjà prêt garde la sienne.
        if (l.etat === "erreur") await api.historiqueRetirer(t.id);
      }
      rafraichir();
    } catch (e) { toast({ etat: "erreur", titre: a === "ouvrir" || a === "explorateur" ? "Fichier introuvable" : "Action impossible", texte: messageErreur(e) }); }
  };
  // Les rangées sont gardées d'un rendu à l'autre (jusqu'à 200) : l'action lue est toujours la dernière.
  const dernier = useRef(agir);
  useEffect(() => { dernier.current = agir; });
  const [stable] = useState(() => (a: Action, l: Ligne) => void dernier.current(a, l));

  return (
    <section className="conversions" aria-labelledby="titre-conversions">
      <div className="entete">
        <h1 className="t2" id="titre-conversions">Conversions</h1>
        {liste.length > 0 && <BoutonIcone nom="points" libelle="Plus" variante="nu" aria-haspopup="menu" onClick={(e) => setMenu(e.currentTarget)} />}
      </div>
      {liste.length === 0
        ? <div className="vide vide--traces"><Traces /><p className="c2">{typo("Rien encore. Colle un lien, la chouette va le chercher.")}</p></div>
        : <ul className="rangs">{liste.map((l) => <Rangee key={l.t.id} l={l} racine={inst.racine} media={media(l)} pilotable={pilotables.has(l.t.id)} premiere={inst.liaison.connecte} agir={stable} />)}</ul>}
      {menu && (
        <Menu ancre={menu} libelle="Conversions" onFermer={() => setMenu(null)}
          elements={[{ id: "dossier", libelle: "Ouvrir le dossier", icone: "dossier" }, { id: "effacer", libelle: "Effacer l'historique", icone: "poubelle", danger: true, separateurAvant: true, desactive: !finies, raison: "Rien à effacer" }]}
          onChoisir={(id) => { if (id === "effacer") setEffacer(true); else api.ouvrirDossier("medias").catch((e) => toast({ etat: "erreur", titre: "Dossier introuvable", texte: messageErreur(e) })); }} />
      )}
      {aRanger && <DialogueDossier onFermer={() => setARanger(null)} onChoisi={() => stable("recommencer", aRanger)} />}
      {effacer && (
        <Dialogue titre={typo("Effacer l'historique ?")} onFermer={() => setEffacer(false)}
          pied={<><Bouton variante="nu" onClick={() => setEffacer(false)}>Annuler</Bouton><Bouton variante="danger" icone="poubelle" data-focus="" onClick={() => { setEffacer(false); api.historiqueEffacer().then(rafraichir).catch((e) => toast({ etat: "erreur", titre: "Historique non effacé", texte: messageErreur(e) })); }}>Effacer</Bouton></>}>
          <p className="c2">{typo("Tes fichiers restent dans leur dossier : seule la liste est vidée.")}</p>
        </Dialogue>
      )}
    </section>
  );
}
