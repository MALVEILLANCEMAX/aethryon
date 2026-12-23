// Applis : ce qu'AETHRYON installe et relie. Trois lignes, un seul bouton chacune ; le reste est sous « ⋯ ».
import { useEffect, useState, type ReactNode } from "react";
import { api, messageErreur } from "../lib/api";
import { typo } from "../lib/format";
import { liaison } from "../lib/liaison";
import { useMagasin } from "../lib/magasin";
import { useRelance } from "../lib/relance";
import type { NomProduit } from "../pixel/grilles";
import { IconeProduit } from "../pixel/Icone";
import { Dialogue, Menu, useToast, type ElementMenu } from "../pixel/superpositions";
import { Bouton, BoutonIcone, Interrupteur, Jauge } from "../pixel/ui";
import * as sc from "../smartcut/smartcut";

type Ton = "ok" | "attente" | "souci" | "";

function Ligne({ produit, nom, phrase, etat, ton, bouton, plus, onPlus, children }: {
  produit: NomProduit; nom: string; phrase: string; etat: string; ton: Ton; bouton?: ReactNode; plus?: ElementMenu[]; onPlus?: (id: string) => void; children?: ReactNode;
}) {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  return (
    <section className="appli" data-appli={produit} aria-labelledby={`appli-${produit}`}>
      <span className="appli-image"><IconeProduit nom={produit} points="calc(2 * var(--i))" /></span>
      <div className="appli-corps">
        <h2 className="t2" id={`appli-${produit}`}>{typo(nom)}</h2>
        <p className="c2">{typo(phrase)}</p>
        <p className="appli-etat" data-ton={ton}>{typo(etat)}</p>
        {children}
      </div>
      <div className="appli-actions">
        {bouton}
        {!!plus?.length && <BoutonIcone nom="points" libelle="Plus" variante="nu" aria-haspopup="menu" onClick={(e) => setMenu(e.currentTarget)} />}
      </div>
      {menu && plus && <Menu ancre={menu} libelle={nom} elements={plus} onChoisir={(id) => onPlus?.(id)} onFermer={() => setMenu(null)} />}
    </section>
  );
}

function SmartCut() {
  const { inst } = useMagasin();
  const s = sc.useSmartCut();
  const toast = useToast();
  const [retirer, setRetirer] = useState(false);
  const [toutRetirer, setToutRetirer] = useState(false);
  const [, battre] = useState(0);
  useEffect(() => { void sc.charger().then(() => sc.rechercher()); }, []);
  const enCours = s.operation !== null;
  useEffect(() => { if (!enCours) return; const t = window.setInterval(() => battre((n) => n + 1), 1000); return () => window.clearInterval(t); }, [enCours]);
  // La fin de l'opération est dite par un avis, même si la page a changé entre-temps.
  useEffect(() => {
    if (!s.message) return;
    const { ton, titre, texte, journal } = s.message;
    toast({ etat: ton === "ok" ? "ok" : ton === "info" ? "info" : "erreur", titre, texte, action: journal ? { libelle: "Voir le journal", faire: () => void sc.ouvrir("journal") } : undefined });
    sc.effacerMessage();
  }, [s.message, toast]);

  const v = sc.vue(s.etat, s.annonce);
  const etat = !s.etat ? "Un instant" : s.etat.statut === "absent" ? (s.erreurAnnonce ? "Pas installé. Le site ne répond pas pour l'instant." : "Pas installé") : s.etat.statut === "incomplet" ? "À réparer"
    : v.action === "mettre-a-jour" ? `Version ${s.etat.version}, la ${s.annonce!.version} est prête` : `Version ${s.etat.version ?? ""}`;
  const d = s.avance ? sc.detailEtape(s.avance, Math.round((Date.now() - (s.debutEtape ?? Date.now())) / 1000)) : null;
  const etape = s.avance && sc.ETAPES.find((e) => sc.etatEtape(s.avance!.etape, e.id) === "en-cours");
  const present = s.etat?.statut === "installe";
  const LIBELLES: Record<sc.Operation, string> = { installer: "Installation", "mettre-a-jour": "Mise à jour", reparer: "Réparation", desinstaller: "Retrait", verifier: "Vérification", essayer: "Essai du moteur" };
  return (
    <Ligne produit="smartcut" nom="SmartCut" phrase="Supprime les silences de ta séquence Premiere Pro." etat={enCours ? LIBELLES[s.operation!] : etat} ton={enCours ? "attente" : v.ton === "error" ? "souci" : present ? (v.action ? "attente" : "ok") : ""}
      bouton={enCours ? (sc.annulable(s.avance) && s.operation !== "desinstaller" && s.operation !== "verifier" ? <Bouton variante="nu" disabled={s.annulation} onClick={() => void sc.annuler()}>Annuler</Bouton> : null)
        : v.action ? <Bouton variante="or" onClick={() => void sc.lancer(v.action!)}>{sc.LIBELLE_ACTION[v.action]}</Bouton>
          : present ? <Bouton icone="externe" disabled={!inst.premiere.principale} onClick={() => void ouvrirPremiere(toast)}>Ouvrir Premiere Pro</Bouton> : null}
      plus={enCours || !s.etat || s.etat.statut === "absent" ? [] : [
        { id: "verifier", libelle: "Vérifier les fichiers", icone: "coche" }, { id: "essayer", libelle: "Essayer le moteur", icone: "lecture" }, { id: "reparer", libelle: "Réparer", icone: "relancer" },
        { id: "travail", libelle: "Ouvrir son dossier", icone: "dossier" }, { id: "retirer", libelle: "Désinstaller", icone: "poubelle", danger: true, separateurAvant: true },
      ]}
      onPlus={(id) => {
        if (id === "verifier") void sc.verifier(); else if (id === "essayer") void sc.essayer(); else if (id === "reparer") void sc.lancer("reparer");
        else if (id === "travail") void sc.ouvrir("travail").catch(() => {}); else if (id === "retirer") setRetirer(true);
      }}>
      {enCours && (
        <div className="appli-avance" role="status">
          <Jauge p={d?.fraction ?? null} n={24} libelle={LIBELLES[s.operation!]} />
          <span className="c2">{typo(s.operation === "verifier" || s.operation === "desinstaller" || !d ? "Un instant" : `${etape?.libelle ?? ""}${d.texte ? ` : ${d.texte.replace(" · ", ", ")}` : ""}`)}</span>
        </div>
      )}
      {retirer && (
        <Dialogue titre={typo("Désinstaller SmartCut ?")} onFermer={() => setRetirer(false)}
          pied={<><Bouton variante="nu" onClick={() => setRetirer(false)}>Annuler</Bouton><Bouton variante="danger" icone="poubelle" onClick={() => { setRetirer(false); void sc.desinstaller(toutRetirer); }}>Désinstaller</Bouton></>}>
          <p className="c2">{typo("Le panneau et son moteur quittent ce PC. Tes projets Premiere ne changent pas.")}</p>
          <div className="reglage reglage--seul"><span>{typo("Effacer aussi ses exports et ses réglages")}</span><Interrupteur actif={toutRetirer} onChange={setToutRetirer} libelle="Effacer aussi ses exports et ses réglages" /></div>
        </Dialogue>
      )}
    </Ligne>
  );
}

