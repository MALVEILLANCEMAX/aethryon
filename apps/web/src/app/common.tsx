// Éléments communs aux pages de l'espace personnel.
import { useEffect, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { ApiError } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { useMe } from "../lib/hooks.ts";
import { Button } from "../ui/Button.tsx";
import { IconAlert } from "../ui/Icon.tsx";
import type { useToast } from "../ui/Toasts.tsx";

/** En-tête d'une page de l'espace (la composition de l'accueil) : la marque en capitales espacées, le titre Marcellus
 *  ramené à 30–40 px, une ligne au plus ; à droite, ce que la page veut montrer d'un coup d'œil (espace.css, .es-tete). */
export function PageHeader({ title, lead, children, marque = "Mon espace" }: { title: ReactNode; lead?: ReactNode; children?: ReactNode; marque?: string }) {
  return (
    <header className="es-tete">
      <div className="es-tete-texte">
        <p className="es-marque" aria-hidden="true">{marque}</p>
        <h1 className="es-titre">{title}</h1>
        {lead && <p className="es-phrase" data-lead-page="">{lead}</p>}
      </div>
      {children && <div className="es-tete-fin">{children}</div>}
    </header>
  );
}

/** Données illisibles (réseau, serveur) : ce qui manque, que rien n'est perdu, et un bouton pour réessayer. */
export function LoadError({ children, onRetry, className }: { children: ReactNode; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("es-erreur", className)} data-erreur="">
      <p>
        <IconAlert size={18} />
        <span>{children}</span>
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>Réessayer</Button>
    </div>
  );
}

/** Session obligatoire : sans session, redirection vers /connexion (retour prévu ensuite). */
export function useRequireUser() {
  const me = useMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (me.error?.status === 401) navigate(`/connexion?suite=${encodeURIComponent(pathname)}`, { replace: true });
  }, [me.error, navigate, pathname]);
  return me;
}

/** Erreur d'API → notification (les erreurs réseau et serveur ont un message générique). */
export function toastError(toast: ReturnType<typeof useToast>, e: unknown, fallbackTitle = "Action impossible") {
  if (e instanceof ApiError) {
    if (e.isServer) toast.show("error", "Connexion impossible", "Réessaie ou consulte l'état du service.");
    else toast.show("error", fallbackTitle, e.message);
  } else {
    toast.show("error", "Connexion impossible", "Réessaie ou consulte l'état du service.");
  }
}
