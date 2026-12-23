// Essais de « Plusieurs liens » : la file seule (src/outils/lot.ts, serveur imité), puis l'écran du site CONSTRUIT avec
// les routes /api/outils simulées dans le navigateur. Aucune requête ne quitte la machine, aucun quota réel.
// Usage : node scripts/essai-lot.mjs [dossier des captures]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Lot, lireLiens, LOT_MAX } from "../src/outils/lot.ts";
import { servirDist } from "./serveur-dist.mjs";

let n = 0;
const ok = (t) => { n++; console.log("ok ·", t); };
const err = (status, code, message, data) => Object.assign(new Error(message), { status, code, data });
const apercu = (title, o = {}) => ({ platform: "tiktok", title, duration: 30, live: false, qualities: [], ...o });

/** Serveur imité : compte ce qui est vraiment demandé ; `pannes` décide des échecs. */
function imiter(pannes = {}) {
  const vu = { apercus: 0, ouverts: [], mp3: [], pauses: [] };
  let k = 0;
  return {
    vu,
    reconnaitre: (u) => (u.includes("refus") ? { ok: false, message: "pas pris en charge" } : { ok: true }),
    apercu: async (u) => { vu.apercus++; if (u.includes("prive")) throw err(422, "private", "Vidéo privée."); return apercu(u, { live: u.includes("direct") }); },
    ouvrir: async (u) => { const p = pannes.ouvrir?.(u, vu.ouverts.length); if (p) throw p; vu.ouverts.push(u); return { id: `s${++k}:${u}` }; },
    infos: async () => ({ duration: 30, has_video: true, has_audio: true }),
    mp3: async (id) => { vu.mp3.push(id); const p = pannes.mp3?.(id, vu.mp3.length); if (p) throw p; return { id: `m:${id}` }; },
    attendre: async (id, suivi, signal) => {
      suivi({ id, progress: 40 });
      await pannes.attente?.(id, signal);
      if (signal.aborted) throw new DOMException("annulé", "AbortError");
      return pannes.fin?.(id) ?? { id, status: "done", media: { duration: 30 }, fileUrl: `/f/${id}` };
    },
    pause: async (ms) => { vu.pauses.push(ms); },
  };
}
const etats = (l) => l.lire().lignes.map((x) => x.etat);

