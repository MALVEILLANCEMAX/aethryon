// Pont vers le cœur Rust (commandes Tauri). Les médias sont toujours désignés par leur identifiant d'index :
// l'interface ne transmet jamais un chemin à ouvrir. Dans les essais Playwright, `window.__TAURI_INTERNALS__` est
// remplacé par une maquette (e2e/maquette-tauri.js) : aucun appel n'est alors « réel », ce que les captures disent.
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AAnalyser, Config, DossierPropose, EtatCompte, EtatMaj, EtatMoteur, Instantane, Media, Profil, ResultatEnvoi, Transfert,
} from "./types";

export const api = {
  etat: () => invoke<Instantane>("etat"),
  /** Transferts seuls (relus souvent pendant une conversion). */
  transferts: () => invoke<Pick<Instantane, "transferts" | "transfertsPilotables">>("transferts_etat"),
  fenetrePrete: () => invoke<void>("fenetre_prete"),
  fenetre: (action: "reduire" | "agrandir" | "fermer") => invoke<void>("fenetre", { action }),
  configModifier: (modif: Record<string, unknown>) => invoke<Config>("config_modifier", { modif }),
  choisirDossier: (titre: string) => invoke<string | null>("choisir_dossier", { titre }),
  choisirFichiers: () => invoke<string[]>("choisir_fichiers"),
  mediaAction: (id: string, action: "ouvrir" | "explorateur") => invoke<void>("media_action", { id, action }),
  importer: (ids: string[], chutier?: string) => invoke<string>("importer", { ids, chutier: chutier ?? null }),
  aAnalyser: (max: number) => invoke<AAnalyser[]>("a_analyser", { max }),
  analyseEnregistrer: (id: string, analyse: { duree?: number | null; largeur?: number | null; hauteur?: number | null; echec?: boolean }, jpeg: string | null) =>
    invoke<void>("analyse_enregistrer", { id, analyse, jpeg }),
  ajouterFichiers: (chemins: string[]) => invoke<string[]>("ajouter_fichiers", { chemins }),
  dossierAjouter: (chemin: string) => invoke<void>("dossier_ajouter", { chemin }),
  dossierRetirer: (chemin: string) => invoke<void>("dossier_retirer", { chemin }),
  /** Nocturne : annuler une conversion de CE Desktop, ou mettre en pause / reprendre la réception de son fichier. */
  transfertPiloter: (id: string, action: "pause" | "reprendre" | "annuler") => invoke<void>("transfert_piloter", { id, action }),
  /** Ouvre le fichier d'une conversion finie, ou son dossier (le cœur lit le chemin dans sa propre liste). */
  transfertOuvrir: (id: string, action: "ouvrir" | "explorateur") => invoke<void>("transfert_ouvrir", { id, action }),
  redetecter: () => invoke<void>("redetecter"),
  ouvrirPremiere: () => invoke<void>("ouvrir_premiere"),
  /** Setup PUBLIÉ téléchargé et vérifié comme pour « Mettre à jour », lancé sur « Réparer » ; le Desktop se ferme. */
  reparerAvecSetup: () => invoke<void>("reparer_avec_setup"),
  ouvrirDossier: (quoi: "journaux" | "medias" | "racine") => invoke<void>("ouvrir_dossier", { quoi }),
  rapportExporter: () => invoke<string | null>("rapport_exporter"),
  lancerDesinstalleur: () => invoke<void>("lancer_desinstalleur"),
  // Compte relié (la clé reste dans le cœur Rust) et AETHRYON Cloud.
  compteEtat: () => invoke<EtatCompte>("compte_etat"),
  compteRelier: () => invoke<EtatCompte>("compte_relier"),
  compteAnnuler: () => invoke<EtatCompte>("compte_annuler"),
  compteDeconnecter: () => invoke<EtatCompte>("compte_deconnecter"),
  /** Convertir un lien. `auto` : sur ce PC (sans compte ni limite ; attend la fin de sa préparation) ; `serveur` : par
   *  aethryon.fr (compte et quotas), seulement quand l'utilisateur le demande. */
  convertirLien: (url: string, format: "mp4" | "mp3", par: "auto" | "pc" | "serveur" = "auto") => invoke<Transfert>("convertir_lien", { url, format, par }),
  historiqueRetirer: (id: string) => invoke<void>("historique_retirer", { id }),
  historiqueEffacer: () => invoke<number>("historique_effacer"),
  moteurEtat: () => invoke<EtatMoteur>("moteur_etat"),
  moteurInstaller: () => invoke<void>("moteur_installer"),
  majEtat: () => invoke<EtatMaj>("maj_etat"),
  majRechercher: () => invoke<EtatMaj>("maj_rechercher"),
  majInstaller: () => invoke<void>("maj_installer"),
  profil: () => invoke<Profil>("profil_etat"),
  /** `image` : PNG de 256 × 256 en `data:` ; `null` : inchangée. */
  profilEnregistrer: (nom: string | null, image: string | null) => invoke<Profil>("profil_enregistrer", { nom, image }),
  profilImageRetirer: () => invoke<Profil>("profil_image_retirer"),
  dossiersProposes: () => invoke<DossierPropose[]>("dossiers_proposes"),
  /** Texte du presse-papiers, lu seulement au clic sur « Coller ». */
  pressePapiers: () => invoke<string>("presse_papiers"),
  /** Page du site, d'une liste figée dans le cœur. */
  ouvrirSite: (page: "extension" | "aide" | "compte") => invoke<void>("ouvrir_site", { page }),
};

