// AETHRYON SmartCut dans Applis (Desktop 1.5.0) : état, annonce, installation, mise à jour, réparation,
// désinstallation. Tout le travail est dans le cœur Rust (noyau/src/smartcut/, commandes smartcut_* de
// src-tauri/src/commandes_smartcut.rs) ; ici, un petit magasin (useSyncExternalStore, comme lib/miseAJour.ts) qui garde
// l'opération en cours même si l'on quitte la page, et des fonctions PURES (essayées par vitest) qui disent l'état, le
// libellé de l'action et le conseil d'une erreur. Jamais de pourcentage inventé : seulement des octets reçus, des
// fichiers vérifiés et un temps écoulé, mesurés par le cœur.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { nombre, taille } from "../lib/format";

// ---- Formes du cœur (noyau/src/smartcut) -------------------------------------------------------------------------

export type Statut = "absent" | "installe" | "incomplet";
export type EtapeSc = "annonce" | "telechargement" | "verification" | "installation" | "essai" | "desinstallation";
export type CodeSc = "annule" | "premiere-ouvert" | "occupe" | "reseau" | "annonce" | "empreinte" | "archive" | "espace" | "verrouille" | "installation" | "plus-recente" | "absent";
export type Action = "installer" | "mettre-a-jour" | "reparer";

export interface PartieSc { present: boolean; dossier: string; version: string | null; problemes: string[] }
export interface EssaiSc { ok: boolean; paroles: number; secondes: number; code: number | null; python: string | null; ffmpeg: string | null; message: string; le: string }
export interface EtatSc {
  statut: Statut;
  version: string | null;
  panneau: PartieSc;
  moteur: PartieSc;
  releve: boolean;
  installeLe: string | null;
  verification: "rapide" | "complet";
  fichiers: number;
  basculeInterrompue: boolean;
  dernierEssai: EssaiSc | null;
  premiereOuvert: boolean | null;
  dossierTravail: string;
  problemes: string[];
  occupe: boolean;
}
export interface AnnonceSc { version: string; fichier: string; sha256: string; taille: number; publiee: string; notes: string[] }
export interface RechercheSc { annonce: AnnonceSc; etat: Omit<EtatSc, "occupe">; miseAJour: boolean }
export interface AvanceSc { etape: EtapeSc; fait: number; total: number; fichiers: number | null; fichiersTotal: number | null }
export interface EchecSc { etape: EtapeSc; code: CodeSc; message: string }
export interface FinSc { version: string; precedente: string | null; deja: boolean; essai: EssaiSc | null; etat: Omit<EtatSc, "occupe"> }
export interface RetraitSc { retires: string[]; gardes: string[]; restes: string[] }

// ---- Ce que la carte affiche (fonctions pures) -------------------------------------------------------------------

export type Ton = "ok" | "available" | "warn" | "error" | "quiet" | "running";

/** Pastille, phrase d'état et action principale, d'après l'état RÉEL et l'annonce (si elle a pu être lue). */
export function vue(etat: EtatSc | null, annonce: AnnonceSc | null): { ton: Ton; libelle: string; action: Action | null } {
  if (!etat) return { ton: "quiet", libelle: "Vérification…", action: null };
  if (etat.statut === "absent") return { ton: "quiet", libelle: "Non installé", action: "installer" };
  if (etat.statut === "incomplet") return { ton: "error", libelle: etat.basculeInterrompue ? "Installation interrompue" : "Incomplet", action: "reparer" };
  if (annonce && etat.version && plusRecente(annonce.version, etat.version)) return { ton: "available", libelle: `Mise à jour ${annonce.version}`, action: "mettre-a-jour" };
  return { ton: "ok", libelle: `Installé · ${etat.version ?? "?"}`, action: null };
}

