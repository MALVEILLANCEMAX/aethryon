// Guide « Bien démarrer » de l'accueil de l'espace personnel. Les états viennent de lib/onboarding.ts
// (données réelles du serveur uniquement). Ici : l'affichage progressif. L'étape en cours est ouverte ;
// les étapes faites se replient sur une ligne qui dit ce que le serveur a constaté ; quand tout est prêt,
// le guide devient une courte bande « Tout est prêt » que l'on peut rouvrir. Préférence locale (confort) :
// guide masqué par l'utilisateur. Clavier : chaque étape est un bouton de divulgation (aria-expanded).
// « Les ailes » (2026-10-30, espace.css) : la carte cousue de points d'or, le fil des étapes en frise de points (or sous
// une étape faite), l'étape en cours sur un pas de ton (aucune carte dans la carte), les tuiles des produits, des pilules ;
// une phrase par étape. La première conversion est saluée par la médaille frappée du sceau (le « fichier prêt » de
// l'accueil) : la chouette pixel, elle, est dans « Aujourd'hui ».
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "../../lib/cn.ts";
import { useCalm } from "../../lib/hooks.ts";
import { DUR, EASE } from "../../lib/motion.ts";
import { fmtRelative } from "../../lib/format.ts";
import { MENU, SHORTCUT_NAME } from "../../lib/brand.ts";
import { ICLOUD_REL } from "../../lib/shortcut.ts";
import { readPref, writePref } from "../../lib/prefs.ts";
import { STEP_ORDER, type Guide as GuideData, type StepId, type StepState } from "../../lib/onboarding.ts";
import type { ActivityItem, PublicConfig } from "../../lib/types.ts";
import { Button, ButtonA, ButtonLink } from "../../ui/Button.tsx";
import { Skeleton, StatusDot } from "../../ui/bits.tsx";
import { Medaille } from "../../ui/egide/Egide.tsx";
import { IconAlert, IconArrowRight, IconArrowUpRight, IconCheck, IconChevron, IconDownload, IconKey, IconUser, ShortcutTile } from "../../ui/Icon.tsx";
import { IconeProduit } from "../../ui/brand/IconeProduit.tsx";
import { InstallQr } from "../../ui/InstallQr.tsx";
import { PLATFORM_NAME, StepMarker } from "./parts.tsx";
import { EXTENSION_AVAILABLE, EXTENSION_PAGE, EXTENSION_STATUS } from "../../lib/extension.ts";
import { DISCORD_PUBLIC, DISCORD_STATUS } from "../../lib/discord.ts";

/** Lien autonome (hors phrase) : cible tactile de 44 px (espace.css, .es-lien). */
const standalone = "es-lien";
/** Bouton qui peut passer à la ligne sous 640 px plutôt que de déborder. */
const wrapBtn = "h-auto min-h-12 whitespace-normal py-2 text-left leading-tight sm:whitespace-nowrap";

export const STEP_TITLE: Record<StepId, string> = {
  acces: "Choisir ta façon d'utiliser AETHRYON",
  raccourci: "Installer le raccourci",
  conversion: "Ta première conversion",
  activite: "Retrouver ton activité",
};
const STATE_LABEL: Record<StepState, string> = { done: "Fait", current: "En cours", todo: "À venir" };

/** Prochaine action, en une phrase courte (sous le titre de la page). */
export function nextStepPhrase(g: GuideData): string {
  switch (g.current) {
    case "acces": return "choisir ta façon d'utiliser AETHRYON";
    case "raccourci": return g.noActiveKey ? "créer un nouveau jeton" : g.replaced ? "coller ton nouveau jeton dans le raccourci" : "installer le raccourci";
    case "conversion": return "ta première conversion";
    case "activite": return "retrouver ton activité";
    default: return "";
  }
}

const quoted = (s: string) => `« ${s} »`;
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

