// Types partagés avec le cœur Rust (noyau/) et le contrat d'échange v1 (C-CONTRAT-ECHANGES.md).

export type TypeMedia = "video" | "audio" | "image";
export type EtatMedia = "disponible" | "en-cours" | "introuvable" | "erreur";

export interface Media {
  id: string;
  chemin: string;
  nom: string;
  ext: string;
  type: TypeMedia;
  taille: number;
  ajouteLe: string;
  modifieLe: string;
  duree: number | null;
  largeur: number | null;
  hauteur: number | null;
  ips: number | null;
  codecVideo: string | null;
  codecAudio: string | null;
  miniature: string | null;
  etat: EtatMedia;
  erreur?: string;
  premiereCompatible: boolean | null;
  origine: { plateforme: string; titre: string | null };
  /** Nocturne-2 : média lu dans AETHRYON Index (Bibliothèque unifiée) : sources, volume, dossier, état du fichier,
   *  importable par le panneau (dossier surveillé), adresse de sa miniature. Absent : média de l'instantané seul. */
  indexe?: MediaIndexe;
}

export interface MediaIndexe {
  sources: ("index" | "everything" | "bibliotheque")[];
  volume: string | null;
  dossier: string;
  /** Fichier « en ligne seulement » (OneDrive…) : jamais ouvert par AETHRYON. */
  enLigne: boolean;
  etatFichier: "present" | "absent" | "indisponible";
  /** Seulement les médias d'index.json (contrat du panneau) ; un média scanné ailleurs passe par « Surveiller ce dossier ». */
  importable: boolean;
  miniatureUrl: string | null;
  doublons: number;
}

export interface Index {
  schema: number;
  misAJour: string;
  dossiers: { chemin: string; principal: boolean }[];
  medias: Media[];
}

export type Theme = "systeme" | "clair" | "sombre";
export type Animations = "systeme" | "oui" | "non";
export type Chutier = "aethryon" | "selection" | "racine";

export interface Config {
  schema: number;
  dossierMedias: string;
  dossiersSurveilles: string[];
  surveillance: boolean;
  demarrageAuto: boolean;
  notifications: { mediaPret: boolean; importReussi: boolean; erreurs: boolean };
  theme: Theme;
  reduireAnimations: Animations;
  importAuto: boolean;
  chutierParDefaut: Chutier;
  premiere: { ccxInstalle: string | null; installeLe: string | null };
}

export type EtatTransfert = "attente" | "telechargement" | "conversion" | "pret" | "erreur";

export interface Transfert {
  schema: number;
  id: string;
  titre: string | null;
  plateforme: string | null;
  format: string | null;
  etat: EtatTransfert;
  progression: number | null;
  fichierAttendu: string | null;
  chemin: string | null;
  erreur: string | null;
  majLe: string;
  /** 3.8.1 : conversion du Desktop (« Coller un lien ») ou relais de l'extension (« Envoyer vers › Premiere Pro »). */
  origine?: "desktop" | "extension";
  /** 3.8.1 : import dans Premiere Pro demandé par le Desktop, et son résultat réel. */
  premiere?: "demande" | "importe" | "non-connecte" | "sans-projet" | "echec";
  /** 3.8.1 : code stable d'une erreur (non_relie, quota_exceeded…). */
  code?: string;
  /** Nocturne : octets reçus par le Desktop (conversions qu'il télécharge), total annoncé, débit MESURÉ (octets/s). */
  recus?: number;
  total?: number;
  vitesse?: number;
  /** Nocturne : réception du fichier en pause (demandée dans Transferts). */
  pause?: boolean;
  /** 1.5.0-beta.5 : fichier reçu dans un dossier de secours (pourquoi, et où) ; ce n'est pas une erreur. */
  avis?: string;
  /** 3.0 : qui a converti : ce PC (yt-dlp, sans compte ni limite) ou le serveur (compte et quotas). */
  moteur?: "pc" | "serveur";
  /** 3.0 : l'adresse demandée (« Réessayer », « Passer par le serveur »). */
  lien?: string;
  /** 3.0 : durée du média (s), miniature (`R\transferts\<id>.jpg`), taille du fichier (octets), date de la demande. */
  duree?: number;
  miniature?: string;
  taille?: number;
  creeLe?: string;
}

