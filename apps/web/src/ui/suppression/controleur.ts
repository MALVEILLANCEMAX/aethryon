// Contrôleur des suppressions d'UNE liste : il tient les états (machine.ts), l'échéance de chaque période d'annulation,
// et appelle l'adaptateur de la surface (ce que « supprimer » veut dire là : quelle route, réversible ou non). Sans
// React : les composants s'y abonnent (useSuppressions.ts) ; les essais lui donnent une horloge et un stockage factices.
//
// ── la page qui se ferme ─────────────────────────────────────────────────────────────────────────────────────────────
// En mode « differee », rien ne part avant l'échéance. Une page fermée, cachée (changement d'onglet, d'application sur
// téléphone) ou quittée envoie donc AUSSITÔT les suppressions en attente (`vider`, requêtes keepalive qui survivent à la
// page). Si même cela échoue (navigateur tué, hors ligne), un journal local garde la demande : à la visite suivante, la
// suppression demandée est terminée (le serveur répond « déjà absent » si elle avait abouti). Le serveur reste la
// source de vérité : la liste se relit après chaque suppression confirmée.
import { DELAI_ANNULATION_MS, DELAI_REPRISE_MIN_MS } from "./motion.ts";
import { annulable, echus, prochaineEcheance, reduire, type EtatSuppression, type Etats, type Evenement, type ModeSuppression, type PhaseSuppression } from "./machine.ts";

/** Ce que « supprimer » veut dire pour une surface. Le composant de ligne n'en sait rien. */
export interface AdaptateurSuppression {
  /** Clé stable de la surface (journal local) : « outils-media », « outils-export »… */
  cle: string;
  mode: ModeSuppression;
  /** Période d'annulation (ms), modes « differee » et « serveur ». */
  delai?: number;
  /** La suppression définitive. `keepalive` : la page se ferme, la requête doit lui survivre. */
  supprimer(id: string, o: { keepalive: boolean }): Promise<void>;
  /** Mode « serveur » : mise de côté réversible, puis rétablissement. */
  retirer?(id: string): Promise<void>;
  restaurer?(id: string): Promise<void>;
  /** L'erreur dit-elle que l'élément n'existe déjà plus (expiré, supprimé ailleurs) ? Pour une suppression, c'est le
   *  but atteint : la ligne sort (rien n'est inventé, il n'est plus sur le serveur). */
  dejaAbsent?(e: unknown): boolean;
  /** Texte d'une erreur, pour la ligne. */
  message?(e: unknown): string;
  /** Après une suppression confirmée : relire les données (le serveur fait foi). */
  apres?(id: string): void;
}

export interface Horloge {
  maintenant(): number;
  programmer(f: () => void, ms: number): unknown;
  annulerProgramme(h: unknown): void;
}

/** Journal local des suppressions demandées et pas encore confirmées. */
export interface EntreeJournal { cle: string; id: string; libelle: string; a: number }
export interface Journal { lire(): EntreeJournal[]; ecrire(e: EntreeJournal[]): void }

/** Au-delà, une entrée du journal est oubliée sans rien envoyer (les médias d'AETHRYON Tools vivent 6 h au plus). */
const JOURNAL_MAX_MS = 24 * 3600_000;

const horlogeNavigateur: Horloge = {
  maintenant: () => Date.now(),
  programmer: (f, ms) => window.setTimeout(f, ms),
  annulerProgramme: (h) => window.clearTimeout(h as number),
};

/** Journal dans localStorage ; indisponible (navigation privée, stockage bloqué) : sans journal, rien ne casse. */
export const journalNavigateur: Journal = {
  lire() {
    try {
      const v = JSON.parse(localStorage.getItem("aethryon:suppressions:v1") ?? "[]") as unknown;
      return Array.isArray(v) ? v.filter((x): x is EntreeJournal => !!x && typeof x.cle === "string" && typeof x.id === "string" && typeof x.a === "number") : [];
    } catch { return []; }
  },
  ecrire(e) {
    try {
      if (e.length) localStorage.setItem("aethryon:suppressions:v1", JSON.stringify(e.slice(-100)));
      else localStorage.removeItem("aethryon:suppressions:v1");
    } catch { /* stockage indisponible */ }
  },
};

