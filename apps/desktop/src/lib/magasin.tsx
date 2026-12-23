// État de l'application : l'instantané du cœur Rust, relu quand le cœur prévient ; la page affichée ; les actions
// communes (importer dans Premiere, copier un chemin, afficher dans l'Explorateur, changer un réglage).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, evenements, messageErreur } from "./api";
import { indexApi } from "./index-medias";
import type { Instantane, Media, Section } from "./types";
import { useToast } from "../pixel/superpositions";
import { pluriel } from "./format";
import { definirInstantane, flux, socleDisponible } from "./fluxVue";

interface Magasin {
  inst: Instantane;
  rafraichir: () => void;
  section: Section;
  aller: (s: Section) => void;
  apercu: string | null;
  ouvrirApercu: (id: string | null) => void;
  importer: (ids: string[]) => Promise<void>;
  copierChemins: (medias: Media[]) => Promise<void>;
  actionMedia: (m: Media, action: "ouvrir" | "explorateur") => Promise<void>;
  modifierConfig: (modif: Record<string, unknown>) => Promise<boolean>;
}

const Contexte = createContext<Magasin | null>(null);
export function useMagasin(): Magasin {
  const m = useContext(Contexte);
  if (!m) throw new Error("Magasin absent");
  return m;
}

/** Noms de pages envoyés par le cœur (menu de la zone de notification, notifications), anciens noms compris. */
const PAGES: Record<string, Section> = {
  accueil: "accueil", transferts: "accueil", medias: "medias", bibliotheque: "medias", scanner: "medias", musique: "medias",
  applis: "applis", integrations: "applis", reglages: "reglages", parametres: "reglages",
};

/** Copie dans le presse-papiers (API asynchrone, puis repli execCommand). */
export async function copier(texte: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch {
    const t = document.createElement("textarea");
    t.value = texte;
    t.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  }
}

/** Le panneau Premiere bat toutes les 10 s : sa présence n'est relue que sur les pages qui la montrent. */
const RELECTURE_MS = 6000;

export function FournisseurMagasin({ children, initial }: { children: ReactNode; initial: Instantane }) {
  const toast = useToast();
  const [inst, setInst] = useState(initial);
  const [section, setSection] = useState<Section>("accueil");
  const [apercu, setApercu] = useState<string | null>(null);
  const minuterie = useRef(0);
  definirInstantane(inst);

  useEffect(() => {
    if (!socleDisponible()) return;
    void flux.demarrer();
    return () => { void flux.arreter(); };
  }, []);

  const rafraichir = useCallback(() => {
    window.clearTimeout(minuterie.current);
    minuterie.current = window.setTimeout(() => { api.etat().then(setInst).catch(() => {}); }, 120);
  }, []);

  useEffect(() => {
    let transferts = 0;
    // Pendant une conversion, le cœur prévient plusieurs fois par seconde : seuls les transferts sont alors relus.
    const relireTransferts = () => {
      if (transferts) return;
      transferts = window.setTimeout(() => {
        transferts = 0;
        api.transferts().then((t) => setInst((i) => ({ ...i, ...t }))).catch(() => {});
      }, 100);
    };
    const fins = [
      evenements.changement((quoi) => (quoi === "transferts" ? relireTransferts() : rafraichir())),
      evenements.naviguer((s) => { setApercu(null); setSection(PAGES[s] ?? "accueil"); }),
      evenements.resultatCommande((r) => {
        rafraichir();
        if (r.action === "importer") toast(r.ok ? { etat: "ok", titre: "Importé dans Premiere Pro", texte: r.message } : { etat: "erreur", titre: "Import non effectué", texte: r.message });
      }),
    ];
    window.addEventListener("focus", rafraichir);
    return () => {
      window.clearTimeout(transferts);
      window.removeEventListener("focus", rafraichir);
      fins.forEach((f) => f.then((u) => u()).catch(() => {}));
    };
  }, [rafraichir, toast]);

  useEffect(() => {
    if (section !== "applis" && section !== "medias") return;
    rafraichir();
    const t = window.setInterval(() => { if (!document.hidden) rafraichir(); }, RELECTURE_MS);
    return () => window.clearInterval(t);
  }, [section, rafraichir]);

  const aller = useCallback((s: Section) => { setApercu(null); setSection(s); }, []);

  const connecte = inst.liaison.connecte;
  const importer = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    try {
      await api.importer(ids);
      toast(connecte
        ? { etat: "attente", titre: "Envoyé à Premiere Pro", texte: `${pluriel(ids.length, "média", "médias")} : Premiere confirme l'import.` }
        : { etat: "info", titre: "Premiere Pro n'est pas ouvert", texte: "Ouvre le panneau AETHRYON dans les 2 minutes : l'import se fera tout seul." });
      rafraichir();
    } catch (e) { toast({ etat: "erreur", titre: "Import impossible", texte: messageErreur(e) }); }
  }, [connecte, toast, rafraichir]);

  const copierChemins = useCallback(async (medias: Media[]) => {
    const ok = await copier(medias.map((m) => m.chemin).join("\r\n"));
    toast(ok ? { etat: "ok", titre: medias.length > 1 ? `${medias.length} chemins copiés` : "Chemin copié" } : { etat: "erreur", titre: "Copie impossible" });
  }, [toast]);

  const actionMedia = useCallback(async (m: Media, action: "ouvrir" | "explorateur") => {
    try {
      // Média trouvé par la recherche sur les disques : l'index l'ouvre (le cœur relit son chemin, jamais l'interface).
      if (m.indexe && !m.indexe.sources.includes("bibliotheque")) await indexApi.action(m.id, action);
      else await api.mediaAction(m.id, action);
    } catch (e) { toast({ etat: "erreur", titre: "Ouverture impossible", texte: messageErreur(e) }); }
  }, [toast]);

  const modifierConfig = useCallback(async (modif: Record<string, unknown>) => {
    try {
      const config = await api.configModifier(modif);
      setInst((i) => ({ ...i, config }));
      rafraichir();
      return true;
    } catch (e) {
      toast({ etat: "erreur", titre: "Réglage non enregistré", texte: messageErreur(e) });
      return false;
    }
  }, [toast, rafraichir]);

  const valeur = useMemo<Magasin>(() => ({ inst, rafraichir, section, aller, apercu, ouvrirApercu: setApercu, importer, copierChemins, actionMedia, modifierConfig }),
    [inst, rafraichir, section, aller, apercu, importer, copierChemins, actionMedia, modifierConfig]);
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}
