// Suppression animée (src/ui/suppression) : machine à états pure et contrôleur, avec une horloge et un journal factices.
// Ce qui est vérifié ici, c'est la LOGIQUE : une annulation ne laisse rien partir, une échéance ne supprime qu'une
// fois, une réponse périmée est ignorée, un échec ne devient jamais un succès, plusieurs suppressions ne se mêlent pas,
// la page qui se ferme envoie ce qui attendait, et une visite suivante termine ce que la page n'a pas pu confirmer.
//   node --test web/tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { annulable, capsuleVisible, compte, phaseDe, reduire, type Etats } from "../src/ui/suppression/machine.ts";
import { ControleurSuppressions, type AdaptateurSuppression, type EntreeJournal, type Horloge, type Journal } from "../src/ui/suppression/controleur.ts";

/** Horloge factice : le temps n'avance que quand l'essai le dit. */
function horloge() {
  let t = 1_000_000;
  let suivant = 0;
  const file = new Map<number, { quand: number; f: () => void }>();
  const h: Horloge & { avancer(ms: number): void } = {
    maintenant: () => t,
    programmer: (f, ms) => { const id = ++suivant; file.set(id, { quand: t + ms, f }); return id; },
    annulerProgramme: (id) => { file.delete(id as number); },
    avancer(ms: number) {
      const fin = t + ms;
      for (;;) {
        const due = [...file.entries()].filter(([, x]) => x.quand <= fin).sort((a, b) => a[1].quand - b[1].quand)[0];
        if (!due) break;
        file.delete(due[0]);
        t = due[1].quand;
        due[1].f();
      }
      t = fin;
    },
  };
  return h;
}

function journal(): Journal & { entrees: EntreeJournal[] } {
  const j = { entrees: [] as EntreeJournal[], lire: () => j.entrees.map((x) => ({ ...x })), ecrire: (e: EntreeJournal[]) => { j.entrees = e.map((x) => ({ ...x })); } };
  return j;
}

/** Adaptateur factice : chaque appel au serveur attend qu'on le résolve à la main. */
function serveur(mode: AdaptateurSuppression["mode"] = "differee") {
  const appels: { quoi: string; id: string; keepalive?: boolean; ok(): void; ko(e: unknown): void }[] = [];
  const apres: string[] = [];
  const attendre = (quoi: string, id: string, keepalive?: boolean) => new Promise<void>((ok, ko) => appels.push({ quoi, id, keepalive, ok, ko }));
  const a: AdaptateurSuppression = {
    cle: "essai", mode, delai: 6000,
    supprimer: (id, o) => attendre("supprimer", id, o.keepalive),
    retirer: (id) => attendre("retirer", id),
    restaurer: (id) => attendre("restaurer", id),
    dejaAbsent: (e) => (e as { status?: number }).status === 404,
    message: (e) => (e as Error).message,
    apres: (id) => { apres.push(id); },
  };
  return { a, appels, apres };
}
const microtaches = () => new Promise((r) => setTimeout(r, 0));

test("machine : différée — la ligne garde sa place pendant la période, « Annuler » ne laisse rien partir", () => {
  let s: Etats = new Map();
  s = reduire(s, { type: "demander", id: "a", libelle: "Moodboard.png", mode: "differee", operation: 1, maintenant: 0, delai: 6000 });
  assert.equal(phaseDe(s, "a"), "undoable");
  assert.equal(s.get("a")!.echeance, 6000);
  assert.ok(capsuleVisible("undoable") && compte("undoable"), "capsule visible, la ligne compte encore");
  assert.ok(annulable(s.get("a")));
  s = reduire(s, { type: "annuler", id: "a", maintenant: 2000 });
  assert.equal(phaseDe(s, "a"), "idle", "rien n'avait été envoyé : retour immédiat");
  const meme = reduire(s, { type: "expirer", id: "a", operation: 1 });
  assert.equal(meme, s, "l'échéance d'une opération annulée ne fait rien");
});

