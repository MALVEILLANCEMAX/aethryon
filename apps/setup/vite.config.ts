import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { amorce } from "../desktop/vite-amorce";

// WebView2 (Chromium récent) : cible chrome110. Aucune ressource réseau : polices et images embarquées. Le dessin vient de
// ../desktop/src/pixel/ : une seule copie de React et de l'API Tauri, celles du setup.
export default defineConfig({
  plugins: [react(), amorce()],
  clearScreen: false,
  base: "./",
  resolve: { dedupe: ["react", "react-dom", "@tauri-apps/api"] },
  server: { port: 5174, strictPort: true, fs: { allow: [".", "../desktop/src"] } },
  build: { target: "chrome110", outDir: "dist", assetsInlineLimit: 0, sourcemap: false },
});