{
  assert.deepEqual(lireLiens(" https://a/1\nhttps://a/2, https://a/1  <https://a/3>;"), ["https://a/1", "https://a/2", "https://a/3"]);
  ok("liens lus un par un, sans doublon ni chevrons");
}
{
  const s = imiter(), l = new Lot(s);
  await l.verifier(["https://a/1", "https://refus/2", "https://prive/3", "https://direct/4", ...Array.from({ length: 9 }, (_, i) => `https://b/${i}`)].join("\n"));
  assert.deepEqual([etats(l).slice(0, 4), l.lire().lignes.length, l.lire().enTrop], [["prete", "refus", "refus", "refus"], LOT_MAX, 3]);
  assert.equal(s.vu.apercus, 9, "un lien non reconnu ne part pas au serveur");
  assert.deepEqual(s.vu.ouverts, [], "vérifier ne consomme rien");
  l.basculer(l.lire().lignes[0].id);
  assert.equal(l.cout(l.aConvertir()), 6);
  ok("vérification : refus expliqués, rien de consommé, ligne décochée non comptée");
}
{
  let panne = true;
  const s = imiter({ fin: (id) => (panne && id.includes("/2") ? { id, status: "error", message: "Source coupée." } : null) }), l = new Lot(s);
  await l.verifier("https://a/1 https://a/2 https://a/3");
  await l.convertir();
  assert.deepEqual(etats(l), ["faite", "echec", "faite"]);
  assert.equal(l.lire().lignes[1].message, "Source coupée.");
  panne = false;
  await l.relancer();
  assert.deepEqual(etats(l), ["faite", "faite", "faite"]);
  assert.deepEqual(s.vu.ouverts, ["https://a/1", "https://a/2", "https://a/3", "https://a/2"]);
  ok("un échec n'arrête pas la suite ; la relance ne refait que l'échec");
}
{
  const s = imiter({ mp3: (_id, k) => (k === 1 ? err(500, "x", "Encodage impossible.") : null) }), l = new Lot(s);
  await l.verifier("https://a/1");
  l.choisirFormat("mp3");
  await l.convertir();
  assert.equal(etats(l)[0], "echec");
  assert.equal(l.cout(l.aRelancer()), 0);
  await l.relancer();
  assert.deepEqual([etats(l)[0], s.vu.ouverts.length, s.vu.mp3.length], ["faite", 1, 2]);
  ok("MP3 raté : la relance repart du média déjà récupéré, une seule conversion comptée");
}
{
  const s = imiter({ mp3: (_id, k) => (k === 1 ? err(404, "job_not_found", "Média effacé.") : null) }), l = new Lot(s);
  await l.verifier("https://a/1");
  l.choisirFormat("mp3");
  await l.convertir();
  assert.equal(l.cout(l.aRelancer()), 1, "média effacé : la relance recompte, et le dit");
  await l.relancer();
  assert.deepEqual([etats(l)[0], s.vu.ouverts.length], ["faite", 2]);
  ok("média effacé entre-temps : récupéré de nouveau");
}
{
  const s = imiter({ ouvrir: (_u, k) => (k === 1 ? err(429, "quota_exceeded", "Limite du jour atteinte.") : null) }), l = new Lot(s);
  await l.verifier("https://a/1 https://a/2 https://a/3");
  await l.convertir();
  assert.deepEqual([etats(l), l.lire().arret, s.vu.ouverts.length], [["faite", "attente", "attente"], "Limite du jour atteinte.", 1]);
  ok("quota atteint : la série s'arrête, les suivantes attendent sans échouer");
}
{
  let k = 0;
  const s = imiter({ ouvrir: () => (k++ < 2 ? err(429, "active_job_limit", "Un travail à la fois.", { retryAfterS: 7 }) : null) }), l = new Lot(s);
  await l.verifier("https://a/1");
  await l.convertir();
  assert.deepEqual([etats(l)[0], s.vu.pauses], ["faite", [7000, 7000]]);
  ok("compte occupé ailleurs : attente du délai demandé par le serveur");
}
{
  let lacher;
  const bloque = new Promise((r) => { lacher = r; });
  let premier = true;
  const s = imiter({ attente: () => (premier ? ((premier = false), bloque) : undefined) }), l = new Lot(s);
  await l.verifier("https://a/1 https://a/2");
  const serie = l.convertir();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(l.lire().lignes[0].progres, 40);
  l.arreter();
  lacher();
  await serie;
  assert.deepEqual([etats(l), l.lire().phase, l.cout(l.aRelancer())], [["attente", "attente"], "fini", 1]);
  await l.relancer();
  assert.deepEqual([etats(l), s.vu.ouverts], [["faite", "faite"], ["https://a/1", "https://a/2"]]);
  ok("série arrêtée puis reprise : la récupération commencée n'est pas payée deux fois");
}

