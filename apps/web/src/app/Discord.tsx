// Espace personnel › Discord : liaison d'un compte Discord au compte AETHRYON (docs/DISCORD-BOT.md §17, refonte
// visuelle docs/DESIGN.md §8). États RÉELS lus sur /api/discord : liaison fermée sur ce serveur (« pas encore
// ouverte »), compte non lié (bouton « Lier mon compte Discord » → page d'autorisation de Discord, scope identify
// seulement), compte lié (nom, dates, déliaison confirmée). Bannière du retour de Discord (?liaison=…), annoncée aux
// lecteurs d'écran puis retirée de l'adresse.
// Un panneau obsidienne (comme les cartes produit de l'accueil) montre la liaison elle-même : ton compte AETHRYON et
// ton compte Discord, reliés par un fil d'or quand c'est fait, en pointillé sinon. Puis ce que fait le bot (commandes
// RÉELLES, discord/src/v2/commands.ts, quand la conversion est ouverte) et trois repères de confidentialité.
// Compte lié : le profil Discord RÉEL (image de profil relayée par le site, nom d'affichage, @nom d'utilisateur, tenus
// à jour à chaque utilisation du bot) et ce qui en dépend dans AETHRYON (conversions lancées depuis Discord sur 30 jours,
// médias enregistrés, préférences du bot). Bot public (lib/discord.ts) : les deux liens d'ajout RÉELS de Discord.
// Pictogramme NEUTRE « discussion » (lib/platforms.ts) : le logo officiel de Discord est réservé à la présentation du
// bot. Aucune donnée inventée.
// V3 (2026-10-14) : l'ajout du bot SUR TON COMPTE passe devant (grande carte), le serveur reste une option discrète ;
// la déliaison devient un lien sobre (toujours confirmée) ; ce que le bot voit et conserve, et la livraison des
// fichiers, sont repliés sous une question.
// « Les ailes » (2026-10-30, espace.css) : la carte cousue de points d'or ; la liaison dessinée par une frise de points
// (d'or une fois liés) entre ta tuile — la chouette pixel, contente quand le compte est lié — et celle de Discord ;
// les commandes en tuiles ; le bouton aux couleurs de Discord (docs/MARQUES.md) ; ailleurs, la bulle neutre.
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { api } from "../lib/api.ts";
import { DISCORD_CONVERTS, DISCORD_INSTALL, DISCORD_MEDIA, DISCORD_PUBLIC } from "../lib/discord.ts";
import { fmtDate, fmtRelative } from "../lib/format.ts";
import { useDocumentTitle, useMe } from "../lib/hooks.ts";
import { invalidate, useResource } from "../lib/store.ts";
import type { DiscordActivity, DiscordLink, DiscordStatus } from "../lib/types.ts";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { IconArrowUpRight, IconLock, IconShield, IconTrash } from "../ui/Icon.tsx";
import { Skeleton } from "../ui/bits.tsx";
import { BoutonDiscord } from "../ui/brand/BoutonDiscord.tsx";
import { ChouettePixel, type Humeur } from "../landing/accueil/ChouettePixel.tsx";
import { IconeProduit } from "../ui/brand/IconeProduit.tsx";
import { PlatformGlyph } from "../ui/brand/PlatformGlyph.tsx";
import { Icone } from "../ui/egide/Egide.tsx";
import { DiscordAvatar } from "../ui/DiscordAvatar.tsx";
import { useToast } from "../ui/Toasts.tsx";
import { LoadError, PageHeader, toastError } from "./common.tsx";
import { LEGAL_PUBLISHED } from "../lib/legal.tsx";


type Tone = "info" | "ok" | "warn" | "bad";
/** Retour de Discord (account, GET /api/discord/callback → ?liaison=…). */
export const RESULTS: Record<string, { tone: Tone; title: string; text: string }> = {
  ok: { tone: "ok", title: "Liaison réussie", text: "Le bot AETHRYON reconnaît maintenant ton compte Discord." },
  annulee: { tone: "info", title: "Liaison annulée", text: "Tu as annulé sur la page de Discord : rien n'a été lié." },
  expiree: {
    tone: "warn", title: "La demande de liaison a expiré",
    text: "Une demande est valable 10 minutes, une seule fois, depuis la session qui l'a lancée. Recommence : c'est immédiat.",
  },
  "deja-liee": {
    tone: "bad", title: "Ce compte Discord est déjà lié à un autre compte AETHRYON",
    text: "Délie-le depuis cet autre compte, ou choisis un autre compte Discord sur la page de Discord.",
  },
  "autre-discord": { tone: "warn", title: "Ton compte est déjà lié à un autre compte Discord", text: "Délie-le ci-dessous pour en lier un autre." },
  echec: { tone: "bad", title: "Discord n'a pas répondu comme prévu", text: "Rien n'a été lié. Réessaie dans quelques instants." },
  fermee: { tone: "info", title: "La liaison n'est pas encore ouverte", text: "Rien n'a été lié." },
};

