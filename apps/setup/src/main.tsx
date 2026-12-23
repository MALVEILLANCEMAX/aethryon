import { createRoot } from "react-dom/client";
import "../../desktop/src/pixel/jetons.css";
import "../../desktop/src/pixel/ui.css";
import "../../desktop/src/pixel/pages.css";
import { demarrerNettete } from "../../desktop/src/pixel/net";
import { demarrerNoel } from "../../desktop/src/pixel/noel";
import { demarrerTheme } from "../../desktop/src/pixel/theme";
import { Setup } from "./Setup";

// Même dessin que le logiciel (desktop/src/pixel/), toujours de nuit ; le décor de Noël vient et part aux mêmes dates.
demarrerNettete();
demarrerTheme();
demarrerNoel();
document.addEventListener("contextmenu", (e) => e.preventDefault());
createRoot(document.getElementById("racine")!).render(<Setup />);