// ---- l'écran ----------------------------------------------------------------------------------------------------------
const sortie = process.argv[2];
if (sortie) mkdirSync(sortie, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PW ?? "playwright-core");
const { serveur, base } = await servirDist();
const nav = await chromium.launch();
for (const [largeur, mobile] of [[1280, false], [390, true], [320, true]]) {
  const ctx = await nav.newContext({ viewport: { width: largeur, height: 900 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: Number(process.env.DENSITE ?? 1) });
  await ctx.addInitScript(() => {
    localStorage.setItem("aethryon:confidentialite", JSON.stringify({ v: 1, at: new Date().toISOString(), signature: "", services: {} }));
    localStorage.setItem("aethryon:nouveautes:vues", JSON.stringify(["premiere-pro-2.0", "v3.5", "v3.6", "windows-3"]));
  });
  await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort());
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  let ouvertures = 0, echouer = true;
  const job = (id, o = {}) => ({ id, kind: "download", status: "done", stage: null, progress: 100, platform: "tiktok", title: id, filename: `${id}.mp4`, sizeBytes: 5_200_000, notes: [], media: null, upload: null, statusUrl: "", streamUrl: null, fileUrl: `/api/outils/medias/${id}/fichier`, createdAt: null, updatedAt: null, expiresAt: null, mediaType: "video/mp4", ...o });
  await page.route("**/api/me", (r) => r.fulfill({ json: { id: "u1", email: "essai@exemple.test", name: "Essai", role: "user", today: { used: 2, limit: 10, remaining: 8, unlimited: false } } }));
  await page.route("**/api/outils/medias", (r) => r.fulfill({ json: { items: [], limits: {} } }));
  await page.route("**/api/outils/apercu", (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("404")) return r.fulfill({ status: 422, json: { error: "private", message: "Cette vidéo est privée." } });
    return r.fulfill({ json: { platform: "tiktok", mediaCount: 1, title: `Prise ${url.slice(-1)} au bord de la rivière, avec un titre plutôt long`, uploader: null, duration: 48, thumbnail: null, isGif: false, live: false, audio: "yes", bestH264: 1080, qualities: [], sizes: {}, limits: {} } });
  });
  await page.route("**/api/outils/sources", (r) => { ouvertures++; const u = r.request().postDataJSON().url; return r.fulfill({ json: job(`j${u.slice(-1)}`, { status: "running", progress: 10 }) }); });
  await page.route(/\/api\/outils\/medias\/j\d/, (r) => {
    const id = /medias\/(j\d)/.exec(r.request().url())[1];
    return r.fulfill({ json: id === "j2" && echouer ? job(id, { status: "error", message: "La source a coupé la connexion." }) : job(id) });
  });
  await page.goto(base + "/outils", { waitUntil: "load" });
  await page.locator("[data-lot-ouvrir]").click();
  const lot = page.locator("[data-lot]");
  await lot.locator("textarea").fill([1, 2, 3].map((k) => `https://www.tiktok.com/@a/video/700000000000000000${k}`).join("\n") + "\nhttps://www.tiktok.com/@a/video/404\nhttps://exemple.test/x");
  await lot.getByRole("button", { name: /Vérifier/ }).click();
  await page.waitForSelector('[data-lot="choix"]');
  assert.equal(ouvertures, 0, "vérifier ne dépense rien");
  assert.deepEqual(await lot.locator(".lot-ligne").evaluateAll((l) => l.map((e) => e.dataset.etat)), ["prete", "prete", "prete", "refus", "refus"]);
  assert.match(await lot.innerText(), /3\sconversions du jour, il t'en reste 8/);
  if (sortie) await lot.screenshot({ path: join(sortie, `lot-choix-${largeur}.png`) });
  await lot.locator("[data-lot-convertir]").click();
  await page.waitForSelector('[data-lot="fini"]');
  assert.deepEqual((await lot.locator(".lot-ligne").evaluateAll((l) => l.map((e) => e.dataset.etat))).slice(0, 3), ["faite", "echec", "faite"]);
  if (sortie) await lot.screenshot({ path: join(sortie, `lot-echec-${largeur}.png`) });
  echouer = false;
  await lot.locator("[data-lot-relancer]").click();
  await page.waitForFunction(() => document.querySelectorAll('.lot-ligne[data-etat="faite"]').length === 3);
  assert.equal(ouvertures, 4, "trois conversions, puis une seule relance");
  assert.equal(await lot.locator("a[download]").count(), 3);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "débordement");
  const petites = await lot.locator("button, a, label.lot-case").evaluateAll((l) => l.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent));
  assert.deepEqual(petites, []);
  assert.deepEqual(erreurs, []);
  ok(`écran ${largeur} px : aperçu gratuit, un échec, relance de lui seul, trois fichiers`);
  await ctx.close();
}
await nav.close();
serveur.close();
console.log(`${n} essais du lot réussis`);