interface Props {
  userId: string;
  guide: GuideData | null;
  /** Jetons ou activité illisibles : l'avancement ne peut pas être vérifié. */
  failed: boolean;
  onRetry: () => void;
  keysActive: boolean;
  icloudUrl: string | null;
  platforms?: PublicConfig["platforms"];
  /** Conversion en cours (suivi en direct). */
  busy: boolean;
  /** Première conversion détectée, à saluer une seule fois (sinon null). */
  moment: ActivityItem | null;
  /** L'historique chargé est tronqué : le nombre affiché est un minimum. */
  countIsFloor: boolean;
}

export function Guide(props: Props) {
  const { userId, guide, failed, onRetry } = props;
  const [hidden, setHidden] = useState(() => readPref(userId, "guide-masque") === "1");
  const [reopened, setReopened] = useState(false);

  if (!guide) {
    if (failed) {
      return (
        <section aria-labelledby="guide-title" className="es-carte" data-guide="erreur">
          <h2 id="guide-title" className="es-carte-titre">Bien démarrer</h2>
          <div className="es-erreur">
            <p role="alert">
              <IconAlert size={18} />
              <span>Ton avancement n'a pas pu être vérifié : le serveur n'a pas répondu. Tes jetons et ton activité ne sont pas touchés.</span>
            </p>
            <Button variant="secondary" size="sm" onClick={onRetry}>Réessayer</Button>
          </div>
        </section>
      );
    }
    return <GuideSkeleton />;
  }

  if (guide.ready) {
    return (
      <section aria-labelledby="guide-title" className={props.moment ? "es-carte" : "es-tuile"} data-guide="pret">
        <div className="es-pret">
          {props.moment ? (
            <span className="flex-none" data-moment=""><Medaille taille={44} sceau frappe /></span>
          ) : (
            <span aria-hidden className="es-coche"><IconCheck size={20} /></span>
          )}
          <div className="es-pret-texte">
            <h2 id="guide-title" className={props.moment ? "es-carte-nom" : "es-carte-titre"}>
              {props.moment ? "Première conversion terminée !" : "Tout est prêt"}
            </h2>
            <p className="es-texte mt-1" role={props.moment ? "status" : undefined}>
              {props.moment
                ? `Tout est prêt. Vérifie sur ton iPhone que ${props.moment.fmt === "mp3" ? "le fichier est bien dans Fichiers" : "la vidéo est bien dans Photos"}.`
                : "Raccourci relié, première conversion faite."}
            </p>
          </div>
          <Button variant="quiet" size="sm" aria-expanded={reopened} aria-controls="guide-etapes"
            trailing={<IconChevron size={16} className={cn("transition-transform duration-300 motion-reduce:transition-none", reopened && "rotate-180")} />}
            onClick={() => setReopened((v) => !v)}>
            {reopened ? "Masquer les étapes" : "Revoir les étapes"}
          </Button>
        </div>
        <div id="guide-etapes">
          {reopened && <div className="mt-6"><Steps {...props} guide={guide} /></div>}
        </div>
      </section>
    );
  }

  const toggleHidden = () => {
    const next = !hidden;
    writePref(userId, "guide-masque", next ? "1" : null);
    setHidden(next);
  };
  return (
    <section aria-labelledby="guide-title" className="es-carte" data-guide="en-cours">
      <div className="es-guide-tete">
        <div className="grid gap-2.5">
          <h2 id="guide-title" className="es-carte-nom">Bien démarrer</h2>
          <Progress done={guide.doneCount} />
        </div>
        {/* Sous 400 px, le texte visible se réduit au verbe ; le nom accessible reste complet (et le contient). */}
        <Button variant="quiet" size="sm" className="-mr-2 shrink-0" aria-label={hidden ? "Afficher le guide" : "Masquer le guide"} aria-expanded={!hidden} aria-controls="guide-etapes" onClick={toggleHidden}>
          {hidden ? "Afficher" : "Masquer"}<span className="hidden min-[400px]:inline">{"\u00a0"}le guide</span>
        </Button>
      </div>
      <div id="guide-etapes">
        {hidden ? (
          <p className="es-texte" data-guide-masque="">
            Guide masqué. Prochaine étape : <span className="font-medium text-ink">{STEP_TITLE[guide.current!]}</span>.
          </p>
        ) : (
          <Steps {...props} guide={guide} />
        )}
      </div>
    </section>
  );
}