export interface BattementPanneau {
  schema: number;
  version: string | null;
  battement: string;
  premiereVersion: string | null;
  projetOuvert: boolean | null;
  projet: string | null;
  visible: boolean | null;
}

export interface InstallPremiere {
  exe: string;
  dossier: string;
  version: string | null;
  compatible: boolean | null;
  glisser: boolean | null;
  beta: boolean;
  source: string;
}

export interface DetectionPremiere {
  installations: InstallPremiere[];
  principale: InstallPremiere | null;
  cherche: string[];
  enCours: boolean | null;
}

/** Panneau AETHRYON v2 : extension CEP posée par AETHRYON Setup (%APPDATA%\Adobe\CEP\extensions\fr.aethryon.premiere). */
export interface PanneauCep {
  dossier: string;
  /** ExtensionBundleVersion de CSXS/manifest.xml (« 2.0.1 »), null si illisible. */
  version: string | null;
  /** « Panneau AETHRYON 2.0.1 installé ». */
  libelle: string;
}

export interface EtatNavigateur {
  navigateur: string;
  enregistre: boolean;
  message: string | null;
}

export interface ResultatEnvoi {
  nom: string;
  action: string;
  ids: string[];
  ok: boolean;
  message: string;
  le: string;
  /** La commande a expiré (2 minutes sans réponse du panneau). */
  expire?: boolean;
}

export interface ImportFait {
  projet: string | null;
  chutier: string | null;
  le: string | null;
}

export interface Instantane {
  version: string;
  plateforme: string;
  config: Config;
  racine: string;
  index: Index;
  transferts: Transfert[];
  liaison: { connecte: boolean; age: number | null; panneau: BattementPanneau | null };
  imports: { schema: number; imports: Record<string, ImportFait[]> };
  premiere: DetectionPremiere;
  panneauCep: PanneauCep | null;
  nativeMessaging: EtatNavigateur[];
  erreursDossiers: [string, string][];
  resultats: ResultatEnvoi[];
  enAttente: string[];
  /** Nocturne : transferts que CE Desktop reçoit lui-même (annulables ; pause pendant la réception du fichier). */
  transfertsPilotables?: string[];
}

export interface AAnalyser {
  id: string;
  chemin: string;
  type: TypeMedia;
  ext: string;
}

/** Les quatre pages du logiciel. */
export type Section = "accueil" | "medias" | "applis" | "reglages";

// ---- Moteur sur ce PC (noyau/src/moteur), mise à jour (noyau/src/maj_desktop.rs), profil ---------------------------

export interface EtatMoteur {
  etat: "absent" | "installation" | "pret" | "erreur" | "incompatible";
  etape: "recherche" | "telechargement" | "verification" | "essai" | null;
  fait: number;
  total: number;
  versions: { ytdlp: string; ffmpeg: string | null; quickjs: string | null } | null;
  message: string | null;
  verifieLe: string | null;
}

export interface EtatMaj {
  phase: "repos" | "recherche" | "a-jour" | "disponible" | "telechargement" | "verification" | "installation" | "erreur";
  actuelle: string;
  version: string | null;
  notes: string[];
  fait: number;
  total: number;
  message: string | null;
}

/** Profil local : il reste sur ce PC (`R\profil`). `image` : PNG de 256 × 256 en `data:`. */
export interface Profil { nom: string | null; image: string | null }

/** Dossier proposé pour ranger les fichiers. `inscriptible` faux : Windows y bloque l'écriture. */
export interface DossierPropose { id: "telechargements" | "videos" | "bureau"; nom: string; chemin: string; inscriptible: boolean; actuel: boolean }

// ---- Compte relié (noyau/src/compte.rs) : jamais la clé, seulement ces états --------------------------------------

export interface AppairageVu {
  codeUtilisateur: string;
  url: string;
  expireLe: string;
  etat: "en-attente" | "autorise" | "refuse" | "expire" | "deja-utilise" | "erreur";
  message: string | null;
}

export interface EtatCompte {
  relie: boolean;
  compte: { email: string; nom: string } | null;
  cleExpireLe: string | null;
  relieLe: string | null;
  appairage: AppairageVu | null;
  erreur: string | null;
  horsLigne: boolean;
  verifieLe: string | null;
}
