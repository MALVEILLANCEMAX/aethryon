// Migration 017 (Premium+, identifiant « plus ») sur une base JETABLE remplie au niveau 016 : abonnements (Premium, prix
// inconnu), droits (web, manuel, Discord ; actifs, révoqués), demandes expresses, achats À vie, puis up → down → up.
// Chaque passage : lignes identiques (rowid compris, instantané JSON), index et clés étrangères à l'identique, intégrité ;
// contraintes CHECK : 'plus' accepté après la montée, refusé après la descente. La descente est REFUSÉE (message clair,
// rien de modifié) tant qu'une ligne 'plus' existe. Aucune base réelle n'est utilisée.
import { test } from "node:test";
import assert from "node:assert/strict";
import { appliedVersions, migrateDown, migrateUp, tx, type DB } from "../src/db.ts";
import { harness, newUser } from "./helpers.ts";

const REBUILT = ["ytc_billing_subscription", "ytc_entitlement", "ytc_billing_consent"];
const KEPT = ["ytc_billing_purchase", "ytc_billing_customer", "ytc_billing_event", "user"];

function snapshot(db: DB): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const t of [...REBUILT, ...KEPT]) {
    out[t] = (db.prepare(`SELECT rowid AS _rowid, * FROM "${t}"`).all() as Record<string, unknown>[]).map((r) => JSON.stringify(r)).sort();
  }
  return out;
}
function same(db: DB, ref: Record<string, string[]>, step: string) {
  const now = snapshot(db);
  for (const t of Object.keys(ref)) assert.deepEqual(now[t], ref[t], `${step} : table ${t} modifiée`);
}
const sqlOf = (db: DB, name: string) => (db.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(name) as { sql: string } | undefined)?.sql ?? "";
/** Index (nom et colonnes) et clés étrangères des tables reconstruites : identiques avant et après. */
function shape(db: DB): string {
  const out: Record<string, unknown> = {};
  for (const t of REBUILT) {
    const idx = (db.prepare(`PRAGMA index_list("${t}")`).all() as { name: string; unique: number; origin: string }[])
      .map((i) => ({ ...i, cols: (db.prepare(`PRAGMA index_info("${i.name}")`).all() as { name: string }[]).map((c) => c.name) }))
      .map((i) => `${i.name.startsWith("sqlite_autoindex") ? "auto" : i.name}:${i.unique}:${i.origin}:${i.cols.join(",")}`).sort();
    const fk = (db.prepare(`PRAGMA foreign_key_list("${t}")`).all() as Record<string, unknown>[]).map((f) => `${f.from}->${f.table}.${f.to} ${f.on_delete}`);
    const cols = (db.prepare(`PRAGMA table_info("${t}")`).all() as Record<string, unknown>[]).map((c) => `${c.name}:${c.type}:${c.notnull}:${c.dflt_value}:${c.pk}`);
    out[t] = { idx, fk, cols };
  }
  out.triggers = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all() as { name: string }[]).map((r) => r.name);
  return JSON.stringify(out);
}
function healthy(db: DB) {
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), [], "aucune clé étrangère orpheline");
  assert.equal((db.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check, "ok");
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name LIKE '%\\_017' ESCAPE '\\' OR name LIKE '%\\_011' ESCAPE '\\'").get()!.n, 0, "aucune table de travail laissée");
}