/** Avancement : quatre traits (les étapes vérifiables), d'or une fois faites ; le texte dit la même chose. */
function Progress({ done }: { done: number }) {
  return (
    <p className="es-progres" data-progress={done}>
      <span aria-hidden className="es-progres-points">
        {STEP_ORDER.map((id, i) => <span key={id} data-on={i < done ? "" : undefined} />)}
      </span>
      <span className="tabular whitespace-nowrap">{done} {done > 1 ? "étapes faites" : "étape faite"} sur 4</span>
      <span className="es-note">Elles se cochent seules.</span>
    </p>
  );
}

export function GuideSkeleton() {
  return (
    <section aria-busy="true" aria-label="Bien démarrer, chargement" className="es-carte" data-guide="chargement">
      <Skeleton className="h-7 w-48" />
      <div className="grid gap-6">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-4">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <Skeleton className={cn("h-5", i === 1 ? "w-2/3" : "w-1/2")} />
          </div>
        ))}
      </div>
    </section>
  );
}

// ---- Étapes ------------------------------------------------------------------------------------

function Steps(props: Props & { guide: GuideData }) {
  const { guide } = props;
  const calm = useCalm();
  const cur = guide.current;
  const [open, setOpen] = useState<Partial<Record<StepId, boolean>>>(() => (cur ? { [cur]: true } : {}));
  const heads = useRef<Partial<Record<StepId, HTMLButtonElement | null>>>({});
  // L'étape en cours change (le serveur a constaté un progrès) : elle s'ouvre, les autres se replient.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setOpen(cur ? { [cur]: true } : {});
  }, [cur]);
  const toggle = (id: StepId) => setOpen((o) => ({ ...o, [id]: !o[id] }));
  const goTo = (id: StepId) => {
    setOpen((o) => ({ ...o, [id]: true }));
    window.requestAnimationFrame(() => heads.current[id]?.focus());
  };

  const content = stepContent(props, goTo);
  return (
    <ol className="es-etapes" aria-label="Étapes pour bien démarrer">
      {STEP_ORDER.map((id, i) => {
        const state = guide.steps[id];
        const isOpen = !!open[id];
        const c = content[id];
        return (
          <li key={id} className="es-etape" data-step={id} data-state={state}>
            {/* le fil : une frise de points, d'or sous une étape faite */}
            <span aria-hidden className="es-etape-fil" />
            <StepMarker state={state} n={i + 1} className="absolute left-0 top-1" label={`Étape ${i + 1} : ${STATE_LABEL[state].toLowerCase()}`} />
            <h3>
              <button
                ref={(el) => { heads.current[id] = el; }}
                type="button"
                aria-expanded={isOpen}
                aria-controls={`etape-${id}`}
                onClick={() => toggle(id)}
                className="es-etape-bouton"
              >
                <span className="es-etape-nom">{STEP_TITLE[id]}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {/* Doublon visuel du repère (image nommée « Étape n : … ») : hors du nom du bouton. */}
                  <span aria-hidden className="es-etape-etat">{STATE_LABEL[state]}</span>
                  <IconChevron size={16} aria-hidden className={cn("text-fg-2 transition-transform duration-300 motion-reduce:transition-none", isOpen && "rotate-180")} />
                </span>
              </button>
            </h3>
            {!isOpen && c.summary && <p className="es-etape-resume" data-summary="">{c.summary}</p>}
            <div id={`etape-${id}`}>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    key="corps"
                    initial={calm ? false : { height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={calm ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0 }}
                    transition={{ duration: DUR.component, ease: EASE.soft }}
                    className="es-etape-ouvert overflow-hidden"
                  >
                    <div className="es-etape-corps">{c.body}</div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </li>
        );
      })}
      <AccountLandmark />
    </ol>
  );
}