test("machine : un événement périmé (ancienne opération) ou hors de propos ne change rien", () => {
  let s: Etats = new Map();
  s = reduire(s, { type: "demander", id: "a", libelle: "A", mode: "differee", operation: 1, maintenant: 0, delai: 6000 });
  s = reduire(s, { type: "annuler", id: "a", maintenant: 10 });
  s = reduire(s, { type: "demander", id: "a", libelle: "A", mode: "differee", operation: 2, maintenant: 20, delai: 6000 });
  for (const ev of [{ type: "expirer", id: "a", operation: 1 }, { type: "confirmer", id: "a", operation: 1 }, { type: "sortir", id: "a", operation: 1 }] as const) {
    assert.equal(reduire(s, ev), s, `${ev.type} de l'opération 1 ignoré`);
  }
  assert.equal(reduire(s, { type: "demander", id: "a", libelle: "A", mode: "differee", operation: 3, maintenant: 30, delai: 6000 }), s, "pas de seconde demande pendant la première");
  s = reduire(s, { type: "expirer", id: "a", operation: 2 });
  assert.equal(phaseDe(s, "a"), "committing");
  assert.equal(reduire(s, { type: "annuler", id: "a", maintenant: 7000 }), s, "après l'échéance, « Annuler » ne fait plus rien");
  s = reduire(s, { type: "confirmer", id: "a", operation: 2 });
  assert.equal(phaseDe(s, "a"), "exiting");
  assert.ok(!compte("exiting"), "le compteur baisse quand la ligne sort");
  assert.equal(reduire(s, { type: "oublier", id: "a" }), s, "une ligne qui sort finit son animation même absente des données");
  s = reduire(s, { type: "sortir", id: "a", operation: 2 });
  assert.equal(phaseDe(s, "a"), "removed");
});

test("machine : suspendre garde le temps restant, reprendre rend au moins le minimum", () => {
  let s: Etats = reduire(new Map(), { type: "demander", id: "a", libelle: "A", mode: "differee", operation: 1, maintenant: 0, delai: 6000 });
  s = reduire(s, { type: "suspendre", id: "a", maintenant: 5500 });
  assert.equal(s.get("a")!.echeance, undefined);
  assert.equal(s.get("a")!.reste, 500);
  s = reduire(s, { type: "reprendre", id: "a", maintenant: 60_000, minimum: 1500 });
  assert.equal(s.get("a")!.echeance, 61_500);
});

test("contrôleur : à l'échéance, UNE suppression part ; confirmée, la ligne sort puis quitte la liste", async () => {
  const h = horloge(); const j = journal(); const { a, appels, apres } = serveur();
  const c = new ControleurSuppressions(a, { horloge: h, journal: j });
  c.demander("a", "Moodboard.png");
  assert.equal(appels.length, 0, "rien n'est envoyé pendant la période");
  assert.deepEqual(j.entrees.map((x) => x.id), ["a"], "la demande est notée dans le journal");
  h.avancer(5999);
  assert.equal(c.etat("a")!.phase, "undoable");
  h.avancer(1);
  assert.equal(c.etat("a")!.phase, "committing");
  assert.equal(appels.length, 1);
  assert.deepEqual([appels[0]!.quoi, appels[0]!.id, appels[0]!.keepalive], ["supprimer", "a", false]);
  c.annuler("a");
  assert.equal(c.etat("a")!.phase, "committing", "un clic tardif sur « Annuler » ne rétablit rien");
  appels[0]!.ok();
  await microtaches();
  assert.equal(c.etat("a")!.phase, "exiting");
  assert.deepEqual(apres, ["a"], "la liste est relue (le serveur fait foi)");
  assert.equal(j.entrees.length, 0, "le journal est vidé une fois la suppression confirmée");
  c.synchroniser(new Set());
  assert.equal(c.etat("a")!.phase, "exiting", "les données l'ont retirée : elle finit quand même sa sortie");
  c.sortie("a");
  assert.equal(c.etat("a")!.phase, "removed");
  c.synchroniser(new Set());
  assert.equal(c.etat("a"), undefined);
});

test("contrôleur : un échec du serveur n'est jamais un succès — la ligne revient, avec le message ; une nouvelle demande repart", async () => {
  const h = horloge(); const j = journal(); const { a, appels } = serveur();
  const c = new ControleurSuppressions(a, { horloge: h, journal: j });
  c.demander("a", "A");
  h.avancer(6000);
  appels[0]!.ko(Object.assign(new Error("Le serveur ne répond pas."), { status: 503 }));
  await microtaches();
  const e = c.etat("a")!;
  assert.equal(e.phase, "error");
  assert.equal(e.echec, "suppression");
  assert.equal(e.erreur, "Le serveur ne répond pas.");
  assert.ok(!capsuleVisible(e.phase) && compte(e.phase), "la ligne normale revient et compte");
  assert.equal(j.entrees.length, 0, "rien n'est retenté en cachette à la visite suivante");
  c.demander("a", "A");
  assert.equal(c.etat("a")!.phase, "undoable", "réessayer depuis l'erreur");
});

test("contrôleur : « déjà absent » (expiré, supprimé ailleurs) vaut suppression faite", async () => {
  const h = horloge(); const { a, appels } = serveur();
  const c = new ControleurSuppressions(a, { horloge: h, journal: null });
  c.demander("a", "A");
  h.avancer(6000);
  appels[0]!.ko({ status: 404 });
  await microtaches();
  assert.equal(c.etat("a")!.phase, "exiting");
});