/** Versions « 0.2.0 » ou « 0.2.0-beta.3 » (seule la partie numérique compte, comme le manifeste du panneau). */
export function plusRecente(a: string, b: string): boolean {
  const n = (v: string) => v.split("-")[0].split(".").map((x) => Number.parseInt(x, 10) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

export const LIBELLE_ACTION: Record<Action, string> = { installer: "Installer", "mettre-a-jour": "Mettre à jour", reparer: "Réparer" };

/** Les quatre étapes montrées pendant une installation, dans l'ordre. */
export const ETAPES: { id: EtapeSc; libelle: string }[] = [
  { id: "telechargement", libelle: "Téléchargement" },
  { id: "verification", libelle: "Vérification" },
  { id: "installation", libelle: "Installation" },
  { id: "essai", libelle: "Essai du moteur" },
];

const RANG: Record<EtapeSc, number> = { annonce: 0, telechargement: 0, verification: 1, installation: 2, essai: 3, desinstallation: 0 };

/** État d'une étape de la liste pendant l'opération : faite, en cours ou à venir. */
export function etatEtape(courante: EtapeSc, etape: EtapeSc): "fait" | "en-cours" | "attente" {
  const a = RANG[courante], b = RANG[etape];
  return b < a ? "fait" : b === a ? "en-cours" : "attente";
}

/** Détail RÉEL d'une étape en cours : octets reçus, fichiers vérifiés, secondes écoulées (jamais un pourcentage inventé). */
export function detailEtape(a: AvanceSc, secondes: number): { texte: string; fraction: number | null } {
  switch (a.etape) {
    case "annonce":
      return { texte: "Lecture de l'annonce…", fraction: null };
    case "telechargement":
      return { texte: a.total ? `${taille(a.fait)} sur ${taille(a.total)}` : "Connexion…", fraction: a.total ? a.fait / a.total : null };
    case "verification":
      return a.fichiersTotal ? { texte: `${nombre(a.fichiers ?? 0)} sur ${nombre(a.fichiersTotal)} fichiers`, fraction: a.total ? a.fait / a.total : null } : { texte: "Empreinte de l'archive…", fraction: null };
    case "installation":
      return { texte: "Mise en place du panneau et du moteur…", fraction: null };
    case "essai":
      return { texte: `Analyse du média d'essai · ${secondes} s`, fraction: null };
    default:
      return { texte: "", fraction: null };
  }
}

/** L'annulation n'est possible qu'avant la bascule (lecture, téléchargement, vérification). */
export const annulable = (a: AvanceSc | undefined) => !a || a.etape === "annonce" || a.etape === "telechargement" || a.etape === "verification";

/** Ce qu'une erreur demande de faire : un titre court (le message du cœur dit le détail). */
export function conseil(e: EchecSc): { titre: string; ton: "erreur" | "info"; journal: boolean } {
  switch (e.code) {
    case "annule":
      return { titre: "Installation annulée", ton: "info", journal: false };
    case "premiere-ouvert":
      return { titre: "Ferme Premiere Pro", ton: "info", journal: false };
    case "occupe":
      return { titre: "Une opération est déjà en cours", ton: "info", journal: false };
    case "reseau":
      return { titre: "Téléchargement impossible", ton: "erreur", journal: false };
    case "annonce":
      return { titre: "Annonce du site illisible", ton: "erreur", journal: false };
    case "empreinte":
    case "archive":
      return { titre: "Paquet refusé : rien n'a été installé", ton: "erreur", journal: true };
    case "espace":
      return { titre: "Espace disque insuffisant", ton: "erreur", journal: false };
    case "verrouille":
      return { titre: "Fichiers utilisés par un autre programme", ton: "erreur", journal: true };
    case "plus-recente":
      return { titre: "Version plus récente déjà installée", ton: "info", journal: false };
    case "absent":
      return { titre: "SmartCut n'est pas installé en entier", ton: "info", journal: false };
    default:
      return { titre: "Installation impossible", ton: "erreur", journal: true };
  }
}

/** Erreur rendue par une commande : toujours ramenée à la forme du cœur. */
export function enEchec(e: unknown, etape: EtapeSc = "annonce"): EchecSc {
  if (e && typeof e === "object" && "message" in e && "code" in e) return e as EchecSc;
  return { etape, code: "installation", message: typeof e === "string" ? e : e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "Opération impossible." };
}

// ---- Magasin ---------------------------------------------------------------------------------------------------------

export type Operation = Action | "desinstaller" | "verifier" | "essayer";
export interface Message { ton: "ok" | "erreur" | "info" | "avert"; titre: string; texte: string; journal?: boolean }
export interface EtatMagasin {
  etat: EtatSc | null;
  annonce: AnnonceSc | null;
  erreurAnnonce: string | null;
  operation: Operation | null;
  avance?: AvanceSc;
  /** Début de l'étape courante (temps écoulé de l'essai du moteur). */
  debutEtape?: number;
  annulation?: boolean;
  message: Message | null;
}

let m: EtatMagasin = { etat: null, annonce: null, erreurAnnonce: null, operation: null, message: null };
const abonnes = new Set<() => void>();
function poser(x: Partial<EtatMagasin>): void {
  m = { ...m, ...x };
  for (const f of abonnes) f();
}
export function useSmartCut(): EtatMagasin {
  return useSyncExternalStore((f) => { abonnes.add(f); return () => abonnes.delete(f); }, () => m);
}

/** État local (rapide). */
export async function charger(): Promise<void> {
  try {
    poser({ etat: await invoke<EtatSc>("smartcut_etat") });
  } catch (e) {
    poser({ message: { ton: "erreur", titre: "État de SmartCut illisible", texte: enEchec(e).message } });
  }
}

/** Dernière lecture réussie de l'annonce (ms) : au plus une lecture toutes les 10 minutes en revenant sur Applis. */
let rechercheLe = 0;
export const DELAI_ANNONCE_MS = 10 * 60 * 1000;

/** Annonce du site (discrète : un échec ne remplace pas l'état). `forcer` : relit même si elle est récente. */
export async function rechercher(forcer = false): Promise<void> {
  if (!forcer && m.annonce && Date.now() - rechercheLe < DELAI_ANNONCE_MS) return;
  try {
    const r = await invoke<RechercheSc>("smartcut_rechercher");
    rechercheLe = Date.now();
    poser({ annonce: r.annonce, erreurAnnonce: null, etat: m.etat ? { ...m.etat, ...r.etat } : { ...r.etat, occupe: false } });
  } catch (e) {
    poser({ erreurAnnonce: enEchec(e).message });
  }
}

/** Installer, mettre à jour ou réparer : l'avancement arrive par « smartcut-progression ». */
export async function lancer(action: Action): Promise<void> {
  if (m.operation) return;
  poser({ operation: action, avance: { etape: "annonce", fait: 0, total: 1, fichiers: null, fichiersTotal: null }, debutEtape: Date.now(), annulation: false, message: null });
  const fin = await listen<AvanceSc>("smartcut-progression", (ev) => {
    const a = ev.payload;
    poser({ avance: a, debutEtape: m.avance?.etape === a.etape ? m.debutEtape : Date.now() });
  });
  try {
    const r = await invoke<FinSc>("smartcut_installer", { action });
    const e = r.essai;
    poser({
      etat: { ...r.etat, occupe: false },
      message: r.deja ? { ton: "info", titre: "SmartCut est déjà à jour", texte: `Version ${r.version}.` }
        : e && !e.ok ? { ton: "avert", titre: `SmartCut ${r.version} installé, essai du moteur à revoir`, texte: `${e.message} Relance l'essai ou « Réparer ».`, journal: true }
        : { ton: "ok", titre: action === "mettre-a-jour" ? `SmartCut ${r.version} est à jour` : action === "reparer" ? "SmartCut est réparé" : `SmartCut ${r.version} est installé`, texte: "Ouvre Premiere Pro : Fenêtre › Extensions › AETHRYON SmartCut." },
    });
  } catch (e) {
    const x = enEchec(e);
    const c = conseil(x);
    poser({ message: { ton: c.ton, titre: c.titre, texte: x.message, journal: c.journal } });
    void charger();
  } finally {
    fin();
    poser({ operation: null, avance: undefined, debutEtape: undefined, annulation: false });
  }
}

export async function annuler(): Promise<void> {
  if (!m.operation || !annulable(m.avance)) return;
  poser({ annulation: true });
  await invoke<boolean>("smartcut_annuler");
}

/** Vérification complète (SHA-256 de chaque fichier posé). */
export async function verifier(): Promise<void> {
  if (m.operation) return;
  poser({ operation: "verifier", message: null });
  try {
    const e = await invoke<EtatSc>("smartcut_verifier");
    poser({ etat: e, message: e.statut === "installe" ? { ton: "ok", titre: "Fichiers vérifiés", texte: e.releve ? `${nombre(e.fichiers)} fichiers identiques à ceux de l'installation.` : "Fichiers indispensables présents (installé avec le paquet ZIP : « Réparer » ajoute la vérification de chaque fichier)." }
      : { ton: "erreur", titre: "Fichiers à réparer", texte: e.problemes.join(" · ") } });
  } catch (e) {
    poser({ message: { ton: "erreur", titre: "Vérification impossible", texte: enEchec(e).message } });
  } finally {
    poser({ operation: null });
  }
}

/** Relance l'essai du moteur. */
export async function essayer(): Promise<void> {
  if (m.operation) return;
  poser({ operation: "essayer", avance: { etape: "essai", fait: 0, total: 0, fichiers: null, fichiersTotal: null }, debutEtape: Date.now(), message: null });
  try {
    const e = await invoke<EssaiSc>("smartcut_essayer");
    poser({ message: e.ok ? { ton: "ok", titre: "Moteur OK", texte: e.message } : { ton: "avert", titre: "Essai du moteur à revoir", texte: e.message, journal: true } });
    await charger();
  } catch (e) {
    const x = enEchec(e, "essai");
    poser({ message: { ton: conseil(x).ton, titre: conseil(x).titre, texte: x.message } });
  } finally {
    poser({ operation: null, avance: undefined, debutEtape: undefined });
  }
}

export async function desinstaller(supprimerDonnees: boolean): Promise<void> {
  if (m.operation) return;
  poser({ operation: "desinstaller", message: null });
  try {
    const r = await invoke<RetraitSc>("smartcut_desinstaller", { supprimerDonnees });
    poser({ message: r.restes.length ? { ton: "avert", titre: "SmartCut désinstallé, avec des restes", texte: `Non retiré : ${r.restes.join(", ")}.`, journal: true }
      : { ton: "ok", titre: "SmartCut est désinstallé", texte: supprimerDonnees ? "Panneau, moteur, cache, exports, rapports et réglages retirés." : "Panneau et moteur retirés ; cache, exports, rapports et réglages gardés." } });
  } catch (e) {
    const x = enEchec(e, "desinstallation");
    poser({ message: { ton: conseil(x).ton, titre: x.code === "premiere-ouvert" ? "Ferme Premiere Pro" : "Désinstallation impossible", texte: x.message, journal: x.code === "verrouille" } });
  } finally {
    await charger();
    poser({ operation: null });
  }
}

export const ouvrir = (quoi: "travail" | "journal") => invoke<void>("smartcut_ouvrir", { quoi });
export const effacerMessage = () => poser({ message: null });

/** Essais seulement : remet le magasin à zéro. */
export function _reinitialiser(): void {
  m = { etat: null, annonce: null, erreurAnnonce: null, operation: null, message: null };
  rechercheLe = 0;
}
