import { createRoot } from "react-dom/client";
import "./pixel/jetons.css";
import "./pixel/ui.css";
import "./pixel/pages.css";
import { App } from "./App";
import { demarrerCompte } from "./lib/compte";
import { demarrerLocal } from "./lib/local";
import { demarrerNettete } from "./pixel/net";
import { demarrerNoel } from "./pixel/noel";
import { demarrerTheme } from "./pixel/theme";

demarrerNettete();
demarrerTheme();
demarrerNoel();
demarrerLocal();
demarrerCompte();
createRoot(document.getElementById("racine")!).render(<App />);
