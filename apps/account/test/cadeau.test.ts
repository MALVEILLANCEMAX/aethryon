// Cadeau de Noël (CADEAU_JOURS, 2026-12-23) : +10 conversions pour tous un jour donné (heure de Paris), rien les autres jours.
import { test } from "node:test";
import assert from "node:assert/strict";
import { harness } from "./helpers.ts";
import { parisDay } from "../src/time.ts";

const compte = (h: Awaited<ReturnType<typeof harness>>, id: string, role = "user") => {
  const t = new Date().toISOString();
  h.s.db.prepare('INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt, role) VALUES (?, ?, ?, 1, ?, ?, ?)').run(id, id, `${id}@example.test`, t, t, role);
};
const config = async (h: Awaited<ReturnType<typeof harness>>) => (await (await h.s.publicApp.request("/api/config")).json()) as { quotas: { daily: number }; cadeau: unknown };

test("cadeau : +10 ce jour-là pour tous, réservations comprises ; quota à 0 et illimité inchangés", async () => {
  const h = await harness({ CADEAU_JOURS: `2020-01-01, ${parisDay()}` });
  try {
    for (const id of ["a", "ferme"]) compte(h, id);
    compte(h, "chef", "admin");
    h.s.db.prepare("INSERT INTO ytc_user_policy (user_id, daily_limit, unlimited, updated_at) VALUES ('ferme', 0, 0, ?)").run(new Date().toISOString());
    const t = h.s.usage.today("a");
    assert.deepEqual([t.limit, t.remaining, t.bonus], [20, 20, 10]);
    assert.equal(h.s.usage.today("ferme").limit, 0, "un quota fermé reste fermé");
    assert.equal(h.s.usage.today("chef").unlimited, true);
    assert.equal(h.s.usage.todayAll().get("a")!.today.limit, 20, "même règle dans les listes");
    const c = await config(h);
    assert.deepEqual(c.cadeau, { jour: parisDay(), conversions: 10 });
    assert.equal(c.quotas.daily, 10, "la limite annoncée de tous les jours ne change pas");
  } finally { h.close(); }
});

test("cadeau : avant et après le jour, ou sans réglage, tout est comme d'habitude", async () => {
  for (const env of [{}, { CADEAU_JOURS: "2020-12-25" }, { CADEAU_JOURS: "" }] as Record<string, string>[]) {
    const h = await harness(env);
    try {
      compte(h, "a");
      const t = h.s.usage.today("a");
      assert.deepEqual([t.limit, t.bonus], [10, 0]);
      assert.equal((await config(h)).cadeau, null);
      // Veille, jour et lendemain, à l'heure de Paris (le 24 à 23 h UTC est déjà le 25 à Paris).
      if (env.CADEAU_JOURS) {
        const au = (iso: string) => h.s.usage.policyFor("a", parisDay(new Date(iso))).dailyLimit;
        assert.deepEqual([au("2020-12-24T22:59:00Z"), au("2020-12-24T23:00:00Z"), au("2020-12-25T22:59:00Z"), au("2020-12-25T23:00:00Z")], [10, 20, 20, 10]);
      }
    } finally { h.close(); }
  }
});

test("cadeau : un jour mal écrit refuse de démarrer", async () => {
  await assert.rejects(harness({ CADEAU_JOURS: "25/12/2026" }), /CADEAU_JOURS/);
});
