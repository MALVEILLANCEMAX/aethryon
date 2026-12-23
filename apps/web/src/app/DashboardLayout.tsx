// Espace personnel « les ailes » (2026-10-30 ; docs/DESIGN.md §0 et §8) : la direction de l'accueil portée dans l'espace.
// Autour, le décor de l'accueil (les deux ailes en trame de points, dans les coins) ; à gauche (≥ 1024 px), le panneau de
// l'accueil laissé ouvert — le compte, puis la navigation en groupes à titre d'or, la ligne courante marquée d'un trait
// d'or ; sur téléphone et tablette, une rangée de pilules. Changement de section : AUCUNE animation
// (MOTION_GUIDELINES.md § 3 : navigation fréquente, souvent au clavier) ; seul le décor arrive, une fois, en entrant.
// Styles : espace.css (chargée avec ce code, jamais par les pages publiques).
import "../espace.css";
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { signOut } from "../lib/auth.ts";
import { resetAll, useResource } from "../lib/store.ts";
import type { DiscordStatus } from "../lib/types.ts";
import { IconActivity, IconCloud, IconHome, IconKey, IconLogout, IconMusic, IconShield, IconSparkle, IconUser } from "../ui/Icon.tsx";
import { Button } from "../ui/Button.tsx";
import { PlatformGlyph } from "../ui/brand/PlatformGlyph.tsx";
import { Skeleton } from "../ui/bits.tsx";
import { Icone } from "../ui/egide/Egide.tsx";
import { DiscordAvatar } from "../ui/DiscordAvatar.tsx";
import { useToast } from "../ui/Toasts.tsx";
import { toastError, useRequireUser } from "./common.tsx";

const AilesEspace = lazy(() => import("./espace/Ailes.tsx"));

type Ico = ComponentType<{ size?: number; className?: string }>;
/** Pictogramme NEUTRE « discussion » du registre des marques (le logo officiel de Discord est réservé aux boutons de
 *  l'application Discord d'AETHRYON, docs/MARQUES.md). */
const IconDiscordAccess: Ico = ({ size, className }) => <PlatformGlyph id="discord" size={size} className={className} />;
/** Réglages › Apparence : l'icône « thème ». */
const IconApparence: Ico = ({ className }) => <Icone nom="theme" className={className} />;

type Onglet = { to: string; label: string; icon: Ico; end?: boolean; recharge?: boolean; etroit?: boolean };

/** Une entrée : pilule à l'étroit, ligne du panneau à partir de 1024 px (espace.css, .es-onglet). */
function Entree({ o }: { o: Onglet }) {
  const I = o.icon;
  return (
    <NavLink to={o.to} end={o.end} reloadDocument={o.recharge} className={o.etroit ? "es-onglet es-onglet--etroit" : "es-onglet"}>
      <I size={18} />
      <span>{o.label}</span>
    </NavLink>
  );
}