/** Étape 5 : repère toujours accessible (aucune donnée du serveur ne peut la « cocher »). */
function AccountLandmark() {
  return (
    <li className="es-etape pb-0" data-step="compte" data-state="repere">
      <span aria-hidden className="es-repere es-repere--compte absolute left-0 top-1"><IconUser size={17} /></span>
      <h3 className="flex min-h-11 items-center justify-between gap-3">
        <span className="es-etape-nom">Gérer ton compte</span>
        <span className="es-etape-etat">À tout moment</span>
      </h3>
      <ul className="es-liens" aria-label="Gérer ton compte">
        <li><Link to="/dashboard/compte" className={standalone}>Connexion et mot de passe</Link></li>
        <li><Link to="/dashboard/cles" className={standalone}>Mes jetons</Link></li>
        <li><a href="/api/account/export" download="youtube-converter-mes-donnees.json" className={standalone}>Exporter mes données</a></li>
        <li><Link to="/confidentialite#donnees" className={standalone}>Données et suppression</Link></li>
      </ul>
    </li>
  );
}

// ---- Contenu de chaque étape (textes et actions selon l'état réel) ------------------------------

const PLATFORM_KEYS = [["youtube", "YouTube"], ["tiktok", "TikTok"], ["twitter", "X"]] as const;