export const evenements = {
  changement: (f: (quoi: string) => void): Promise<UnlistenFn> => listen<string>("changement", (e) => f(e.payload)),
  resultatCommande: (f: (r: ResultatEnvoi) => void) => listen<ResultatEnvoi>("resultat-commande", (e) => f(e.payload)),
  naviguer: (f: (s: string) => void) => listen<string>("naviguer", (e) => f(e.payload)),
  compte: (f: (e: EtatCompte) => void) => listen<EtatCompte>("compte", (e) => f(e.payload)),
  moteur: (f: (e: EtatMoteur) => void) => listen<EtatMoteur>("moteur", (e) => f(e.payload)),
  maj: (f: (e: EtatMaj) => void) => listen<EtatMaj>("maj", (e) => f(e.payload)),
};

/** Séparateur du système (Windows : « \ »), déduit de la racine fournie par le cœur. */
export function separateur(racine: string): string {
  return racine.includes("\\") ? "\\" : "/";
}

/** Adresse `asset:` d'un fichier local servi au WebView2 (portée limitée par le cœur aux dossiers surveillés). */
export function urlFichier(chemin: string): string {
  return convertFileSrc(chemin);
}

/** Miniature d'un média (`R\bibliotheque\miniatures\<id>.jpg`), avec la date de modification pour invalider le cache. */
export function urlMiniature(racine: string, m: Media): string | null {
  // Média d'AETHRYON Index sans miniature de la bibliothèque : celle de l'index (chemin absolu, portée asset: du cœur).
  if (!m.miniature) return m.indexe?.miniatureUrl ?? null;
  const s = separateur(racine);
  return convertFileSrc(`${racine}${s}bibliotheque${s}${m.miniature.replace(/\//g, s)}`) + `?v=${encodeURIComponent(m.modifieLe)}`;
}

/** Miniature d'une conversion (`R\transferts\<id>.jpg`). */
export function urlMiniatureTransfert(racine: string, t: Transfert): string | null {
  if (!t.miniature || /[\\/]/.test(t.miniature)) return null;
  const s = separateur(racine);
  return convertFileSrc(`${racine}${s}transferts${s}${t.miniature}`);
}

/** Message lisible d'une erreur renvoyée par une commande. */
export function messageErreur(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return "Opération impossible.";
}