const ouvrirPremiere = (toast: ReturnType<typeof useToast>) =>
  api.ouvrirPremiere().then(() => toast({ etat: "info", titre: "Premiere Pro s'ouvre", texte: "Le panneau est dans Fenêtre › Extensions." })).catch((e) => toast({ etat: "erreur", titre: "Premiere Pro ne s'ouvre pas", texte: messageErreur(e) }));

function Premiere() {
  const { inst, rafraichir } = useMagasin();
  const toast = useToast();
  const { demander } = useRelance();
  const [reparer, setReparer] = useState(false);
  const l = liaison(inst);
  const revoir = () => api.redetecter().then(rafraichir).catch((e) => toast({ etat: "erreur", titre: "Recherche impossible", texte: messageErreur(e) }));
  const installer = () => { setReparer(false); demander({ nom: "Installation", faire: api.reparerAvecSetup }); };
  const [etat, ton]: [string, Ton] = l.statut === "connecte" ? [inst.liaison.panneau?.projet ? `Relié à ${inst.liaison.panneau.projet}` : "Relié", "ok"]
    : l.statut === "panneau-ferme" ? ["Installé. Ouvre le panneau dans Fenêtre › Extensions", "ok"]
      : l.statut === "panneau-absent" ? ["Pas installé", ""]
        : l.statut === "incompatible" ? [`Il faut Premiere Pro 25.6 ou plus récent (ici ${l.version ?? "plus ancien"})`, "souci"]
          : ["Premiere Pro n'est pas sur ce PC", ""];
  const present = l.statut === "connecte" || l.statut === "panneau-ferme";
  return (
    <Ligne produit="premiere" nom="Panneau Premiere Pro" phrase="Tes fichiers arrivent dans ton projet en un clic." etat={etat} ton={ton}
      bouton={l.statut === "panneau-ferme" ? <Bouton icone="externe" onClick={() => void ouvrirPremiere(toast)}>Ouvrir Premiere Pro</Bouton>
        : l.statut === "panneau-absent" ? <Bouton variante="or" onClick={() => setReparer(true)}>Installer</Bouton>
          : present ? null : <Bouton icone="relancer" onClick={() => void revoir()}>Chercher encore</Bouton>}
      plus={present ? [{ id: "revoir", libelle: "Chercher Premiere à nouveau", icone: "relancer" }, { id: "reparer", libelle: "Réinstaller le panneau", icone: "bas" }] : []}
      onPlus={(id) => (id === "reparer" ? setReparer(true) : void revoir())}>
      {reparer && (
        <Dialogue titre={typo("Installer le panneau ?")} onFermer={() => setReparer(false)} pied={<><Bouton variante="nu" onClick={() => setReparer(false)}>Annuler</Bouton><Bouton variante="or" data-focus="" onClick={installer}>Installer</Bouton></>}>
          <p className="c2">{typo("AETHRYON se ferme, installe le panneau, puis se rouvre tout seul. Ferme Premiere Pro avant.")}</p>
        </Dialogue>
      )}
    </Ligne>
  );
}

function Extension() {
  const { inst } = useMagasin();
  const toast = useToast();
  const relies = inst.nativeMessaging.filter((n) => n.enregistre).map((n) => n.navigateur);
  return (
    <Ligne produit="extension" nom="Extension du navigateur" phrase="Un bouton sous chaque vidéo, dans ton navigateur." ton=""
      etat={relies.length ? `Pour ${relies.length > 1 ? `${relies.slice(0, -1).join(", ")} et ${relies.at(-1)}` : relies[0]}` : "Pour Chrome, Edge et Brave"}
      bouton={<Bouton icone="externe" onClick={() => void api.ouvrirSite("extension").catch((e) => toast({ etat: "erreur", titre: "Page non ouverte", texte: messageErreur(e) }))}>Installer</Bouton>} />
  );
}

export function Applis() {
  return (
    <div className="colonne applis">
      <h1 className="cache">Applis</h1>
      <SmartCut />
      <Premiere />
      <Extension />
    </div>
  );
}