function stepContent(p: Props & { guide: GuideData }, goTo: (id: StepId) => void): Record<StepId, { summary: ReactNode; body: ReactNode }> {
  const g = p.guide;
  const s = g.steps;
  const latest = g.latest;
  const suspended = PLATFORM_KEYS.filter(([k]) => p.platforms?.[k] === false).map(([, n]) => n);
  const names = g.activeKeys.map((k) => quoted(k.name || "Sans nom"));

  return {
    acces: {
      summary: s.acces === "done"
        ? "Raccourci iPhone : ton compte a un jeton."
        : EXTENSION_AVAILABLE
          ? DISCORD_PUBLIC
            ? "Le raccourci iPhone, l'extension pour ordinateur et le bot Discord sont disponibles."
            : "Le raccourci iPhone et l'extension pour ordinateur sont disponibles ; le bot Discord est en développement."
          : DISCORD_PUBLIC
            ? "Le raccourci iPhone et le bot Discord sont disponibles ; l'extension est en développement."
            : "Le raccourci iPhone est disponible ; l'extension et le bot Discord sont en développement.",
      body: (
        <>
          <p>Un compte : le même quota et le même historique partout.</p>
          <ul className="es-acces" aria-label="Façons d'utiliser AETHRYON" data-access-choice="">
            <AccessRow icon={<IconeProduit produit="iphone" size={40} />} name="Raccourci iPhone" status="Disponible" dot="ready" featured
              desc="Depuis la feuille de partage." id="ios"
              action={s.raccourci === "done" ? null : <Button variant="primary" size="sm" trailing={<IconArrowRight size={16} />} onClick={() => goTo("raccourci")}>Utiliser l'iPhone</Button>} />
            <AccessRow icon={<IconeProduit produit="web" size={40} />} name="Espace web" status="Tu es ici" dot="ready" id="web"
              desc="Jetons, quota et activité." />
            <AccessRow icon={<IconeProduit produit="extension" size={40} />} name="Extension navigateur" status={EXTENSION_STATUS.label} dot={EXTENSION_STATUS.state} id="extension"
              desc={EXTENSION_AVAILABLE ? "Un bouton sous chaque vidéo, dans Chrome, Edge ou Brave." : "Pas encore installable."}
              action={EXTENSION_AVAILABLE ? <ButtonLink to={EXTENSION_PAGE} variant="secondary" size="sm">Installer</ButtonLink> : null} />
            <AccessRow icon={<IconeProduit produit="discord" size={40} />} name="Bot Discord" status={DISCORD_STATUS.label} dot={DISCORD_STATUS.state} id="discord"
              desc={DISCORD_PUBLIC ? "/convert, sur tes serveurs ou en message privé." : "Pas encore ouvert."}
              action={DISCORD_PUBLIC ? <ButtonLink to="/dashboard/discord" variant="secondary" size="sm">Ajouter le bot</ButtonLink> : null} />
          </ul>
        </>
      ),
    },

    raccourci: {
      summary: s.raccourci === "done" && g.usedKey
        ? `Raccourci relié : ${quoted(g.usedKey.name || "Sans nom")} a servi ${fmtRelative(g.usedKey.lastUsedAt)}.`
        : g.noActiveKey ? "Aucun jeton actif : crée-en un nouveau."
        : g.replaced ? "Ton nouveau jeton n'a pas encore servi."
        : "Un jeton personnel relie le raccourci à ton compte.",
      body: (
        <>
          {!p.keysActive && <p className="es-texte--alerte">Le service de conversion n'accepte pas encore les jetons personnels : cette étape se cochera après son ouverture.</p>}
          <ol className="es-sous-etapes" aria-label="Installer le raccourci">
            <SubStep n={1} state={g.sub.create} title="Crée ton jeton">
              {g.sub.create === "done" ? (
                <p>{names.length === 1 ? `Jeton actif : ${names[0]}.` : `${names.length} jetons actifs : ${names.join(" et ")}.`}</p>
              ) : (
                <>
                  <p>{g.noActiveKey ? "Tes jetons précédents sont révoqués ou expirés : crée-en un nouveau." : "Il ne s'affiche qu'une fois."}</p>
                  <ButtonLink to="/dashboard/cles" variant="primary" size="sm" className="mt-3" icon={<IconKey size={17} />}>Créer mon jeton</ButtonLink>
                </>
              )}
            </SubStep>
            <SubStep n={2} state={g.sub.copy} title="Copie-le">
              {g.sub.copy === "done" ? (
                <p>Copié et collé : le service de conversion l'a bien reçu.</p>
              ) : (
                <p>Perdu ? Régénère-le dans <Link to="/dashboard/cles">Mes jetons</Link> (l'ancien cesse de fonctionner).</p>
              )}
            </SubStep>
            <SubStep n={3} state={g.sub.install} title="Installe le raccourci et colle ton jeton">
              {g.sub.install === "done" && g.usedKey ? (
                <p>Ton raccourci s'est connecté {fmtRelative(g.usedKey.lastUsedAt)}.</p>
              ) : (
                <>
                  {g.replaced ? (
                    <p>Ton jeton actuel n'a pas encore servi. Remplace l'ancien dans le raccourci : app Raccourcis, appui long sur {quoted(SHORTCUT_NAME)}, puis Modifier. Ou réinstalle-le.</p>
                  ) : (
                    <p>Sur ton iPhone : à l'import, Raccourcis te demande le jeton. Colle-le.</p>
                  )}
                  <div className="es-actions mt-3">
                    {p.icloudUrl ? (
                      <ButtonA href={p.icloudUrl} rel={ICLOUD_REL} variant={g.sub.install === "current" ? "primary" : "secondary"} className={wrapBtn}
                        icon={<ShortcutTile size={20} className="shrink-0" />} trailing={<IconArrowUpRight size={16} className="hidden sm:block" />} data-install="icloud">
                        Installer dans Raccourcis
                      </ButtonA>
                    ) : (
                      <ButtonLink to="/installer" variant={g.sub.install === "current" ? "primary" : "secondary"} className={wrapBtn} icon={<IconDownload size={18} className="shrink-0" />} data-install="parcours">
                        Installer le raccourci
                      </ButtonLink>
                    )}
                    {p.icloudUrl && <Link to="/installer" className={standalone}>Parcours guidé pas à pas</Link>}
                  </div>
                  {/* Ordinateur : on n'installe pas le raccourci ici ; le QR code ouvre le guide sur l'iPhone. */}
                  <div className="es-qr mt-4" data-guide-qr="">
                    <InstallQr url={`${window.location.origin}/installer`} className="size-[104px] shrink-0" />
                    <p>Sur ordinateur ? Scanne ce code avec ton iPhone : le guide d'installation s'y ouvre.</p>
                  </div>
                </>
              )}
            </SubStep>
          </ol>
        </>
      ),
    },

    conversion: {
      summary: s.conversion === "done" && g.latestDone
        ? `Conversion ${g.latestDone.fmt.toUpperCase()}${g.latestDone.platform ? ` depuis ${PLATFORM_NAME[g.latestDone.platform] ?? g.latestDone.platform}` : ""} terminée ${fmtRelative(g.latestDone.finishedAt ?? g.latestDone.createdAt)}.`
        : "Depuis la feuille de partage de l'iPhone.",
      body: (
        <>
          <p>
            Dans YouTube, TikTok ou X, touche Partager, puis {quoted(SHORTCUT_NAME)}, et choisis {quoted(MENU.mp4)} ou {quoted(MENU.mp3)}.
          </p>
          {suspended.length > 0 && (
            <p className="es-texte--alerte">En ce moment, {suspended.join(" et ")} {suspended.length > 1 ? "sont suspendus" : "est suspendu"} sur le service.</p>
          )}
          {s.conversion !== "done" && p.busy && (
            <p className="es-direct"><StatusDot tone="busy" />Une conversion est en cours sur le serveur.</p>
          )}
          {s.conversion !== "done" && !p.busy && latest?.state === "error" && (
            <div className="es-encart es-encart--erreur">
              <IconAlert size={18} />
              <div>
                <p>Ta dernière tentative a échoué{latest.errorMessage ? ` : ${latest.errorMessage}` : "."}</p>
                {latest.errorCode && <p className="es-note mt-1 wrap-anywhere">Code : <code className="select-all font-mono">{latest.errorCode}</code>. <Link to="/aide">Aide</Link></p>}
              </div>
            </div>
          )}
        </>
      ),
    },

    activite: {
      summary: s.activite === "done"
        ? `${p.countIsFloor ? "Au moins " : ""}${plural(g.conversions, "conversion", "conversions")} dans ton activité.`
        : "Ta première conversion y apparaîtra.",
      body: (
        <>
          <p>Date, format, plateforme et état : jamais le lien ni le titre de la vidéo.</p>
          <Link to="/dashboard/activite" className={standalone}>Ouvrir l'activité<IconArrowRight size={15} /></Link>
        </>
      ),
    },
  };
}

function AccessRow({ id, icon, name, status, dot, desc, action, featured = false }: {
  id: string; icon: ReactNode; name: string; status: string; dot: "ready" | "dev" | "soon"; desc: string; action?: ReactNode; featured?: boolean;
}) {
  return (
    <li data-access={id} data-vedette={featured ? "" : undefined}>
      {/* Tuile du produit (ui/brand/TuileProduit.tsx), la même que sur l'accueil et son panneau. */}
      <span aria-hidden className="es-acces-tuile">{icon}</span>
      <div className="es-acces-texte">
        <p className="es-acces-nom">
          {name}
          <span className="es-puce" data-ton={dot === "ready" ? "ok" : dot === "dev" ? "or" : undefined}>{status}</span>
        </p>
        <p className="es-acces-desc">{desc}</p>
      </div>
      {action}
    </li>
  );
}

function SubStep({ n, state, title, children }: { n: number; state: StepState; title: string; children: ReactNode }) {
  return (
    <li className="es-sous-etape" data-substep={n} data-state={state}>
      <StepMarker state={state} n={n} small label={`Sous-étape ${n} : ${state === "done" ? "faite" : state === "current" ? "à faire" : "plus tard"}`} />
      <div className="min-w-0">
        <p className="es-sous-etape-nom">{title}</p>
        <div className="mt-1">{children}</div>
      </div>
    </li>
  );
}
