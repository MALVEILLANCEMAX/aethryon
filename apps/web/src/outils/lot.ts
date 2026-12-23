// « Plusieurs liens » : une file de conversions tenue par la page, un travail à la fois (la règle du serveur). Aucun rendu
// ici : la file reçoit ses appels au serveur, l'écran (Lot.tsx) la montre, scripts/essai-lot.mjs l'essaie sans réseau.
//
//   1. lire      : un lien par ligne, reconnu sur l'appareil, sans doublon, dix au plus ;
//   2. vérifier  : l'aperçu du serveur (titre, durée), qui ne consomme RIEN ; chacun choisit ensuite ce qu'il garde ;
//   3. convertir : une conversion du jour par média ; un échec n'arrête pas la suite ;
//   4. relancer  : SEULEMENT les échecs. Si le média avait été récupéré et que seul son MP3 a échoué, la relance repart
//                  du média déjà là : elle ne consomme pas une deuxième conversion.
import type { MediaInfo, Preview, ToolsJob } from "./api.ts";

export const LOT_MAX = 10;
export type FormatLot = "mp4" | "mp3";
export type EtatLigne = "refus" | "a-verifier" | "verification" | "prete" | "attente" | "encours" | "faite" | "echec";

export interface LigneLot {
  id: number;
  url: string;
  etat: EtatLigne;
  /** Gardée pour la conversion (case cochée). */
  retenue: boolean;
  apercu: Preview | null;
  message: string | null;
  progres: number | null;
  /** Média récupéré sur le serveur : gardé pour une relance qui ne recompte pas. */
  source: ToolsJob | null;
  resultat: ToolsJob | null;
  /** Récupération déjà demandée au serveur (donc déjà comptée) : une série arrêtée la reprend au lieu d'en payer une autre. */
  travail: string | null;
}
export interface EtatLot {
  lignes: LigneLot[];
  phase: "saisie" | "verification" | "choix" | "conversion" | "fini";
  format: FormatLot;
  /** Arrêt général dit par le serveur (quota atteint, session finie…) : les suivantes attendent, elles n'échouent pas. */
  arret: string | null;
  /** Liens au-delà de LOT_MAX, laissés de côté. */
  enTrop: number;
}

export interface ServeurLot {
  reconnaitre(url: string): { ok: true } | { ok: false; message: string };
  apercu(url: string): Promise<Preview>;
  ouvrir(url: string, p: Preview): Promise<ToolsJob>;
  infos(id: string): Promise<MediaInfo>;
  mp3(id: string, info: MediaInfo): Promise<ToolsJob>;
  attendre(id: string, suivi: (j: ToolsJob) => void, signal: AbortSignal): Promise<ToolsJob>;
  pause(ms: number, signal: AbortSignal): Promise<void>;
}