export default function DashboardLayout() {
  const me = useRequireUser();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);
  // Le décor arrive après le premier rendu (son propre fichier) : la page est là d'abord.
  const [decor, setDecor] = useState(false);
  useEffect(() => { setDecor(true); }, []);
  // Compte Discord lié : son image de profil remplace l'initiale sur la ligne du compte (même ressource que la page Discord).
  const dc = useResource<DiscordStatus>(me.data ? "/api/discord" : null, 60_000);
  const linked = dc.data?.linked ? dc.data.discord : null;
  // AETHRYON Cloud : entrée seulement pour l'administrateur, et seulement si le serveur répond (cloud ouvert).
  const cloud = useResource<{ actif: boolean }>(me.data?.user.role === "admin" ? "/api/cloud/etat" : null, 5 * 60_000);
  // AETHRYON Music : entrée pour TOUT compte connecté, dès que le relais est ouvert (historique lisible = relais ouvert).
  const musique = useResource<{ entrees: unknown[] }>(me.data ? "/api/music/historique" : null, 5 * 60_000);
  // Rangée de pilules (téléphone) : si elle déborde, l'entrée active est ramenée dans la partie visible à chaque page.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [location.pathname, me.data]);
  const logout = async () => {
    setLeaving(true);
    try {
      await signOut();
      resetAll(); // plus aucune donnée du compte en mémoire
      navigate("/", { replace: true });
      toast.show("success", "Déconnecté", "À bientôt !");
    } catch (e) {
      toastError(toast, e, "Déconnexion impossible");
    } finally {
      setLeaving(false);
    }
  };

  const decorEl = decor ? <Suspense fallback={null}><AilesEspace /></Suspense> : null;
  if (!me.data) {
    // Erreur réseau ou serveur (401 : redirection vers la connexion, voir useRequireUser).
    if (me.error && me.error.status !== 401) {
      return (
        <div className="es" data-espace="erreur">
          {decorEl}
          <div className="container-site es-page"><div className="es-contenu">
            <div className="es-tete-texte">
              <p className="es-marque" aria-hidden="true">Mon espace</p>
              <h1 className="es-titre">Ton espace ne répond pas</h1>
              <p className="es-phrase" role="alert">Le serveur n'a pas pu charger ton compte. Tes jetons et ton activité ne sont pas touchés.</p>
            </div>
            <div className="es-actions mt-6">
              <Button variant="primary" onClick={() => void me.reload()}>Réessayer</Button>
              <Link to="/aide#etat" className="es-lien">État du service</Link>
            </div>
          </div></div>
        </div>
      );
    }
    // Chargement : la même silhouette que la page (colonne, en-tête, deux cartes), sans texte qui saute.
    return (
      <div className="es min-h-[calc(100svh+8rem)]" aria-busy="true" data-espace="chargement">
        {decorEl}
        <div className="container-site es-page">
          <span className="sr-only" role="status">Chargement de ton espace…</span>
          <div className="es-grille">
            <div className="es-cote">
              <div className="hidden items-center gap-3 lg:flex"><Skeleton className="size-10 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-36" /></div></div>
              <div className="flex gap-1.5 lg:grid lg:gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="es-fantome h-11 w-24 shrink-0 lg:w-full" />)}</div>
            </div>
            <div className="es-contenu">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="mt-4 h-10 w-[min(100%,20rem)]" />
              <Skeleton className="mt-7 h-64 rounded-[24px]" />
              <Skeleton className="mt-5 h-48 rounded-[20px]" />
            </div>
          </div>
        </div>
      </div>
    );
  }
  const user = me.data.user;
  const shown = user.name || user.email;
  const espace: Onglet[] = [
    { to: "/dashboard", label: "Accueil", icon: IconHome, end: true },
    { to: "/dashboard/cles", label: "Jetons", icon: IconKey },
    { to: "/dashboard/activite", label: "Activité", icon: IconActivity },
    { to: "/dashboard/discord", label: "Discord", icon: IconDiscordAccess },
    // Chargement complet de la page : sa CSP autorise pochettes, aperçus et lecteurs officiels (nginx).
    ...(musique.data ? [{ to: "/dashboard/musique", label: "Musique", icon: IconMusic, recharge: true }] : []),
    // Chargement complet de la page : son en-tête CSP autorise la lecture des aperçus depuis le stockage (nginx).
    ...(user.role === "admin" && cloud.data?.actif ? [{ to: "/dashboard/cloud", label: "Cloud", icon: IconCloud, recharge: true }] : []),
  ];
  const reglages: Onglet[] = [
    { to: "/dashboard/abonnement", label: "Abonnement", icon: IconSparkle },
    { to: "/dashboard/apparence", label: "Apparence", icon: IconApparence },
    // Sur ordinateur, la ligne du compte (en tête de la colonne) mène à cette page ; à l'étroit, cette entrée-ci.
    { to: "/dashboard/compte", label: "Compte", icon: IconUser, etroit: true },
  ];
  const sortir = (cls: string) => (
    <button type="button" onClick={logout} disabled={leaving} aria-busy={leaving || undefined} className={`es-sortir ${cls}`}>
      <IconLogout size={18} />{leaving ? "Déconnexion…" : "Se déconnecter"}
    </button>
  );
  return (
    <div className="es" data-espace="">
      {decorEl}
      <div className="container-site es-page">
        <div className="es-grille">
          <aside className="es-cote">
            <NavLink to="/dashboard/compte" className="es-compte" data-dash-id="">
              {linked
                ? <DiscordAvatar version={linked.avatarVersion} name={shown} size={40} className="es-avatar" />
                : <span className="es-avatar" aria-hidden>{shown.slice(0, 1).toUpperCase()}</span>}
              <span className="es-compte-texte">
                {/* Nom du lien = « Ton compte, » + le texte visible (WCAG 2.5.3 : le nom accessible contient le libellé). */}
                <span className="sr-only">Ton compte, </span>
                <span className="es-compte-nom">{user.name}</span>
                <span className="es-compte-mel">{user.email}</span>
              </span>
            </NavLink>
            <nav ref={navRef} aria-label="Espace personnel" className="es-nav">
              <p className="es-nav-titre" aria-hidden="true">Mon espace</p>
              {espace.map((o) => <Entree key={o.to} o={o} />)}
              <p className="es-nav-titre" aria-hidden="true">Réglages</p>
              {reglages.map((o) => <Entree key={o.to} o={o} />)}
              {user.role === "admin" && (
                <NavLink to="/admin" className="es-onglet"><IconShield size={18} /><span>Admin</span></NavLink>
              )}
            </nav>
            {sortir("es-sortir--cote")}
          </aside>
          <div className="es-contenu">
            <Outlet />
            {sortir("es-sortir--bas")}
          </div>
        </div>
      </div>
    </div>
  );
}