/** Commandes RÉELLES du bot (discord/src/v2/commands.ts), quand la conversion est ouverte : libellé court et pictogramme
 *  (le détail reste dans la description de chaque commande, affichée par Discord). */
const COMMANDS: { name: string; text: string; icon: "video" | "son" | "gif" | "biblio" | "info" | "ciseaux"; media?: true }[] = [
  { name: "/convert", text: "MP4 ou MP3", icon: "video" },
  { name: "/audio", text: "Le son, en MP3", icon: "son" },
  { name: "/preview", text: "Aperçu privé", icon: "info", media: true },
  { name: "/clip", text: "Un extrait", icon: "ciseaux", media: true },
  { name: "/gif", text: "Un GIF", icon: "gif", media: true },
  { name: "/saved", text: "Ta bibliothèque", icon: "biblio", media: true },
];

type LinkState = "lie" | "non-lie" | "fermee" | "chargement";

/** Le fil entre les deux comptes : une frise de points, d'or une fois liés (le cadenas au milieu), éteinte sinon. */
function Wire({ state }: { state: LinkState }) {
  const linked = state === "lie";
  return (
    <span className="es-fil" data-lie={linked ? "" : undefined} aria-hidden>
      <span className="es-fil-points">{Array.from({ length: 11 }, (_, i) => <span key={i} />)}</span>
      <span className="es-fil-noeud">{linked ? <IconLock size={13} /> : <i />}</span>
    </span>
  );
}

/** Nom montré pour le compte Discord : le nom d'affichage s'il existe, sinon le nom d'utilisateur. */
const shownName = (d: DiscordLink) => d.displayName || d.name;

/** L'humeur de la chouette d'après l'état RÉEL de la liaison (et le retour de Discord, quand il y en a un). */
function humeurLiaison(state: LinkState, retour: string | null): Humeur {
  if (retour === "ok") return "joie";
  if (retour === "echec" || retour === "deja-liee") return "triste";
  if (retour === "expiree" || retour === "autre-discord") return "perplexe";
  return state === "lie" ? "contente" : state === "non-lie" ? "curieuse" : "neutre";
}

/** La liaison en image : ton compte AETHRYON (la chouette pixel), le fil, ton compte Discord (image et nom réels). */
function LinkDiagram({ state, name, discord, retour }: { state: LinkState; name: string; discord: DiscordLink | null; retour: string | null }) {
  return (
    <div className="es-schema" aria-hidden>
      <span className="es-noeud">
        <span className="es-noeud-tuile"><ChouettePixel humeur={humeurLiaison(state, retour)} taille={40} className="es-chouette--libre" /></span>
        <span className="es-noeud-texte"><b>AETHRYON</b><span>{name}</span></span>
      </span>
      <Wire state={state} />
      <span className="es-noeud" data-attente={state !== "lie" ? "" : undefined}>
        {discord ? (
          <span className="es-noeud-tuile is-avatar">
            <DiscordAvatar version={discord.avatarVersion} name={shownName(discord)} size={62} />
            <span className="es-noeud-insigne"><PlatformGlyph id="discord" size={13} /></span>
          </span>
        ) : <span className="es-noeud-tuile"><PlatformGlyph id="discord" size={24} /></span>}
        <span className="es-noeud-texte">
          <b>{discord ? shownName(discord) : "Discord"}</b>
          <span>{discord ? `@${discord.name}` : state === "fermee" ? "Pas encore ouverte" : "À relier"}</span>
        </span>
      </span>
    </div>
  );
}

const PREF_FMT: Record<string, string> = { mp4: "MP4", mp3: "MP3" };
const PREF_QUALITY: Record<string, string> = { auto: "qualité auto", "1080": "1080p au plus", "720": "720p au plus" };
const PREF_VISIBILITY: Record<string, string> = { private: "résultat privé", share: "partage proposé" };

