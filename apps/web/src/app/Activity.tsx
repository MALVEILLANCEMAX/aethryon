// Activité : uniquement les données réellement enregistrées (sans lien ni titre de vidéo). Un seul
// historique pour le compte, quel que soit l'accès qui a lancé la conversion. États soignés : chargement
// (lignes fantômes), erreur (réessayer, rien n'est perdu), vide (prochaine action selon les jetons réels).
// « Les ailes » (2026-10-30, espace.css) : la carte cousue de points d'or, les lignes séparées par une frise de points,
// l'état en pastille ; vide, la chouette pixel posée sur la carte attend la première conversion (elle finit par s'endormir).
import { Link } from "react-router";
import { fmtDateTime } from "../lib/format.ts";
import { useDocumentTitle, useMe } from "../lib/hooks.ts";
import { quotaView } from "../lib/onboarding.ts";
import { useResource } from "../lib/store.ts";
import type { ActivityItem, Today } from "../lib/types.ts";
import { ButtonLink } from "../ui/Button.tsx";
import { Skeleton } from "../ui/bits.tsx";
import { ChouettePixel } from "../landing/accueil/ChouettePixel.tsx";
import { IconDownload, IconKey } from "../ui/Icon.tsx";
import { LoadError, PageHeader } from "./common.tsx";

const STATE: Record<string, { ton?: "ok" | "warn" | "err" | "or"; label: string }> = {
  reserved: { ton: "or", label: "Demandée" },
  running: { ton: "or", label: "En cours" },
  done: { ton: "ok", label: "Terminée" },
  error: { ton: "err", label: "Échec" },
  cancelled: { label: "Annulée" },
  refunded: { label: "Non démarrée" },
};
const PLATFORM: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", x: "X", twitter: "X", fichier: "Fichier importé" };
const LIMIT = 50;

/** Aucune conversion : la prochaine action dépend des jetons RÉELS du compte. */
function Empty({ hasActiveKey }: { hasActiveKey: boolean | null }) {
  return (
    <div className="es-attente" data-vide="">
      <h2 className="es-carte-nom">Aucune conversion pour l’instant</h2>
      <p className="es-texte">Chaque conversion s'inscrira ici, quel que soit l'accès utilisé. Aujourd'hui, elles partent du raccourci iPhone.</p>
      {hasActiveKey === false && (
        <div className="es-actions"><ButtonLink to="/dashboard/cles" variant="primary" icon={<IconKey size={18} />}>Créer mon jeton</ButtonLink></div>
      )}
      {hasActiveKey && (
        <div className="es-actions">
          <ButtonLink to="/installer" variant="primary" icon={<IconDownload size={18} />}>Installer le raccourci</ButtonLink>
          <Link to="/dashboard" className="es-lien">Reprendre le guide</Link>
        </div>
      )}
    </div>
  );
}

export default function Activity() {
  useDocumentTitle("Activité");
  const me = useMe();
  const res = useResource<{ items: ActivityItem[]; today: Today }>(`/api/activity?limit=${LIMIT}`, 10_000);
  const items = res.data?.items ?? [];
  const q = res.data ? quotaView(res.data.today) : null;
  const latest = items[0];
  // La chouette pixel, posée sur la carte : elle se concentre pendant une conversion en cours, s'attriste si la dernière
  // a échoué ; sinon elle regarde (et finit par s'endormir).
  const humeur = latest && (latest.state === "reserved" || latest.state === "running") ? "concentree" : latest?.state === "error" ? "triste" : "neutre";
  return (
    <div>
      <PageHeader title="Activité" lead="Format, état et date de tes conversions. Ni lien ni titre n'est enregistré.">
        {/* Place réservée pendant le chargement : la liste ne descend pas quand le quota arrive (aucun décalage). */}
        <p className="es-puce es-puce--sans es-puce--texte tabular min-w-36" data-quota-jour={q ? "" : undefined}>
          {q
            ? <>Aujourd'hui : <b className="font-semibold">{q.used}</b>{q.unlimited ? ", sans limite" : ` sur ${q.limit}`}</>
            : <span className="inline-block h-3 w-28 rounded-full bg-sand/70" aria-hidden />}
        </p>
      </PageHeader>
      <section className="es-carte es-carte--perchee mt-7" aria-label="Conversions récentes">
        <ChouettePixel humeur={humeur} taille={60} className="es-chouette es-chouette--gauche" />
        {res.loading && !res.data ? (
          <div className="grid gap-4" aria-busy="true" aria-label="Chargement de l'activité">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-6 py-1">
                <Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-12" /><Skeleton className="ml-auto h-6 w-24 rounded-full" />
              </div>
            ))}
          </div>
        ) : res.error && !res.data ? (
          <LoadError onRetry={() => void res.reload()}>
            Ton activité n'a pas pu être chargée : le serveur n'a pas répondu. Rien n'est perdu.
          </LoadError>
        ) : items.length === 0 ? (
          <Empty hasActiveKey={me.data ? me.data.keys.active > 0 : null} />
        ) : (
          <div className="overflow-x-auto">
            <table className="es-table">
              <caption className="sr-only">Conversions récentes</caption>
              <thead>
                <tr><th scope="col">Date</th><th scope="col">Format</th><th scope="col" className="hidden sm:table-cell">Source</th><th scope="col">État</th></tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} data-ligne="conversion" data-id={i.id}>
                    <td className="tabular">{fmtDateTime(i.createdAt)}</td>
                    <td className="es-format">{i.fmt}</td>
                    <td className="hidden text-fg-2 sm:table-cell">{i.platform ? PLATFORM[i.platform] ?? i.platform : "—"}{i.source === "outils" && <span className="ml-1.5 text-fg-2">· Tools</span>}</td>
                    <td>
                      <span className="es-puce" data-ton={STATE[i.state]?.ton}>{STATE[i.state]?.label ?? i.state}</span>
                      {i.errorMessage && <p className="es-table-erreur">{i.errorMessage}</p>}
                      {/* Code stable (docs/ERREURS.md) : à citer en signalant un problème. */}
                      {i.state === "error" && i.errorCode && <p className="es-table-code">Code : <code>{i.errorCode}</code></p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {items.length > 0 && (
        <p className="es-note mt-3">
          {items.length >= LIMIT ? `Les ${LIMIT} conversions les plus récentes sont affichées. ` : ""}
          Les durées de conservation sont détaillées dans <Link to="/confidentialite">Confidentialité</Link>.
        </p>
      )}
    </div>
  );
}
