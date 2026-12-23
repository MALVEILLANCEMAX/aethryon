// Le cadre de l'application : une seule barre en haut (chouette, quatre pages, mise à jour, portrait, boutons de la
// fenêtre), la page dessous. Ctrl 1 à 4 : les pages ; Échap : ferme l'aperçu.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { useMaj, useProfil } from "../lib/local";
import { useMagasin } from "../lib/magasin";
import { useRelance } from "../lib/relance";
import type { EtatMaj, Section } from "../lib/types";
import { Chouette } from "../pixel/Chouette";
import type { NomGlyphe } from "../pixel/grilles";
import { Icone } from "../pixel/Icone";
import { useNoel } from "../pixel/noel";
import { Portrait } from "../pixel/ui";
import { useToast } from "../pixel/superpositions";
import { Profil } from "../profil/Profil";
import { useAvisTransferts } from "../lib/avisTransferts";

const PAGES: { id: Section; nom: string; icone: NomGlyphe }[] = [
  { id: "accueil", nom: "Accueil", icone: "accueil" },
  { id: "medias", nom: "Médias", icone: "medias" },
  { id: "applis", nom: "Applis", icone: "applis" },
  { id: "reglages", nom: "Réglages", icone: "reglages" },
];

/** Ce que dit le bouton de mise à jour ; `null` : rien à montrer. Prête : l'icône seule, comme sur Discord. */
export function libelleMaj(m: EtatMaj | null): { texte: string | null; bulle: string; occupe: boolean } | null {
  if (!m) return null;
  const v = m.version ? `AETHRYON ${m.version}` : "Nouvelle version";
  if (m.phase === "disponible") return { texte: null, bulle: `Mettre à jour : ${v}`, occupe: false };
  if (m.phase === "telechargement") return { texte: m.total ? `${Math.min(99, Math.floor((m.fait / m.total) * 100))} %` : "…", bulle: `${v} : téléchargement`, occupe: true };
  if (m.phase === "verification" || m.phase === "installation") return { texte: "…", bulle: `${v} : installation`, occupe: true };
  if (m.phase === "erreur" && m.version) return { texte: null, bulle: `${m.message ?? "La mise à jour a échoué"} Clique pour réessayer.`, occupe: false };
  return null;
}

/** Version déjà annoncée pendant cette session : l'avis ne passe qu'une fois. */
let annoncee: string | null = null;
function BoutonMaj() {
  const toast = useToast();
  const m = useMaj();
  const { demander, attend } = useRelance();
  const l = attend ? { texte: "…", bulle: `${attend} dès la fin de tes conversions`, occupe: false } : libelleMaj(m);
  const installer = () => demander({ nom: "Mise à jour", faire: api.majInstaller });
  const prete = m?.phase === "disponible" ? m.version : null;
  useEffect(() => {
    if (!prete) { toast({ retirer: "maj" }); return; }
    if (prete === annoncee) return;
    annoncee = prete;
    toast({ cle: "maj", etat: "info", titre: "Nouvelle mise à jour", texte: `AETHRYON ${prete} est prête. L'application se rouvre toute seule.`, action: { libelle: "Mettre à jour", faire: installer } });
  }, [prete, toast]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!l) return null;
  return (
    <button type="button" className="btn btn--or maj" aria-label={l.bulle} data-bulle={l.bulle} disabled={l.occupe} onClick={installer}>
      <Icone nom="maj" />{l.texte && <span>{l.texte}</span>}
    </button>
  );
}

export function Coque({ children }: { children: ReactNode }) {
  const { section, aller, apercu, ouvrirApercu } = useMagasin();
  const noel = useNoel();
  const profil = useProfil();
  const [profilOuvert, setProfilOuvert] = useState(false);
  const page = useRef<HTMLElement>(null);
  useAvisTransferts();

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[1-4]$/.test(e.key)) { e.preventDefault(); aller(PAGES[Number(e.key) - 1]!.id); }
      else if (e.key === "Escape" && apercu && !document.querySelector(".voile, .menu")) ouvrirApercu(null);
      // Touches du navigateur sans objet ici (recharger, imprimer, chercher dans la page).
      else if (e.key === "F5" || (e.ctrlKey && /^[rpgRPG]$/.test(e.key))) e.preventDefault();
    };
    const profilDemande = () => setProfilOuvert(true);
    window.addEventListener("keydown", k);
    window.addEventListener("aethryon:profil", profilDemande);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("aethryon:profil", profilDemande); };
  }, [aller, apercu, ouvrirApercu]);
  useEffect(() => { page.current?.scrollTo(0, 0); }, [section, apercu]);

  return (
    <div className="coque">
      <header className="barre" data-tauri-drag-region="deep">
        <span className="enseigne" aria-hidden="true"><Chouette vivante={false} points="var(--i)" /><span className="t2">AETHRYON</span></span>
        <nav className="onglets" aria-label="Pages">
          {PAGES.map((p, i) => (
            <button key={p.id} type="button" className="onglet" aria-current={section === p.id ? "page" : undefined} data-bulle={`${p.nom} (Ctrl ${i + 1})`} onClick={() => aller(p.id)}>
              <Icone nom={p.icone} /><span>{p.nom}</span>
            </button>
          ))}
        </nav>
        <span className="barre-fin">
          <BoutonMaj />
          <button type="button" className="barre-portrait" aria-label="Ton profil" data-bulle={profil.nom ? `Profil de ${profil.nom}` : "Ton profil"} onClick={() => setProfilOuvert(true)}>
            <Portrait image={profil.image} cote={34} points="var(--i)" />
          </button>
          <span className="fen">
            <button type="button" aria-label="Réduire" onClick={() => void api.fenetre("reduire")}><Icone nom="reduire" points="var(--p)" /></button>
            <button type="button" aria-label="Agrandir" onClick={() => void api.fenetre("agrandir")}><Icone nom="agrandir" points="var(--p)" /></button>
            <button type="button" className="fen-fermer" aria-label="Fermer" onClick={() => void api.fenetre("fermer")}><Icone nom="croix" points="var(--p)" /></button>
          </span>
        </span>
      </header>
      {noel && <span className="guirlande" aria-hidden="true" />}
      <main className="page" ref={page} data-page={apercu ? "apercu" : section}>{children}</main>
      {profilOuvert && <Profil onFermer={() => setProfilOuvert(false)} />}
    </div>
  );
}