export class ControleurSuppressions {
  private etats: Etats = new Map();
  private ecouteurs = new Set<() => void>();
  private minuterie: unknown = null;
  private operations = 0;
  private inactif = false;
  private a: AdaptateurSuppression;
  private readonly horloge: Horloge;
  private readonly journal: Journal | null;

  /** Chaque changement de phase (annonces aux lecteurs d'écran). */
  surTransition: ((e: EtatSuppression, avant: PhaseSuppression) => void) | null = null;

  constructor(a: AdaptateurSuppression, o: { horloge?: Horloge; journal?: Journal | null } = {}) {
    this.a = a;
    this.horloge = o.horloge ?? horlogeNavigateur;
    this.journal = o.journal === undefined ? journalNavigateur : o.journal;
  }

  // ---- lecture (useSyncExternalStore) -------------------------------------------------------------------------------
  abonner = (f: () => void) => { this.ecouteurs.add(f); return () => { this.ecouteurs.delete(f); }; };
  instantane = (): Etats => this.etats;
  etat(id: string): EtatSuppression | undefined { return this.etats.get(id); }

  // ---- actions ------------------------------------------------------------------------------------------------------
  /** Corbeille (ou confirmation d'une suppression définitive). `mode` : autre que celui de l'adaptateur pour CET élément
   *  (ex. un export encore en cours : l'arrêter n'est pas le supprimer, il n'y a rien à rétablir → « immediate »). */
  demander(id: string, libelle: string, mode: ModeSuppression = this.a.mode): void {
    const operation = ++this.operations;
    if (!this.emettre({ type: "demander", id, libelle, mode, operation, maintenant: this.horloge.maintenant(), delai: this.delai })) return;
    if (mode === "differee") this.noter(id, libelle);
  }

  annuler(id: string): void {
    const e = this.etats.get(id);
    if (!annulable(e)) return; // période finie : un clic tardif ne rétablit rien
    if (this.emettre({ type: "annuler", id, maintenant: this.horloge.maintenant() }) && e!.mode === "differee") this.oublierJournal(id);
  }

  /** Focus clavier dans la capsule : la période attend (le temps de lire et d'agir). */
  suspendre(id: string): void { this.emettre({ type: "suspendre", id, maintenant: this.horloge.maintenant() }); }
  reprendre(id: string): void { this.emettre({ type: "reprendre", id, maintenant: this.horloge.maintenant(), minimum: DELAI_REPRISE_MIN_MS }); }

  /** Animation de sortie finie. */
  sortie(id: string): void {
    const e = this.etats.get(id);
    if (e) this.emettre({ type: "sortir", id, operation: e.operation });
  }

  effacer(id: string): void { this.emettre({ type: "effacer", id }); }

  /** Les données ont changé : l'état des éléments qui n'y sont plus est oublié. */
  synchroniser(presents: ReadonlySet<string>): void {
    for (const id of [...this.etats.keys()]) if (!presents.has(id)) this.emettre({ type: "oublier", id });
  }

  /** La page se ferme ou se cache : toutes les périodes en cours se terminent maintenant (requêtes keepalive). */
  vider(keepalive = true): void {
    for (const e of [...this.etats.values()]) if (e.phase === "undoable") this.emettre({ type: "expirer", id: e.id, operation: e.operation }, { keepalive });
  }

  /** Visite suivante : les suppressions demandées que la page n'a pas pu confirmer sont terminées. */
  reprendreJournal(): void {
    if (!this.journal || this.a.mode !== "differee") return;
    const now = this.horloge.maintenant();
    const toutes = this.journal.lire();
    const vieilles = toutes.filter((x) => x.cle === this.a.cle && now - x.a > JOURNAL_MAX_MS);
    if (vieilles.length) this.journal.ecrire(toutes.filter((x) => !vieilles.includes(x)));
    for (const x of toutes) {
      if (x.cle !== this.a.cle || vieilles.includes(x) || this.etats.has(x.id)) continue;
      const operation = ++this.operations;
      // Directement « committing », sans « Annuler » : la période d'annulation est passée depuis longtemps.
      this.emettre({ type: "demander", id: x.id, libelle: x.libelle, mode: "immediate", operation, maintenant: now, delai: 0 });
    }
  }

  /** Montage de la liste : les échéances reprennent. */
  activer(): void {
    this.inactif = false;
    this.replanifier();
  }

