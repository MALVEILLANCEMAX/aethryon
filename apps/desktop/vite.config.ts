import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { amorce } from "./vite-amorce";

const page = (nom: string) => fileURLToPath(new URL(`./${nom}.html`, import.meta.url));
// WebView2 (Chromium récent) : cible chrome110. Aucune ressource réseau : polices et images embarquées.
// Trois pages : l'application (index.html), le menu de la zone de notification (zone-menu.html, src-tauri/src/zone.rs) et la
// petite fenêtre de mise à jour (maj.html, src-tauri/src/maj.rs).
export default defineConfig({
  plugins: [react(), amorce()],
  clearScreen: false,
  // Le catalogue des plateformes (docs/) est hors de desktop/.
  server: { port: 5173, strictPort: true, fs: { allow: [".", "../../docs/api/CATALOGUE-PLATEFORMES.json"] } },
  build: {
    target: "chrome110", outDir: "dist", assetsInlineLimit: 0, sourcemap: false,
    rollupOptions: { input: { index: page("index"), "zone-menu": page("zone-menu"), maj: page("maj") } },
  },
  test: { include: ["src/**/*.test.ts", "src/**/*.test.tsx"], environment: "node" },
});