test("migration 017 : up → down → up sur une base 016 remplie ; lignes, index et clés gardés ; 'plus' permis puis refusé ; descente refusée avec des lignes Premium+", async () => {
  const h = await harness();
  try {
    const db = h.s.db;
    assert.deepEqual(migrateDown(db, 1), [17]);
    assert.ok(!appliedVersions(db).includes(17));
    const shape016 = shape(db);
    assert.doesNotMatch(sqlOf(db, "ytc_entitlement"), /'plus'/);

    // ---- données au niveau 016 ----
    const a = await newUser(h, "alice@example.test");
    const b = await newUser(h, "bob@example.test");
    const c = await newUser(h, "carole@example.test");
    const ida = (await a.json("/api/me")).body.user.id as string;
    const idb = (await b.json("/api/me")).body.user.id as string;
    const idc = (await c.json("/api/me")).body.user.id as string;
    tx(db, () => {
      const cus = db.prepare("INSERT INTO ytc_billing_customer (user_id, stripe_customer_id, livemode, hold, hold_at, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?, ?)");
      cus.run(ida, "cus_alice0001", null, null, "2026-10-20T10:00:00.000Z", "2026-10-20T10:00:00.000Z");
      cus.run(idb, "cus_bob000001", "litige", "2026-11-01T10:00:00.000Z", "2026-10-21T10:00:00.000Z", "2026-11-01T10:00:00.000Z");
      const sub = db.prepare("INSERT INTO ytc_billing_subscription (stripe_subscription_id, user_id, stripe_customer_id, plan, status, cancel_at_period_end, current_period_start, current_period_end, canceled_at, renewal_notice_for, renewal_notice_at, confirmed_at, livemode, created_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)");
      sub.run("sub_alice0001", ida, "cus_alice0001", "annuel", "active", 0, "2026-10-20T10:00:00.000Z", "2027-10-20T10:00:00.000Z", null, "2027-10-20T10:00:00.000Z", "2027-08-25T10:00:00.000Z", "2026-10-20T10:01:00.000Z", "2026-10-20T10:00:00.000Z", "2026-11-20T10:00:00.000Z");
      sub.run("sub_bob000001", idb, "cus_bob000001", "annuel", "canceled", 1, "2026-10-21T10:00:00.000Z", "2027-10-21T10:00:00.000Z", "2026-11-01T10:00:00.000Z", null, null, null, "2026-10-21T10:00:00.000Z", "2026-11-01T10:00:00.000Z");
      sub.run("sub_inconnu01", idb, "cus_bob000001", null, "active", 0, null, null, null, null, null, null, "2026-10-22T10:00:00.000Z", "2026-10-22T10:00:00.000Z");
      const ent = db.prepare("INSERT INTO ytc_entitlement (id, user_id, plan, source, external_id, starts_at, ends_at, revoked_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
      ent.run("ent-a1", ida, "annuel", "web", "sub_alice0001", "2026-10-20T10:00:00.000Z", "2027-10-22T10:00:00.000Z", null, "2026-10-20T10:00:00.000Z", "2026-10-20T10:00:00.000Z");
      ent.run("ent-b1", idb, "annuel", "web", "sub_bob000001", "2026-10-21T10:00:00.000Z", null, "2026-11-01T10:00:00.000Z", "2026-10-21T10:00:00.000Z", "2026-11-01T10:00:00.000Z");
      ent.run("ent-b2", idb, "vie", "web", "cs_test_bob0001", "2026-10-25T10:00:00.000Z", null, null, "2026-10-25T10:00:00.000Z", "2026-10-25T10:00:00.000Z");
      ent.run("ent-c1", idc, "vie", "manual", null, "2026-10-26T10:00:00.000Z", null, null, "2026-10-26T10:00:00.000Z", "2026-10-26T10:00:00.000Z");
      ent.run("ent-c2", idc, "annuel", "discord", "1500000000000000001", "2026-10-27T10:00:00.000Z", "2027-10-27T10:00:00.000Z", null, "2026-10-27T10:00:00.000Z", "2026-10-27T10:00:00.000Z");
      const con = db.prepare("INSERT INTO ytc_billing_consent (id, user_id, kind, text_version, plan, created_at) VALUES (?, ?, 'execution_immediate', ?, ?, ?)");
      con.run("con-a1", ida, "v3-2026-10-16+cgv-1.1", "annuel", "2026-10-20T09:59:00.000Z");
      con.run("con-b1", idb, "v3-2026-10-16+cgv-1.1", "vie", "2026-10-25T09:59:00.000Z");
      db.prepare("INSERT INTO ytc_billing_purchase (stripe_session_id, user_id, stripe_customer_id, payment_intent_id, plan, amount, currency, refunded_amount, dispute_status, paid_at, confirmed_at, livemode, synced_at) VALUES (?, ?, ?, ?, 'vie', 2000, 'eur', 0, NULL, ?, ?, 0, ?)")
        .run("cs_test_bob0001", idb, "cus_bob000001", "pi_bob0000001", "2026-10-25T10:00:00.000Z", "2026-10-25T10:01:00.000Z", "2026-10-25T10:00:00.000Z");
      db.prepare("INSERT INTO ytc_billing_event (source, event_id, type, received_at, outcome) VALUES ('stripe', 'evt_0000001', 'invoice.paid', '2026-10-20T10:00:00.000Z', 'synchronise')").run();
      // Trou de rowid (ligne supprimée) : la reconstruction doit garder les rowid tels quels.
      db.prepare("DELETE FROM ytc_entitlement WHERE id = 'ent-c2'").run();
      ent.run("ent-c2", idc, "annuel", "discord", "1500000000000000001", "2026-10-27T10:00:00.000Z", "2027-10-27T10:00:00.000Z", null, "2026-10-27T10:00:00.000Z", "2026-10-27T10:00:00.000Z");
    });
    for (const t of REBUILT) assert.ok(db.prepare(`SELECT count(*) AS n FROM ${t}`).get()!.n as number >= 2, `${t} rempli`);
    const before = snapshot(db);
    healthy(db);

    // ---- 017 : up ----
    assert.deepEqual(migrateUp(db), [17]);
    same(db, before, "up");
    assert.equal(shape(db).replace(/_017/g, ""), shape016, "colonnes, index, clés étrangères : à l'identique");
    healthy(db);
    assert.match(sqlOf(db, "ytc_billing_subscription"), /plan IN \('annuel', 'plus'\)/);
    assert.match(sqlOf(db, "ytc_entitlement"), /plan IN \('annuel', 'vie', 'plus'\)/);
    assert.match(sqlOf(db, "ytc_billing_consent"), /plan IN \('annuel', 'vie', 'plus'\)/);
    assert.doesNotMatch(sqlOf(db, "ytc_billing_subscription"), /_017/, "nom d'origine");
    // Contraintes : 'plus' permis, toute autre valeur refusée ; clés étrangères toujours actives.
    assert.throws(() => db.prepare("UPDATE ytc_entitlement SET plan = 'pro' WHERE id = 'ent-a1'").run(), /CHECK/);
    assert.throws(() => db.prepare("UPDATE ytc_billing_subscription SET plan = 'vie' WHERE stripe_subscription_id = 'sub_alice0001'").run(), /CHECK/);
    assert.throws(() => db.prepare("UPDATE ytc_billing_purchase SET plan = 'plus'").run(), /CHECK/, "achats : À vie seulement (table non touchée)");
    assert.throws(() => db.prepare("INSERT INTO ytc_entitlement (id, user_id, plan, source, starts_at, created_at, updated_at) VALUES ('x', 'inconnu', 'plus', 'manual', 'a', 'b', 'c')").run(), /FOREIGN KEY/);
    tx(db, () => {
      db.prepare("INSERT INTO ytc_billing_subscription (stripe_subscription_id, user_id, stripe_customer_id, plan, status, livemode, created_at, synced_at) VALUES ('sub_plus00001', ?, 'cus_alice0001', 'plus', 'active', 0, 'a', 'b')").run(ida);
      db.prepare("INSERT INTO ytc_entitlement (id, user_id, plan, source, external_id, starts_at, created_at, updated_at) VALUES ('ent-p1', ?, 'plus', 'web', 'sub_plus00001', 'a', 'b', 'c')").run(ida);
      db.prepare("INSERT INTO ytc_billing_consent (id, user_id, kind, text_version, plan, created_at) VALUES ('con-p1', ?, 'execution_immediate', 'v3-2026-10-16', 'plus', 'a')").run(ida);
    });

    // ---- 017 : down refusé tant qu'il existe une ligne 'plus' (rien n'est modifié) ----
    const withPlus = snapshot(db);
    for (const [table, key, id] of [["ytc_billing_consent", "id", "con-p1"], ["ytc_entitlement", "id", "ent-p1"], ["ytc_billing_subscription", "stripe_subscription_id", "sub_plus00001"]] as const) {
      assert.throws(() => migrateDown(db, 1), /retour arrière de 017 refusé : des lignes Premium\+ \(plan = 'plus'\) existent/, `refus (${table})`);
      assert.deepEqual(appliedVersions(db).at(-1), 17, "017 toujours appliquée");
      healthy(db);
      assert.doesNotMatch(JSON.stringify(db.prepare("SELECT name FROM sqlite_temp_master").all()), /garde/, "garde temporaire annulée avec la transaction");
      if (table === "ytc_billing_consent") same(db, withPlus, "descente refusée");
      db.prepare(`DELETE FROM ${table} WHERE ${key} = ?`).run(id);
    }
    same(db, before, "lignes Premium+ retirées");

    // ---- 017 : down ----
    assert.deepEqual(migrateDown(db, 1), [17]);
    same(db, before, "down");
    assert.equal(shape(db).replace(/_011/g, ""), shape016, "forme de 016 retrouvée");
    healthy(db);
    assert.doesNotMatch(sqlOf(db, "ytc_entitlement"), /'plus'/);
    assert.throws(() => db.prepare("UPDATE ytc_entitlement SET plan = 'plus' WHERE id = 'ent-a1'").run(), /CHECK/);
    assert.throws(() => db.prepare("UPDATE ytc_billing_consent SET plan = 'plus' WHERE id = 'con-a1'").run(), /CHECK/);

    // ---- 017 : up de nouveau ; suppression d'un compte : cascade toujours active ----
    assert.deepEqual(migrateUp(db), [17]);
    same(db, before, "up (2e fois)");
    healthy(db);
    assert.deepEqual(migrateUp(db), []);
    db.prepare('DELETE FROM "user" WHERE id = ?').run(idb);
    for (const t of REBUILT) assert.equal(db.prepare(`SELECT count(*) AS n FROM ${t} WHERE user_id = ?`).get(idb)!.n, 0, `${t} : lignes du compte supprimées (ON DELETE CASCADE)`);
    assert.equal((await a.json("/api/me")).status, 200, "le service fonctionne sur la base remontée");
  } finally { h.close(); }
});
