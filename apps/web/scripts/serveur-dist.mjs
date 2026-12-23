// Sert web/dist sur un port libre de la machine, pour les essais du site construit (lisibilite.mjs, essai-accueil.mjs).
// Les routes /api répondent 503 : le site doit rester lisible et utilisable sans son serveur.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

export const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".avif": "image/avif",
  ".woff2": "font/woff2", ".json": "application/json", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".ico": "image/x-icon" };

export async function servirDist() {
  const serveur = createServer((req, res) => {
  const chemin = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (chemin.startsWith("/api/")) { res.writeHead(503, { "content-type": "application/json" }).end('{"error":"indisponible"}'); return; }
  const direct = join(dist, chemin);
  const fichier = existsSync(direct) && statSync(direct).isFile() ? direct : existsSync(join(direct, "index.html")) ? join(direct, "index.html") : null;
  if (!fichier) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": TYPES[extname(fichier)] ?? "application/octet-stream" }).end(readFileSync(fichier));
});
  await new Promise((r) => serveur.listen(0, "127.0.0.1", r));
  return { serveur, base: `http://localhost:${serveur.address().port}` };
}
