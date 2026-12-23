import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { MotionConfig } from "motion/react";
import { ToastProvider } from "./ui/Toasts.tsx";
import { VerificationHost } from "./ui/VerificationHost.tsx";
import { installPrefetch, preloadRoute, routes } from "./routes.tsx";
import { captureFold, setStaticBoot } from "./lib/prerender.ts";
import { watchVersion } from "./lib/version.ts";
import { majCouleurNavigateur } from "./lib/apparence.ts";
import "./styles.css";
// Égide : jetons --eg-* des six thèmes, polices OFL, composants .eg-* (tout le site les lit depuis le lot 1 : styles.css
// pose les familles et les couleurs Tailwind sur ces jetons). APRÈS styles.css : l'ordre
// des couches de Tailwind 4 (properties, theme, base, components, utilities) reste celui qu'il déclare ; les règles
// Égide s'y rangent (toutes dans des couches : les utilitaires du site gardent le dernier mot).
import "./egide/genere/egide.css";
// « Pixel Atelier » (2026-11-17) : la couche de marque du site — polices (Bricolage Grotesque, Geist, Departure Mono), nom
// et petits éléments en pixel. Hors couche, juste après le socle : ses jetons priment, et tout ce qui suit les lit.
import "./pixel/pixel.css";
// Lot 1 : la mise en page Égide du site (accueil, en-tête, pied, espace, Control Center), APRÈS le socle : à spécificité
// égale, l'agencement du site l'emporte sur les composants du socle (même couche « components »).
import "./egide-site.css";
// « Le Passage », pages intérieures : frontispice, arche des pages de compte, rail d'installation (après le site).
import "./passage.css";
// « Atelier de nuit », l'accueil et le pied de page (refonte du 2026-10-28, docs/DESIGN.md §0) : en dernier, il prime.
import "./atelier.css";
// Accueil (2026-10-29) : la scène centrale, les ailes en trame de points, le panneau ; après l'atelier, elle prime.
import "./accueil.css";
import "./ui/pilule/pilule.css";
// « Pixel Atelier » : la vitrine des produits (« Partout où tu es ») et la géométrie de la démonstration de SmartCut.
import "./pixel/vitrine.css";
import "./pixel/bento.css";
import "./pixel/smartcut.css";
import "./outils/lot.css";
// Bandeau d'annonce tout en haut de la barre fixe (ui/Bandeau.tsx) : en dernier, il prime.
import "./ui/bandeau.css";
import "./pixel/demo-smartcut.gen.css";
// Décor de Noël : ne fait rien hors de la période (noel/amorce.js) ; en dernier, il prime.
import "./noel/noel.css";

const container = document.getElementById("root")!;
// Page publique pré-rendue (scripts/prerender.mjs) : son vrai contenu est déjà affiché. L'application le
// REMPLACE en un seul rendu (createRoot vide le conteneur au moment d'insérer la page, sans étape vide).
// Pas hydrateRoot : le HTML statique n'a ni les attributs style (CSP), ni les données de l'API, ni
// l'appareil réel ; il ne peut pas être identique au premier rendu du navigateur.
const prerendered = container.firstElementChild !== null;
// nginx fusionne les barres obliques (//aide sert /aide) : le routeur doit lire la même adresse.
if (location.pathname.includes("//")) {
  history.replaceState(history.state, "", location.pathname.replace(/\/{2,}/g, "/") + location.search + location.hash);
}
const router = createBrowserRouter(routes);
// Anciennes versions (lib/version.ts) : version servie surveillée ; un code de page introuvable est récupéré par
// un seul rechargement contrôlé (RouteError), jamais par une boucle.
watchVersion(router);
// Décor de Noël : la barre du navigateur (téléphone) prend la couleur de la nuit de sapin.
if (document.documentElement.dataset.saison === "noel") majCouleurNavigateur();

/** Le premier rendu est fait : les entrées animées reprennent pour la suite (navigations). */
function StaticBootDone() {
  useEffect(() => setStaticBoot(false), []);
  return null;
}

async function start() {
  if (prerendered) {
    // Mesure sur le HTML statique encore affiché : quels blocs sont sous la ligne de flottaison (révélations).
    captureFold(container);
    setStaticBoot(true);
    // Code de la page chargé AVANT le rendu : sinon Suspense afficherait l'attente à la place du contenu.
    // En cas d'échec, la page passe par Suspense comme une navigation ordinaire (et réessaie le chargement).
    await preloadRoute(location.pathname).catch(() => undefined);
  }
  createRoot(container).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
        {/* Vérification de sécurité (anti-bot) : au-dessus de toute page, chargée seulement sur défi du serveur. */}
        <VerificationHost />
      </MotionConfig>
      <StaticBootDone />
    </StrictMode>,
  );
  // Code des autres pages chargé d'avance (au repos, ou au toucher d'un lien) : les navigations s'affichent sans attente.
  installPrefetch();
}

void start();
