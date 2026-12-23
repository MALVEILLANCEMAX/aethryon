// Réglages : l'essentiel sur un écran. Le reste (maintenance, dossiers suivis, licences) est replié sous « Avancé ».
import { useEffect, useState, type ReactNode } from "react";
import { DialogueDossier } from "../coque/Dossier";
import { api, messageErreur } from "../lib/api";
import { dossierAmical, quand, typo } from "../lib/format";
import { LICENCES } from "../lib/licences";
import { useMaj, useMoteur, useProfil } from "../lib/local";
import { useMagasin } from "../lib/magasin";
import { useRelance } from "../lib/relance";
import type { Chutier } from "../lib/types";
import type { NomGlyphe } from "../pixel/grilles";
import { Icone } from "../pixel/Icone";
import { choisirNoel, enSaison, useNoel } from "../pixel/noel";
import { Dialogue, Selecteur, useToast } from "../pixel/superpositions";
import { choisirTheme, useCalme, useTheme } from "../pixel/theme";
import { Bouton, BoutonIcone, Choix, Interrupteur, Portrait } from "../pixel/ui";

const CHUTIERS = [{ id: "aethryon", libelle: "Chutier AETHRYON" }, { id: "selection", libelle: "Chutier choisi" }, { id: "racine", libelle: "Racine du projet" }] as const;

function Reglage({ icone, titre, detail, children }: { icone: NomGlyphe; titre: string; detail?: ReactNode; children: ReactNode }) {
  return <div className="reglage"><Icone nom={icone} /><span className="grow reglage-nom"><b>{typo(titre)}</b>{detail && <small className="c2">{detail}</small>}</span>{children}</div>;
}

function Licences({ onFermer }: { onFermer: () => void }) {
  const [textes, setTextes] = useState<readonly (readonly [string, string])[]>([]);
  useEffect(() => { void import("../lib/licencesPolices").then((m) => setTextes(m.TEXTES)).catch(() => {}); }, []);
  return (
    <Dialogue titre="Licences" large onFermer={onFermer} pied={<Bouton onClick={onFermer}>Fermer</Bouton>}>
      <dl className="licences">{LICENCES.map(([n, l]) => <div key={n}><dt>{n}</dt><dd className="c2">{typo(l)}</dd></div>)}</dl>
      {textes.map(([n, t]) => <details key={n} className="licence"><summary>{typo(`Texte complet : ${n}`)}</summary><pre>{t}</pre></details>)}
    </Dialogue>
  );
}

function Avance() {
  const { inst, rafraichir, modifierConfig } = useMagasin();
  const toast = useToast();
  const moteur = useMoteur();
  const maj = useMaj();
  const { demander } = useRelance();
  const [licences, setLicences] = useState(false);
  const [retrait, setRetrait] = useState(false);
  const c = inst.config;
  const suivis = c.dossiersSurveilles.filter((d) => d.toLowerCase() !== c.dossierMedias.toLowerCase());
  const tenter = (f: () => Promise<unknown>, titre: string) => f().catch((e) => toast({ etat: "erreur", titre, texte: messageErreur(e) }));
  const cherche = maj?.phase === "recherche";
  const detailMoteur = !moteur ? "" : moteur.etat === "pret" ? `yt-dlp ${moteur.versions?.ytdlp ?? ""}${moteur.verifieLe ? `, vérifié ${quand(moteur.verifieLe).toLowerCase()}` : ""}` : moteur.etat === "installation" ? "Installation en cours" : moteur.message ?? "Pas encore installé";
  return (
    <div className="reglages-groupe">
      <Reglage icone="maj" titre={`AETHRYON ${inst.version}`} detail={maj?.phase === "a-jour" ? "À jour" : maj?.phase === "disponible" ? typo(`La ${maj.version} est prête`) : maj?.phase === "erreur" ? typo(maj.message ?? "Recherche impossible") : cherche ? "Recherche" : undefined}>
        {maj?.phase === "disponible" ? <Bouton variante="or" onClick={() => demander({ nom: "Mise à jour", faire: api.majInstaller })}>Mettre à jour</Bouton> : <Bouton disabled={cherche} onClick={() => void tenter(api.majRechercher, "Recherche impossible")}>Rechercher</Bouton>}
      </Reglage>
      <Reglage icone="pc" titre="Moteur de conversion" detail={typo(detailMoteur)}>
        <Bouton disabled={moteur?.etat === "installation" || moteur?.etat === "incompatible"} onClick={() => void tenter(api.moteurInstaller, "Moteur non vérifié")}>Vérifier</Bouton>
      </Reglage>
      <Reglage icone="externe" titre="Dans Premiere Pro" detail="Où tes fichiers arrivent">
        <Selecteur<Chutier> libelle="Où tes fichiers arrivent" valeur={c.chutierParDefaut} onChange={(v) => void modifierConfig({ chutierParDefaut: v })} options={CHUTIERS} />
      </Reglage>
      {suivis.map((d) => (
        <Reglage key={d} icone="dossier" titre={dossierAmical(d)} detail="Dossier suivi dans Médias">
          <BoutonIcone nom="croix" libelle="Ne plus suivre" variante="nu" onClick={() => void tenter(() => api.dossierRetirer(d).then(rafraichir), "Dossier non retiré")} />
        </Reglage>
      ))}
      <Reglage icone="alerte" titre="Un souci ?" detail="Le rapport reste sur ton PC : tu l'envoies si tu veux">
        <Bouton variante="nu" onClick={() => void tenter(() => api.ouvrirDossier("journaux"), "Dossier introuvable")}>Journaux</Bouton>
        <Bouton onClick={() => void tenter(async () => { const f = await api.rapportExporter(); if (f) toast({ etat: "ok", titre: "Rapport enregistré", texte: f }); }, "Rapport non enregistré")}>Rapport</Bouton>
      </Reglage>
      <Reglage icone="relancer" titre="Réparer AETHRYON" detail="Tes fichiers et tes réglages restent"><Bouton onClick={() => demander({ nom: "Réparation", faire: api.reparerAvecSetup })}>Réparer</Bouton></Reglage>
      <Reglage icone="points" titre="Licences"><Bouton variante="nu" onClick={() => setLicences(true)}>Lire</Bouton></Reglage>
      <Reglage icone="poubelle" titre="Désinstaller AETHRYON" detail="Tes fichiers restent dans leur dossier"><Bouton variante="danger" onClick={() => setRetrait(true)}>Désinstaller</Bouton></Reglage>
      {licences && <Licences onFermer={() => setLicences(false)} />}
      {retrait && (
        <Dialogue titre={typo("Désinstaller AETHRYON ?")} onFermer={() => setRetrait(false)}
          pied={<><Bouton variante="nu" onClick={() => setRetrait(false)}>Annuler</Bouton><Bouton variante="danger" onClick={() => { setRetrait(false); void tenter(api.lancerDesinstalleur, "Désinstallation impossible"); }}>Désinstaller</Bouton></>}>
          <p className="c2">{typo("L'application et le panneau Premiere quittent ce PC. Tes vidéos et tes sons restent où ils sont.")}</p>
        </Dialogue>
      )}
    </div>
  );
}