test("contrôleur : plusieurs suppressions restent indépendantes (A annulée, B supprimée à son échéance)", async () => {
  const h = horloge(); const { a, appels } = serveur();
  const c = new ControleurSuppressions(a, { horloge: h, journal: null });
  c.demander("a", "A");
  h.avancer(2000);
  c.demander("b", "B");
  h.avancer(1000);
  c.annuler("a");
  assert.equal(c.etat("a"), undefined);
  assert.equal(c.etat("b")!.phase, "undoable");
  h.avancer(4999);
  assert.equal(appels.length, 0, "l'échéance de A n'emporte pas B, ni rien d'autre");
  h.avancer(1);
  assert.deepEqual(appels.map((x) => x.id), ["b"]);
  assert.notEqual(c.etat("a")?.operation, c.etat("b")!.operation);
});

test("contrôleur : la page qui se ferme envoie aussitôt ce qui attendait (keepalive) ; le journal termine à la visite suivante", async () => {
  const h = horloge(); const j = journal(); const s1 = serveur();
  const c1 = new ControleurSuppressions(s1.a, { horloge: h, journal: j });
  c1.demander("a", "A");
  c1.demander("b", "B");
  c1.annuler("b");
  c1.desactiver();
  assert.deepEqual(s1.appels.map((x) => [x.id, x.keepalive]), [["a", true]], "seule la suppression non annulée part, en keepalive");
  // La page est partie avant la réponse : le journal a gardé « a ». Nouvelle visite :
  const s2 = serveur();
  const c2 = new ControleurSuppressions(s2.a, { horloge: h, journal: j });
  c2.reprendreJournal();
  assert.deepEqual(s2.appels.map((x) => x.id), ["a"]);
  assert.equal(c2.etat("a")!.phase, "committing");
  assert.ok(!annulable(c2.etat("a")), "aucun « Annuler » sur une suppression d'une visite précédente");
  s2.appels[0]!.ko({ status: 404 }); // la première requête avait abouti
  await microtaches();
  assert.equal(c2.etat("a")!.phase, "exiting");
  assert.equal(j.entrees.length, 0);
  // Une entrée de plus de 24 h est oubliée sans rien envoyer.
  j.ecrire([{ cle: "essai", id: "vieux", libelle: "V", a: h.maintenant() - 25 * 3600_000 }]);
  const s3 = serveur();
  new ControleurSuppressions(s3.a, { horloge: h, journal: j }).reprendreJournal();
  assert.equal(s3.appels.length, 0);
  assert.equal(j.entrees.length, 0);
});

test("contrôleur : la période suspendue (focus clavier) attend, puis reprend avec au moins 1,5 s", () => {
  const h = horloge(); const { a, appels } = serveur();
  const c = new ControleurSuppressions(a, { horloge: h, journal: null });
  c.demander("a", "A");
  h.avancer(5900);
  c.suspendre("a");
  h.avancer(60_000);
  assert.equal(appels.length, 0);
  c.reprendre("a");
  h.avancer(1499);
  assert.equal(appels.length, 0);
  h.avancer(1);
  assert.equal(appels.length, 1);
});

test("contrôleur : mode immédiat — envoyé tout de suite, jamais d'« Annuler »", async () => {
  const h = horloge(); const { a, appels } = serveur("immediate");
  const c = new ControleurSuppressions(a, { horloge: h, journal: journal() });
  c.demander("a", "A");
  assert.equal(c.etat("a")!.phase, "committing");
  assert.ok(!annulable(c.etat("a")));
  assert.equal(appels.length, 1);
  appels[0]!.ok();
  await microtaches();
  assert.equal(c.etat("a")!.phase, "exiting");
});

test("contrôleur : mode serveur (corbeille) — mise de côté, rétablissement, et rétablissement manqué dit tel quel", async () => {
  const h = horloge(); const { a, appels } = serveur("serveur");
  const c = new ControleurSuppressions(a, { horloge: h, journal: null });
  c.demander("a", "A");
  assert.equal(c.etat("a")!.phase, "requesting");
  appels[0]!.ok();
  await microtaches();
  assert.equal(c.etat("a")!.phase, "undoable");
  h.avancer(5000);
  c.annuler("a");
  assert.equal(c.etat("a")!.phase, "restoring");
  appels[1]!.ko(new Error("Rétablissement impossible."));
  await microtaches();
  const e = c.etat("a")!;
  assert.equal(e.phase, "undoable", "toujours mis de côté : la capsule reste, on ne prétend pas l'avoir rendu");
  assert.equal(e.erreur, "Rétablissement impossible.");
  assert.equal(e.echeance, h.maintenant() + 1500, "la période reprend avec ce qui restait (1 s), au moins 1,5 s");
  c.annuler("a");
  appels[2]!.ok();
  await microtaches();
  assert.equal(c.etat("a"), undefined, "rétabli : la ligne est de nouveau normale");
});