/** Ce qui est relié à Discord dans AETHRYON : chiffres RÉELS lus sur /api/discord (account, discord.activity). */
function ActivityStrip({ a }: { a: DiscordActivity }) {
  const fmt = PREF_FMT[a.prefs.fmt] ?? a.prefs.fmt.toUpperCase();
  const prefs = [fmt, a.prefs.fmt === "mp4" ? PREF_QUALITY[a.prefs.quality] : null, PREF_VISIBILITY[a.prefs.visibility]].filter(Boolean).join(", ");
  return (
    <dl className="es-stats" data-discord-activite="">
      <div>
        <dt>Depuis Discord, 30 derniers jours</dt>
        <dd><b data-stat="conversions">{a.conversions30d.toLocaleString("fr-FR")}</b>{a.conversions30d > 1 ? " conversions" : " conversion"}</dd>
      </div>
      <div>
        <dt>Bibliothèque <code>/saved</code></dt>
        <dd><b data-stat="saved">{a.saved.toLocaleString("fr-FR")}</b>{a.saved > 1 ? " médias enregistrés" : " média enregistré"}</dd>
      </div>
      <div>
        <dt>Préférences du bot <code>/settings</code></dt>
        <dd className="is-texte" data-stat="prefs">{prefs}</dd>
      </div>
    </dl>
  );
}

/** Ajout du bot : les deux liens RÉELS de Discord (lib/discord.ts), ouverts dans un nouvel onglet. Le compte personnel
 *  d'abord (aucune permission sur un serveur, le bot te suit partout) ; le serveur ensuite, en une ligne. Bot déjà en
 *  service (compte lié ET utilisé) : une seule ligne discrète, pour l'ajouter ailleurs. */
function Install({ compact }: { compact: boolean }) {
  const go = <span className="sr-only"> (discord.com, nouvel onglet)</span>;
  if (compact) {
    return (
      <section aria-labelledby="discord-ajouter" className="es-ajout-compact" data-ajouter="">
        <h2 id="discord-ajouter">Ajouter le bot ailleurs</h2>
        <a href={DISCORD_INSTALL.user} target="_blank" rel="noopener noreferrer" data-install="user">Sur ton compte<IconArrowUpRight size={14} />{go}</a>
        <a href={DISCORD_INSTALL.guild} target="_blank" rel="noopener noreferrer" data-install="guild">Sur un serveur<IconArrowUpRight size={14} />{go}</a>
      </section>
    );
  }
  return (
    <section aria-labelledby="discord-ajouter" className="es-section" data-ajouter="">
      <h2 id="discord-ajouter" className="es-groupe">Ajouter le bot</h2>
      <div className="es-ajout">
        <a href={DISCORD_INSTALL.user} target="_blank" rel="noopener noreferrer" className="es-ajout-principal" data-install="user">
          <IconeProduit produit="discord" size={48} />
          <span className="es-ajout-texte">
            <span className="es-puce" data-ton="or">Conseillé</span>
            <b>Sur ton compte Discord</b>
            <span>Tes serveurs et tes messages privés, sans permission sur un serveur.</span>
          </span>
          <span className="es-ajout-go">Ajouter à mon compte<IconArrowUpRight size={15} />{go}</span>
        </a>
        <a href={DISCORD_INSTALL.guild} target="_blank" rel="noopener noreferrer" className="es-ajout-autre" data-install="guild">
          <span><b>Sur un serveur</b>, pour tous ses membres.</span>
          <span>Ajouter à un serveur<IconArrowUpRight size={14} />{go}</span>
        </a>
      </div>
    </section>
  );
}