export function Reglages() {
  const { inst, modifierConfig } = useMagasin();
  const profil = useProfil();
  const theme = useTheme();
  const noel = useNoel();
  const calme = useCalme();
  const maj = useMaj();
  const [dossier, setDossier] = useState(false);
  const [avance, setAvance] = useState(false);
  const c = inst.config;
  const avis = c.notifications.mediaPret || c.notifications.importReussi || c.notifications.erreurs;
  return (
    <div className="colonne reglages">
      <h1 className="cache">Réglages</h1>
      <button type="button" className="reglages-toi" onClick={() => window.dispatchEvent(new Event("aethryon:profil"))}>
        <Portrait image={profil.image} cote={64} points="var(--u)" />
        <span className="grow"><b className="t2">{typo(profil.nom || "Ton profil")}</b><small className="c2">Photo, nom et compte</small></span>
        <Icone nom="droite" />
      </button>
      <div className="reglages-groupe">
        <Reglage icone="dossier" titre="Tes fichiers vont dans" detail={typo(dossierAmical(c.dossierMedias))}><Bouton onClick={() => setDossier(true)}>Changer</Bouton></Reglage>
        <Reglage icone={theme === "jour" ? "soleil" : "lune"} titre="Couleurs"><Choix valeur={theme} libelle="Couleurs" onChange={choisirTheme} options={[{ id: "nuit", libelle: "Nuit", icone: "lune" }, { id: "jour", libelle: "Jour", icone: "soleil" }]} /></Reglage>
        {enSaison() && <Reglage icone="flocon" titre="Décor de Noël" detail={typo("Il s'en va tout seul le 7 janvier")}><Interrupteur libelle="Décor de Noël" actif={noel} onChange={choisirNoel} /></Reglage>}
        <Reglage icone="bouger" titre="Animations"><Interrupteur libelle="Animations" actif={!calme} onChange={(v) => void modifierConfig({ reduireAnimations: v ? "non" : "oui" })} /></Reglage>
        <Reglage icone="demarrage" titre="Ouvrir avec Windows"><Interrupteur libelle="Ouvrir avec Windows" actif={c.demarrageAuto} onChange={(v) => void modifierConfig({ demarrageAuto: v })} /></Reglage>
        <Reglage icone="cloche" titre="Me prévenir quand c'est prêt"><Interrupteur libelle="Me prévenir quand c'est prêt" actif={avis} onChange={(v) => void modifierConfig({ notifications: { mediaPret: v, importReussi: v, erreurs: v } })} /></Reglage>
      </div>
      <button type="button" className="reglages-plus" aria-expanded={avance} onClick={() => setAvance((x) => !x)}><Icone nom={avance ? "bas" : "droite"} points="var(--p)" /><span className="t2">Avancé</span>{!avance && <span className="c3">{typo(`Version ${inst.version}${maj?.phase === "a-jour" ? ", à jour" : ""}`)}</span>}</button>
      {avance && <Avance />}
      {dossier && <DialogueDossier onFermer={() => setDossier(false)} />}
    </div>
  );
}