/** Liens d'un texte collé : un par ligne ou séparés par des espaces ; les doublons partent, l'ordre reste. */
export function lireLiens(texte: string): string[] {
  const vus = new Set<string>();
  return texte.split(/[\s,;]+/).map((x) => x.trim().replace(/^[<("'«]+|[>)"'»]+$/g, "")).filter((x) => {
    if (!x || vus.has(x)) return false;
    vus.add(x);
    return true;
  });
}

const champ = (e: unknown, nom: string): unknown => (e && typeof e === "object" ? (e as Record<string, unknown>)[nom] : undefined);
const texte = (e: unknown, defaut: string) => (e instanceof Error && e.message ? e.message : defaut);
/** Refus qui valent pour tout le compte : insister sur la ligne suivante ne servirait à rien. */
const GENERAUX = new Set(["quota_exceeded", "user_suspended", "paused", "unauthorized", "tools_unavailable", "verification_cancelled"]);
const general = (e: unknown) => champ(e, "status") === 401 || GENERAUX.has(String(champ(e, "code") ?? ""));
/** Attentes permises quand un autre travail du compte occupe la place (onglet voisin, extension). */
const ATTENTES_MAX = 20;

export class Lot {
  private etat: EtatLot = { lignes: [], phase: "saisie", format: "mp4", arret: null, enTrop: 0 };
  private abonnes = new Set<() => void>();
  private ctrl: AbortController | null = null;
  private suivant = 1;
  private serveur: ServeurLot;
  constructor(serveur: ServeurLot) { this.serveur = serveur; }

  lire = (): EtatLot => this.etat;
  abonner = (f: () => void) => { this.abonnes.add(f); return () => { this.abonnes.delete(f); }; };
  private poser(maj: Partial<EtatLot>) { this.etat = { ...this.etat, ...maj }; for (const f of this.abonnes) f(); }
  private ligne(id: number, maj: Partial<LigneLot>) { this.poser({ lignes: this.etat.lignes.map((l) => (l.id === id ? { ...l, ...maj } : l)) }); }

  /** Lit les liens, puis demande leur aperçu un par un. Rien n'est consommé. */
  async verifier(entree: string): Promise<void> {
    if (this.ctrl) return;
    const liens = lireLiens(entree);
    if (!liens.length) return;
    this.poser({
      phase: "verification", arret: null, enTrop: Math.max(0, liens.length - LOT_MAX),
      lignes: liens.slice(0, LOT_MAX).map((url) => {
        const r = this.serveur.reconnaitre(url);
        return { id: this.suivant++, url, etat: r.ok ? "a-verifier" : "refus", retenue: r.ok, apercu: null, message: r.ok ? null : r.message, progres: null, source: null, resultat: null, travail: null };
      }),
    });
    const ctrl = (this.ctrl = new AbortController());
    for (const l of this.etat.lignes) {
      if (ctrl.signal.aborted) return;
      if (l.etat !== "a-verifier") continue;
      this.ligne(l.id, { etat: "verification" });
      try {
        const p = await this.serveur.apercu(l.url);
        if (ctrl.signal.aborted) return;
        if (p.live) this.ligne(l.id, { etat: "refus", retenue: false, apercu: p, message: "Un direct ne se convertit pas." });
        else this.ligne(l.id, { etat: "prete", apercu: p });
      } catch (e) {
        if (ctrl.signal.aborted) return;
        this.ligne(l.id, { etat: "refus", retenue: false, message: texte(e, "Ce lien n'a pas pu être lu.") });
      }
    }
    this.ctrl = null;
    this.poser({ phase: "choix" });
  }

  basculer(id: number) {
    const l = this.etat.lignes.find((x) => x.id === id);
    if (this.etat.phase === "choix" && l?.etat === "prete") this.ligne(id, { retenue: !l.retenue });
  }
  choisirFormat(format: FormatLot) { if (this.etat.phase === "choix") this.poser({ format }); }

  /** Lignes que la prochaine étape traitera. */
  aConvertir(): LigneLot[] { return this.etat.lignes.filter((l) => l.etat === "prete" && l.retenue); }
  aRelancer(): LigneLot[] { return this.etat.lignes.filter((l) => l.etat === "echec" || l.etat === "attente"); }
  /** Conversions du jour que coûterait une série : un média déjà récupéré ne compte plus. */
  cout(lignes: LigneLot[]): number { return lignes.filter((l) => !l.source && !l.travail).length; }

  convertir() { return this.traiter(this.aConvertir()); }
  relancer(id?: number) { return this.traiter(this.aRelancer().filter((l) => id === undefined || l.id === id)); }

  /** Arrête la file après avoir laissé le serveur finir ce qu'il a commencé : ce qui n'est pas parti reste en attente. */
  arreter() {
    if (!this.ctrl || this.etat.phase !== "conversion") return;
    this.ctrl.abort();
    this.ctrl = null;
    this.poser({ phase: "fini", lignes: this.etat.lignes.map((l) => (l.etat === "encours" ? { ...l, etat: "attente", progres: null } : l)) });
  }
  effacer() { this.ctrl?.abort(); this.ctrl = null; this.poser({ lignes: [], phase: "saisie", arret: null, enTrop: 0 }); }

  private async traiter(lignes: LigneLot[]): Promise<void> {
    if (this.ctrl || !lignes.length) return;
    const ctrl = (this.ctrl = new AbortController());
    const ids = lignes.map((l) => l.id);
    this.poser({ phase: "conversion", arret: null, lignes: this.etat.lignes.map((l) => (ids.includes(l.id) ? { ...l, etat: "attente", message: null, progres: null } : l)) });
    for (const id of ids) {
      try {
        await this.une(id, ctrl.signal);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (general(e)) {
          this.ligne(id, { etat: "attente", progres: null });
          this.ctrl = null;
          this.poser({ phase: "fini", arret: texte(e, "Le serveur a arrêté la série.") });
          return;
        }
        this.ligne(id, { etat: "echec", progres: null, message: texte(e, "La conversion a échoué.") });
      }
      if (ctrl.signal.aborted) return;
    }
    this.ctrl = null;
    this.poser({ phase: "fini" });
  }

  /** Demande un travail ; si un autre occupe le compte, attend le délai dit par le serveur et recommence. */
  private async demander(f: () => Promise<ToolsJob>, signal: AbortSignal): Promise<ToolsJob> {
    for (let n = 0; ; n++) {
      try {
        return await f();
      } catch (e) {
        if (champ(e, "status") !== 429 || champ(e, "code") !== "active_job_limit" || n >= ATTENTES_MAX) throw e;
        const s = Number(champ(champ(e, "data"), "retryAfterS")) || 10;
        await this.serveur.pause(Math.min(60, Math.max(1, s)) * 1000, signal);
      }
    }
  }

  private async une(id: number, signal: AbortSignal): Promise<void> {
    const l = this.etat.lignes.find((x) => x.id === id)!;
    this.ligne(id, { etat: "encours", message: null, progres: null });
    const suivi = (j: ToolsJob) => { if (!signal.aborted) this.ligne(id, { progres: j.progress }); };
    let source = l.source;
    if (!source) {
      let travail = l.travail;
      if (!travail) {
        travail = (await this.demander(() => this.serveur.ouvrir(l.url, l.apercu!), signal)).id;
        this.ligne(id, { travail });
      }
      try {
        source = await this.serveur.attendre(travail, suivi, signal);
        if (source.status === "error") throw new Error(source.message ?? "Ce média n'a pas pu être récupéré.");
      } catch (e) {
        // Récupération perdue ou effacée : la prochaine relance en demandera une nouvelle.
        if (!signal.aborted && (source?.status === "error" || champ(e, "status") === 404)) this.ligne(id, { travail: null });
        throw e;
      }
      this.ligne(id, { source });
    }
    let resultat = source;
    if (this.etat.format === "mp3") {
      let j: ToolsJob;
      try {
        const info = source.media ?? (await this.serveur.infos(source.id));
        j = await this.demander(() => this.serveur.mp3(source!.id, info), signal);
      } catch (e) {
        // Média effacé entre-temps (gardé deux heures) : la prochaine relance le récupérera de nouveau.
        if (champ(e, "status") === 404) this.ligne(id, { source: null, travail: null });
        throw e;
      }
      this.ligne(id, { progres: null });
      resultat = await this.serveur.attendre(j.id, suivi, signal);
      if (resultat.status === "error") throw new Error(resultat.message ?? "Le MP3 n'a pas pu être préparé.");
    }
    this.ligne(id, { etat: "faite", resultat, progres: 100 });
  }
}
