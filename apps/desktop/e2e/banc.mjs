// Banc commun des essais d'interface : sert dist/, remplace le cœur par la maquette (maquette-tauri.js) et ouvre des pages
// Chromium. Rien n'est « réel » ici : on regarde l'interface, pas des fonctions démontrées sous Windows.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
export const ici = dirname(fileURLToPath(import.meta.url));
const dist = process.env.DIST || join(dirname(ici), "dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
// La même règle de contenu que dans l'application : une ressource qu'elle refuserait échoue aussi ici.
const csp = JSON.parse(readFileSync(join(dirname(ici), "src-tauri/tauri.conf.json"), "utf8")).app.security.csp;
const maquette = readFileSync(join(ici, "maquette-tauri.js"), "utf8");

export async function ouvrirBanc() {
  const serveur = createServer((req, res) => {
    const p = decodeURIComponent((req.url || "/").split("?")[0]);
    const f = join(dist, p === "/" ? "index.html" : p);
    if (!f.startsWith(dist) || !existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream", "Content-Security-Policy": csp });
    res.end(readFileSync(f));
  }).listen(0);
  const port = serveur.address().port;
  const navigateur = await pw.chromium.launch();
  /** `date` fige l'horloge (décor de Noël) ; `echelle` : celle de Windows (1, 1.25, 1.5…). */
  async function page(scenario = {}, { largeur = 1120, hauteur = 760, echelle = 1, date = null, theme = null, stockage = {}, chemin = "/", calme = false } = {}) {
    const ctx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: echelle, timezoneId: "Europe/Paris", locale: "fr-FR", reducedMotion: calme ? "reduce" : "no-preference" });
    const p = await ctx.newPage();
    p.setDefaultTimeout(4000);
    const erreurs = [];
    p.on("pageerror", (e) => erreurs.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error" && !/asset\.localhost|favicon\.ico/.test(m.location().url)) erreurs.push(`${m.text()} ${m.location().url}`); });
    if (date) await p.clock.install({ time: new Date(date) });
    const memoire = { ...stockage, ...(theme ? { "aethryon:theme": theme } : {}) };
    await p.addInitScript(`for (const [k, v] of Object.entries(${JSON.stringify(memoire)})) localStorage.setItem(k, v);\nwindow.__SCENARIO__ = ${JSON.stringify({ indexVide: true, v3: true, ...scenario })};\n${maquette}`);
    await p.route("http://asset.localhost/**", async (route) => {
      const nom = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
      const m = nom.match(/(miniatures|transferts)[\\/]([\w-]+)\.jpg$/);
      const image = m && await p.evaluate(([d, id]) => (d === "miniatures" ? window.__MINIATURES__ : window.__MINIATURES_TRANSFERTS__)[id], [m[1], m[2]]).catch(() => null);
      if (image) return route.fulfill({ path: join(ici, "fixtures", image), contentType: "image/jpeg", headers: { "Access-Control-Allow-Origin": "*" } });
      // Fichiers des médias : une vidéo, un son ou une image d'essai (Chromium d'essai ne lit pas le H.264 : WebM).
      const f = /\.(mp4|mov|webm|mkv)$/i.test(nom) ? ["coucher-apercu.webm", "video/webm"] : /\.(mp3|wav|m4a)$/i.test(nom) ? ["musique/accord.mp3", "audio/mpeg"] : /\.(png|jpe?g|gif|webp|bmp)$/i.test(nom) ? ["coucher-4s-1280.jpg", "image/jpeg"] : null;
      return f ? route.fulfill({ path: join(ici, "fixtures", f[0]), contentType: f[1], headers: { "Access-Control-Allow-Origin": "*", "Accept-Ranges": "bytes" } }) : route.fulfill({ status: 404 });
    });
    await p.goto(`http://127.0.0.1:${port}${chemin}`);
    await p.waitForLoadState("networkidle");
    await p.evaluate(() => document.fonts.ready);
    return { p, ctx, erreurs };
  }
  return { page, fermer: async () => { await navigateur.close(); serveur.close(); } };
}