  /** Démontage (page quittée dans l'application) : les périodes en cours se terminent maintenant, rien n'est perdu. */
  desactiver(): void {
    this.vider(true);
    this.inactif = true;
    this.replanifier();
  }

  /** L'adaptateur peut changer d'un rendu à l'autre (fonction de rechargement des données) : le plus récent sert. */
  regler(a: AdaptateurSuppression): void { this.a = a; }

  // ---- interne ------------------------------------------------------------------------------------------------------
  private get delai() { return this.a.delai ?? DELAI_ANNULATION_MS; }

  /** Applique l'événement, prévient les abonnés, replanifie l'échéance et lance l'appel que la transition demande.
   *  Les appels au serveur partent ICI (pas dans un effet React : jamais deux fois, même en mode strict). */
  private emettre(ev: Evenement, o: { keepalive?: boolean } = {}): boolean {
    const avant = this.etats.get(ev.id);
    const apres = reduire(this.etats, ev);
    if (apres === this.etats) return false;
    this.etats = apres;
    const e = apres.get(ev.id);
    if (e && e.phase !== avant?.phase) this.transition(e, o.keepalive ?? false);
    const apresPhase = e?.phase ?? "idle", avantPhase = avant?.phase ?? "idle";
    if (apresPhase !== avantPhase) this.surTransition?.(e ?? { ...avant!, phase: "idle" }, avantPhase);
    this.replanifier();
    for (const f of [...this.ecouteurs]) f();
    return true;
  }

  private transition(e: EtatSuppression, keepalive: boolean): void {
    const { id, operation } = e;
    if (e.phase === "committing") {
      this.appeler(() => this.a.supprimer(id, { keepalive }), operation, id, () => {
        this.oublierJournal(id);
        this.emettre({ type: "confirmer", id, operation });
        this.a.apres?.(id);
      }, true);
    } else if (e.phase === "requesting" && this.a.retirer) {
      this.appeler(() => this.a.retirer!(id), operation, id, () => this.emettre({ type: "accepter", id, operation, maintenant: this.horloge.maintenant(), delai: this.delai }), false);
    } else if (e.phase === "restoring" && this.a.restaurer) {
      this.appeler(() => this.a.restaurer!(id), operation, id, () => this.emettre({ type: "restaurer", id, operation }), false);
    } else if (e.phase === "exiting" && e.mode === "serveur") {
      this.a.apres?.(id);
    }
  }

  /** Un appel au serveur, résolu pour l'opération qui l'a lancé seulement (machine.ts ignore les autres). */
  private appeler(f: () => Promise<void>, operation: number, id: string, ok: () => void, suppression: boolean): void {
    let p: Promise<void>;
    try { p = f(); } catch (err) { p = Promise.reject(err); }
    p.then(ok, (err: unknown) => {
      if (suppression && this.a.dejaAbsent?.(err)) { ok(); return; }
      if (suppression) this.oublierJournal(id); // échec franc : la ligne est rendue, rien n'est retenté en cachette
      this.emettre({ type: "echouer", id, operation, message: this.a.message?.(err) ?? "La suppression n'a pas abouti.", maintenant: this.horloge.maintenant(), minimum: DELAI_REPRISE_MIN_MS });
    });
  }

  private replanifier(): void {
    if (this.minuterie !== null) this.horloge.annulerProgramme(this.minuterie);
    this.minuterie = null;
    if (this.inactif) return;
    const t = prochaineEcheance(this.etats);
    if (t === null) return;
    this.minuterie = this.horloge.programmer(() => {
      this.minuterie = null;
      for (const e of echus(this.etats, this.horloge.maintenant())) this.emettre({ type: "expirer", id: e.id, operation: e.operation });
      this.replanifier();
    }, Math.max(0, t - this.horloge.maintenant()));
  }

  private noter(id: string, libelle: string): void {
    if (!this.journal) return;
    const j = this.journal.lire().filter((x) => !(x.cle === this.a.cle && x.id === id));
    j.push({ cle: this.a.cle, id, libelle: libelle.slice(0, 200), a: this.horloge.maintenant() });
    this.journal.ecrire(j);
  }

  private oublierJournal(id: string): void {
    if (!this.journal) return;
    const j = this.journal.lire();
    const reste = j.filter((x) => !(x.cle === this.a.cle && x.id === id));
    if (reste.length !== j.length) this.journal.ecrire(reste);
  }
}