export default function Discord() {
  useDocumentTitle("Discord");
  const toast = useToast();
  const me = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const st = useResource<DiscordStatus>("/api/discord", 15_000);
  // Résultat du retour de Discord : lu une fois, puis retiré de l'adresse (un rechargement ne le réaffiche pas).
  const [result, setResult] = useState<string | null>(() => new URLSearchParams(location.search).get("liaison"));
  useEffect(() => {
    if (new URLSearchParams(location.search).has("liaison")) navigate({ pathname: location.pathname, hash: location.hash }, { replace: true });
  }, [location.search, location.pathname, location.hash, navigate]);
  const [starting, setStarting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const banner = result ? RESULTS[result] ?? null : null;
  // Retour de Discord : le focus va sur la bannière (lue par les lecteurs d'écran, même présente dès l'affichage).
  const bannerRef = useRef<HTMLDivElement>(null);
  const announced = useRef(false);
  useEffect(() => {
    if (banner && !announced.current) { announced.current = true; bannerRef.current?.focus(); }
  }, [banner]);

  const startLink = async () => {
    setStarting(true);
    setResult(null);
    try {
      const { url } = await api<{ url: string }>("/api/discord/link", { method: "POST" });
      window.location.assign(url); // page d'autorisation de Discord, puis retour ici
    } catch (e) {
      setStarting(false);
      toastError(toast, e, "Liaison impossible");
      void st.reload();
    }
  };

  const unlink = async () => {
    setUnlinking(true);
    try {
      await api("/api/discord/unlink", { method: "POST" });
      setConfirm(false);
      setResult(null);
      toast.show("success", "Compte Discord délié", "Le bot AETHRYON ne reconnaît plus ce compte Discord.");
      invalidate("/api/discord");
    } catch (e) {
      toastError(toast, e, "Déliaison impossible");
    } finally {
      setUnlinking(false);
    }
  };

  // Serveur sans liaison Discord (account plus ancien : /api/discord inconnue, 404) : c'est « pas encore ouverte ».
  const data: DiscordStatus | undefined = st.data ?? (st.error?.status === 404 ? { enabled: false, linked: false, discord: null } : undefined);
  const state: LinkState = data ? (data.linked ? "lie" : data.enabled ? "non-lie" : "fermee") : "chargement";
  const who = me.data?.user.name || me.data?.user.email || "Ton compte";
  const commands = COMMANDS.filter((c) => !c.media || DISCORD_MEDIA);
  return (
    <div data-discord={state}>
      <PageHeader title="Discord" lead={DISCORD_PUBLIC ? "Le bot AETHRYON dans Discord, avec ton compte." : "Relie ton compte Discord au bot AETHRYON."} />

      <div className="es-pile es-pile--large">
        {banner && (
          <div ref={bannerRef} tabIndex={-1} className="rounded-[18px] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-text" data-liaison={result}>
            <Alert tone={banner.tone} title={banner.title} live>
              <p>{banner.text}</p>
            </Alert>
          </div>
        )}

        <section className="es-carte" aria-labelledby="discord-etat" data-dl-panel="">
          <h2 id="discord-etat" className="sr-only">État de la liaison</h2>
          {st.loading && !data ? (
            <div className="grid gap-3" aria-busy="true" aria-label="Chargement de la liaison Discord">
              <Skeleton className="h-7 w-56 max-w-full" /><Skeleton className="h-4 w-full max-w-md" /><Skeleton className="mt-3 h-11 w-60 rounded-full" />
            </div>
          ) : st.error && !data ? (
            <LoadError onRetry={() => void st.reload()}>La liaison Discord n'a pas pu être chargée : le serveur n'a pas répondu. Rien n'a changé.</LoadError>
          ) : data ? (
            <div className="es-liaison">
              <LinkDiagram state={state} name={who} discord={data.linked ? data.discord : null} retour={result} />
              {data.linked && data.discord ? (
                <div className="es-liaison-texte">
                  <span className="es-puce" data-ton="ok">Compte Discord lié</span>
                  <p className="es-carte-nom" data-discord-affichage="">{shownName(data.discord)}</p>
                  <p className="es-arobase" data-discord-nom="">@{data.discord.name}</p>
                  <p className="es-meta">
                    <span>Lié le {fmtDate(data.discord.linkedAt)}</span>
                    <span>{data.discord.lastUsedAt ? `Bot utilisé ${fmtRelative(data.discord.lastUsedAt)}` : "Pas encore utilisé par le bot"}</span>
                  </p>
                  {!data.enabled && <p className="es-texte">La liaison est fermée sur le serveur pour le moment : tu peux tout de même délier ton compte.</p>}
                  <button type="button" className="es-delier" onClick={() => setConfirm(true)}>
                    Délier ce compte Discord<span className="sr-only"> (@{data.discord.name})</span>
                  </button>
                </div>
              ) : !data.enabled ? (
                <div className="es-liaison-texte">
                  <span className="es-puce">Pas encore ouverte</span>
                  <p className="es-carte-nom">La liaison n'est pas encore ouverte</p>
                  <p className="es-texte">Le bot est en développement : tu relieras ton compte ici, en un clic. D'ici là, rien n'est demandé ni conservé.</p>
                </div>
              ) : (
                <div className="es-liaison-texte">
                  <span className="es-puce">Non lié</span>
                  <p className="es-carte-nom">Aucun compte Discord lié</p>
                  <p className="es-texte">
                    {DISCORD_CONVERTS ? "Le bot convertit alors avec ton quota et ton historique. Discord ne transmet que ton identifiant." : "Le bot affiche alors ton quota du jour. Discord ne transmet que ton identifiant."}
                  </p>
                  <div className="es-actions mt-2">
                    <BoutonDiscord onClick={startLink} chargement={starting} disabled={starting} className="min-h-12 text-ui" data-lier-discord="">
                      {starting ? "Ouverture de Discord…" : "Lier mon compte Discord"}
                    </BoutonDiscord>
                  </div>
                </div>
              )}
              {data.linked && data.activity && <ActivityStrip a={data.activity} />}
            </div>
          ) : null}
        </section>

        {DISCORD_PUBLIC && <Install compact={!!(data?.linked && data.discord?.lastUsedAt)} />}

        {DISCORD_CONVERTS && (
          <section aria-labelledby="discord-commandes" className="es-section" data-commandes="">
            <h2 id="discord-commandes" className="es-groupe">Ce que fait le bot</h2>
            <ul className="es-commandes">
              {commands.map((c) => (
                <li key={c.name}><span className="es-tuile-ico" aria-hidden><Icone nom={c.icon} taille="s" /></span><code>{c.name}</code><span>{c.text}</span></li>
              ))}
            </ul>
          </section>
        )}

        <details className="fold" data-conserve="">
          <summary>Ce que le bot voit et conserve</summary>
          <div className="fold-body">
            <ul className="es-reperes">
              <li><span className="es-tuile-ico" aria-hidden><IconShield size={16} /></span><b>Ton identifiant, tes noms et la référence de ton image Discord</b><span>mis à jour quand tu utilises le bot, avec les dates de liaison et de dernier usage. L'image passe par le site, pas par Discord.</span></li>
              <li><span className="es-tuile-ico" aria-hidden><IconLock size={16} /></span><b>Jamais tes messages</b><span>ni ton e-mail, ni tes serveurs ; le jeton de connexion de Discord est jeté dès que ton identifiant est lu.</span></li>
              <li><span className="es-tuile-ico" aria-hidden><IconTrash size={16} /></span><b>Délier efface tout</b><span>tout de suite, comme la suppression du compte. Tes conversions restent dans ton historique.</span></li>
            </ul>
            <p className="mt-4">Avant tout ajout, Discord te montre ce que le bot demande. Sur un serveur, il faut pouvoir le gérer{"\u00a0"}; ses administrateurs règlent le bot avec <code>/config</code>.</p>
            {DISCORD_CONVERTS && (
              <p className="mt-3">
                {DISCORD_MEDIA
                  ? "Le fichier arrive dans la conversation, ou par un lien personnel valable 10 minutes s'il dépasse la limite de Discord. Réponses privées par défaut\u00a0; «\u00a0Partager ici\u00a0» les montre au salon si le serveur le permet."
                  : "Le bot donne un lien de téléchargement personnel, valable 10 minutes. Ses réponses ne sont visibles que par toi."}
              </p>
            )}
            <ul className="es-liens mt-2">
              <li><Link to="/confidentialite" className="es-lien">Confidentialité</Link></li>
              {LEGAL_PUBLISHED && <li><Link to="/conditions" className="es-lien">Conditions d'utilisation</Link></li>}
            </ul>
          </div>
        </details>
      </div>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Délier ton compte Discord ?"
        description={<>Le bot AETHRYON ne reconnaîtra plus {data?.discord ? <>le compte <span className="font-medium text-ink">@{data.discord.name}</span></> : "ce compte Discord"} : il ne pourra plus afficher ton quota ni lancer de conversion, et les liens de téléchargement en attente cesseront de fonctionner. Tes conversions passées restent dans ton historique. Tu pourras le relier à tout moment.</>}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>Annuler</Button>
            <Button variant="danger" loading={unlinking} onClick={unlink}>Délier</Button>
          </>
        }
      />
    </div>
  );
}
