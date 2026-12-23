import type { Plugin } from "vite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// src/pixel/amorce.js (thème, décor de Noël) : script externe autonome (la CSP refuse le code en ligne), émis tel quel, haché, et
// inséré EN TÊTE de chaque page, avant les feuilles et le module : aucune image à la mauvaise couleur. Aussi utilisé par
// ../setup/vite.config.ts.
export function amorce(): Plugin {
  const source = readFileSync(new URL("./src/pixel/amorce.js", import.meta.url), "utf8");
  const fichier = `assets/amorce-${createHash("sha256").update(source).digest("hex").slice(0, 10)}.js`;
  let base = "/";
  return {
    name: "amorce",
    configResolved(c) { base = c.base; },
    configureServer(server) {
      server.middlewares.use(`/${fichier}`, (_req, res) => { res.setHeader("Content-Type", "text/javascript"); res.end(source); });
    },
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const sortie = html.replace(/(<meta name="viewport"[^>]*>)/, `$1\n<script src="${base}${fichier}"></script>`);
        if (sortie === html) throw new Error("amorce : <meta name=\"viewport\"> introuvable");
        return sortie;
      },
    },
    generateBundle() { this.emitFile({ type: "asset", fileName: fichier, source }); },
  };
}
