// Jetons API : création (vraie requête serveur), affichage unique du secret, liste, renommage,
// révocation, régénération, vérification. Le secret ne vit que dans l'état React de ce panneau :
// jamais dans localStorage, l'URL, les journaux ou les outils d'analyse ; effacé à la fermeture.
// Les clés de l'extension navigateur (type « extension », docs/EXTENSION.md §7) sont listées à part,
// dans « Extensions connectées » : appareil, date de liaison, dernière utilisation, expiration,
// révocation confirmée. Elles ne comptent pas dans le plafond des jetons du raccourci.
// Les clés du panneau AETHRYON pour Premiere Pro (type « premiere », connectées par la page d'accord
// /premiere/connecter) ont leur propre section, de même forme, affichée SEULEMENT si le compte en a déjà une :
// aucune mention nouvelle de Premiere pour les autres comptes (la case Premiere reste « En développement »).
// « Les ailes » (2026-10-30, espace.css) : la carte cousue de points d'or pour créer ; le jeton révélé sous la chouette
// pixel (joie à la création, clin d'œil une fois copié) ; des lignes simples et repérables (data-ligne), une tuile
// chacune, sans animation de liste (la suppression animée « Liquid Delete Row » se branchera sur elles) ; trois repères
// de sécurité ; « Vérifier un jeton » dans le champ en pilule de l'accueil.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.ts";
import { fmtDate, fmtRelative } from "../lib/format.ts";
import { useConfig, useDocumentTitle, useMe } from "../lib/hooks.ts";
import { invalidate, useResource } from "../lib/store.ts";
import type { ApiKey, CreatedKey } from "../lib/types.ts";
import { ChouettePixel } from "../landing/accueil/ChouettePixel.tsx";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { CopyField } from "../ui/CopyField.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { IconAlert, IconCheck, IconChevron, IconDownload, IconKey, IconLink, IconLock, IconRefresh, IconShield, IconTrash } from "../ui/Icon.tsx";
import { Skeleton } from "../ui/bits.tsx";
import { useToast } from "../ui/Toasts.tsx";
import { KeysNotice } from "../ui/KeysNotice.tsx";
import { LoadError, PageHeader, toastError } from "./common.tsx";
import { EXTENSION_AVAILABLE } from "../lib/extension.ts";

const STATUS = { active: { ton: "ok", label: "Actif" }, revoked: { ton: "err", label: "Révoqué" }, expired: { ton: "warn", label: "Expiré" } } as const;
/** Extensions : une liaison (féminin). */
const EXT_STATUS = { active: { ton: "ok", label: "Connectée" }, revoked: { ton: "err", label: "Révoquée" }, expired: { ton: "warn", label: "Expirée" } } as const;
/** Au plus 3 extensions connectées par compte (contrôlé par le serveur). */
const MAX_EXTENSIONS = 3;
/** Au plus 3 ordinateurs connectés à AETHRYON pour Premiere Pro (contrôlé par le serveur). */
const MAX_PREMIERE = 3;
/** Au plus 3 ordinateurs reliés à AETHRYON Desktop (contrôlé par le serveur). */
const MAX_DESKTOP = 3;
const deviceOf = (k: ApiKey) => k.deviceLabel || k.name.replace(/^(Extension Chrome|Premiere Pro|AETHRYON Desktop) · /, "") || "Appareil inconnu";

/** Textes d'une section d'appareils connectés (extension navigateur ou Premiere Pro). */
interface DeviceTexts { id: string; title: string; lead: string; unit: string; empty: string; srRevoke: string }
const EXTENSION_TEXTS: DeviceTexts = {
  id: "ext-list", title: "Extensions connectées", unit: "appareils", srRevoke: "l'extension sur",
  lead: `${EXTENSION_AVAILABLE ? "Chrome, Edge et Brave" : "Chrome (en développement)"} : ton compte et ton quota. ${MAX_EXTENSIONS} appareils au plus, 30 jours par liaison.`,
  empty: "Aucune extension connectée : relie-la depuis l'extension, l'appareil apparaîtra ici.",
};
const PREMIERE_TEXTS: DeviceTexts = {
  id: "premiere-list", title: "AETHRYON pour Premiere Pro", unit: "ordinateurs", srRevoke: "Premiere Pro sur",
  lead: `Le panneau de Premiere Pro : ton compte et ton quota. ${MAX_PREMIERE} ordinateurs au plus, 30 jours par connexion.`,
  empty: "Aucun ordinateur connecté.",
};
const DESKTOP_TEXTS: DeviceTexts = {
  id: "desktop-list", title: "AETHRYON Desktop", unit: "ordinateurs", srRevoke: "AETHRYON Desktop sur",
  lead: `Reliés depuis ton profil, dans AETHRYON Desktop : ton compte et, pour l'administrateur, le Cloud ; pas les conversions. ${MAX_DESKTOP} ordinateurs au plus, 30 jours par liaison.`,
  empty: "Aucun ordinateur relié.",
};

function Extensions({ items, loading, onRevoke, texts = EXTENSION_TEXTS, max = MAX_EXTENSIONS }: { items: ApiKey[]; loading: boolean; onRevoke: (k: ApiKey) => void; texts?: DeviceTexts; max?: number }) {
  const active = items.filter((k) => k.status === "active").length;
  const sorted = [...items].sort((a, b) => Number(b.status === "active") - Number(a.status === "active"));
  return (
    <section aria-labelledby={texts.id} className="es-section">
      <h2 id={texts.id} className="es-groupe">{texts.title}{!loading && <span className="es-groupe-fin">{active} sur {max} {texts.unit}</span>}</h2>
      <p className="es-note">{texts.lead}</p>
      {loading ? (
        <Skeleton className="h-20 rounded-[18px]" />
      ) : sorted.length === 0 ? (
        <p className="es-vide es-texte">{texts.empty}</p>
      ) : (
        <ul className="es-liste">
          {sorted.map((k) => (
            <li key={k.id} className="es-ligne" data-ligne="appareil" data-id={k.id} data-etat={k.status}>
              <span aria-hidden className="es-tuile-ico hidden sm:grid"><IconLink size={16} /></span>
              <div className="es-ligne-texte">
                <p className="es-ligne-nom">{deviceOf(k)}<span className="es-puce" data-ton={EXT_STATUS[k.status].ton}>{EXT_STATUS[k.status].label}</span></p>
                <p className="es-ligne-meta">
                  <span>Liée le {fmtDate(k.createdAt)}</span>
                  <span>Utilisée {fmtRelative(k.lastUsedAt)}</span>
                  {k.expiresAt && <span>{k.status === "expired" ? "Expirée" : "Expire"} le {fmtDate(k.expiresAt)}</span>}
                  {k.revokedAt && <span>Révoquée le {fmtDate(k.revokedAt)}</span>}
                </p>
              </div>
              {k.status === "active" && (
                <Button size="sm" variant="danger" onClick={() => onRevoke(k)}>
                  Révoquer<span className="sr-only"> {texts.srRevoke} {deviceOf(k)}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Mémoire de session (onglet) : le jeton a été copié pendant cette visite (jamais le jeton lui-même). */
export const COPIED_FLAG = "ytc-jeton-copie";
const markCopied = () => { try { sessionStorage.setItem(COPIED_FLAG, "1"); } catch { /* stockage indisponible */ } };

function Reveal({ created, onClose }: { created: CreatedKey; onClose: () => void }) {
  const toast = useToast();
  const [ack, setAck] = useState(false);
  // La chouette dit ce qui se passe VRAIMENT : joie quand le serveur vient de créer le jeton, clin d'œil une fois copié.
  const [copie, setCopie] = useState(false);
  return (
    <motion.div initial={{ opacity: 0, y: 12, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ type: "spring", stiffness: 300, damping: 28 }}>
      <div className="es-carte es-carte--perchee es-revele" data-jeton-revele="">
        <ChouettePixel humeur={copie ? "clin" : "joie"} saut={1} taille={60} className="es-chouette" />
        <div>
          <h2 className="es-carte-nom">Ton jeton « {created.key.name} » est prêt</h2>
          <p className="es-texte mt-2">Copie-le maintenant : il ne sera <strong>plus jamais affiché</strong>. Le serveur n'en garde qu'une empreinte.</p>
        </div>
        <CopyField
          label="Ton jeton personnel"
          value={created.secret}
          onCopied={() => { markCopied(); setCopie(true); toast.show("success", "Jeton copié", "Colle-le dans la configuration du raccourci."); }}
        />
        <ul>
          <li>Colle-le dans l'app Raccourcis quand elle te le demande, à l'installation.</li>
          <li>Ne l'envoie à personne. En cas de doute, régénère-le : l'ancien cessera de fonctionner.</li>
        </ul>
        <label className="es-coche-ligne">
          <input type="checkbox" checked={ack} onChange={(e) => { setAck(e.target.checked); if (e.target.checked) { markCopied(); setCopie(true); } }} className="check" />
          J'ai copié mon jeton
        </label>
        <div className="es-actions">
          {ack ? (
            <ButtonLink to="/installer" variant="primary" icon={<IconDownload size={18} />} onClick={onClose}>Installer le raccourci</ButtonLink>
          ) : (
            <Button variant="primary" icon={<IconDownload size={18} />} disabled>Installer le raccourci</Button>
          )}
          <Button variant="quiet" onClick={onClose} disabled={!ack}>Terminé</Button>
        </div>
      </div>
    </motion.div>
  );
}

export default function Keys() {
  useDocumentTitle("Mes jetons");
  const toast = useToast();
  const me = useMe();
  const cfg = useConfig();
  const keys = useResource<{ keys: ApiKey[] }>("/api/keys", 10_000);
  const [name, setName] = useState("Mon iPhone");
  const [expires, setExpires] = useState<"" | "30" | "90" | "365">("");
  const [phase, setPhase] = useState<"idle" | "busy" | "error">("idle");
  const [created, setCreated] = useState<CreatedKey | null>(null);
  const [renamed, setRenamed] = useState<{ id: string; name: string } | null>(null);
  const renamedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(renamedTimer.current), []);
  const [confirm, setConfirm] = useState<{ kind: "revoke" | "rotate" | "revoke-extension" | "revoke-premiere" | "revoke-desktop"; key: ApiKey } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [checkValue, setCheckValue] = useState("");
  const [checkResult, setCheckResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const all = keys.data?.keys ?? [];
  // Jetons du raccourci (section inchangée) et extensions connectées (section à part).
  const list = all.filter((k) => k.kind === "shortcut"); // les clés « discord » (15 min) ne sont jamais des jetons gérés ici
  const extensions = all.filter((k) => k.kind === "extension");
  const premiere = all.filter((k) => k.kind === "premiere"); // section affichée seulement si le compte en a
  const desktop = all.filter((k) => k.kind === "desktop"); // idem
  const active = list.filter((k) => k.status === "active");
  const max = me.data?.keys.max ?? 2;
  const full = active.length >= max;
  const refresh = () => invalidate("/api/keys", "/api/me");

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhase("busy");
    try {
      const out = await api<CreatedKey>("/api/keys", { method: "POST", body: { name, expiresInDays: expires ? Number(expires) : null } });
      setCreated(out);
      setPhase("idle");
      toast.show("success", "Jeton créé", "Ta clé API est prête. Pense à la conserver.");
      refresh();
    } catch (err) {
      setPhase("error");
      toastError(toast, err, "Création impossible");
    }
  };

  const doConfirm = async () => {
    if (!confirm) return;
    const { kind, key } = confirm;
    setBusy(true);
    try {
      if (kind === "revoke") {
        await api(`/api/keys/${encodeURIComponent(key.id)}/revoke`, { method: "POST" });
        toast.show("success", "Jeton révoqué", "Ce jeton ne peut plus accéder à l'API.");
      } else if (kind === "revoke-extension") {
        await api(`/api/keys/${encodeURIComponent(key.id)}/revoke`, { method: "POST" });
        toast.show("success", "Extension déconnectée", `L'extension sur « ${deviceOf(key)} » ne peut plus utiliser ton compte.`);
      } else if (kind === "revoke-desktop") {
        await api(`/api/keys/${encodeURIComponent(key.id)}/revoke`, { method: "POST" });
        toast.show("success", "AETHRYON Desktop déconnecté", `AETHRYON Desktop sur « ${deviceOf(key)} » ne peut plus accéder à ton compte ni au Cloud.`);
      } else if (kind === "revoke-premiere") {
        await api(`/api/keys/${encodeURIComponent(key.id)}/revoke`, { method: "POST" });
        toast.show("success", "Premiere Pro déconnecté", `Premiere Pro sur « ${deviceOf(key)} » ne peut plus utiliser ton compte.`);
      } else {
        const out = await api<CreatedKey>(`/api/keys/${encodeURIComponent(key.id)}/rotate`, { method: "POST" });
        setCreated(out);
        toast.show("success", "Jeton créé", "Ta clé API est prête. Pense à la conserver.");
      }
      refresh();
      setConfirm(null);
    } catch (err) {
      toastError(toast, err, kind === "rotate" ? "Régénération impossible" : "Révocation impossible");
    } finally {
      setBusy(false);
    }
  };

  const saveRename = async () => {
    if (!renaming) return;
    try {
      const { id, name } = renaming;
      await api(`/api/keys/${encodeURIComponent(id)}`, { method: "PATCH", body: { name } });
      setRenaming(null);
      refresh();
      // Confirmation SUR PLACE (principe « Inline edit ») : coche « Renommé » à côté du nom, une annonce polie, et
      // le focus revient au bouton « Renommer » de ce jeton (le champ d'édition a disparu).
      setRenamed({ id, name: name.trim() });
      window.clearTimeout(renamedTimer.current);
      renamedTimer.current = window.setTimeout(() => setRenamed(null), 3000);
      window.setTimeout(() => document.querySelector<HTMLElement>(`[data-rename="${CSS.escape(id)}"]`)?.focus(), 60);
    } catch (err) { toastError(toast, err, "Renommage impossible"); }
  };

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckResult(null);
    try {
      const r = await api<{ valid: boolean; status: string; name?: string }>("/api/keys/check", { method: "POST", body: { secret: checkValue.trim() } });
      setCheckValue("");
      // « Actif » ne suffit pas : on dit aussi si le service de conversion accepte réellement les jetons.
      if (r.valid) setCheckResult(cfg.data?.keysActive
        ? `Ce jeton est actif (« ${r.name} ») : le service de conversion l'accepte.`
        : `Ce jeton est actif sur ton compte (« ${r.name} »), mais le service de conversion n'accepte pas encore les jetons personnels.`);
      else {
        setCheckResult(r.status === "revoked" ? "Ce jeton a été révoqué." : r.status === "expired" ? "Ce jeton a expiré." : "Ce jeton n'est pas reconnu sur ton compte.");
        toast.show("error", "Jeton invalide", "Génère une nouvelle clé depuis ton espace personnel.");
      }
    } catch (err) { toastError(toast, err, "Vérification impossible"); }
  };

  return (
    <div>
      <PageHeader title="Mes jetons" lead="Le raccourci iPhone et l'extension reliés à ton compte." />

      <div className="es-pile es-pile--large">
        <KeysNotice className="es-encart" />
        <AnimatePresence mode="wait">
          {created ? (
            <Reveal key="reveal" created={created} onClose={() => setCreated(null)} />
          ) : (
            <motion.section key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="es-carte" aria-labelledby="jeton-nouveau">
              <h2 id="jeton-nouveau" className="es-carte-titre">Nouveau jeton pour le raccourci</h2>
              {full ? (
                <p className="es-encart">
                  <IconAlert size={18} />
                  <span>Tu as déjà {max} jetons actifs, le maximum. Révoque-en un ci-dessous pour en créer un nouveau, ou régénère celui de ton iPhone.</span>
                </p>
              ) : (
                <form onSubmit={create} className="es-form">
                  <div className="es-champ-bloc">
                    <label htmlFor="in-nom-du-jeton" className="es-libelle">Nom du jeton</label>
                    <input id="in-nom-du-jeton" className="es-saisie" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required aria-describedby="jeton-nom-aide" />
                  </div>
                  <div className="es-champ-bloc">
                    <label htmlFor="expiry" className="es-libelle">Validité</label>
                    <span className="select-wrap">
                      <select id="expiry" value={expires} onChange={(e) => setExpires(e.target.value as typeof expires)} className="select-field">
                        <option value="">Sans expiration</option>
                        <option value="30">30 jours</option>
                        <option value="90">90 jours</option>
                        <option value="365">1 an</option>
                      </select>
                      <IconChevron size={16} className="select-chevron" aria-hidden />
                    </span>
                  </div>
                  <Button type="submit" variant="primary" loading={phase === "busy"} icon={<IconKey size={17} />}>
                    {phase === "busy" ? "Génération…" : phase === "error" ? "Réessayer" : "Générer mon jeton"}
                  </Button>
                  <p id="jeton-nom-aide" className="es-aide sm:col-span-full">Pour reconnaître l'appareil, par exemple « Mon iPhone ».</p>
                </form>
              )}
            </motion.section>
          )}
        </AnimatePresence>

        <section aria-labelledby="keys-list" className="es-section">
          <h2 id="keys-list" className="es-groupe">
            Jetons du compte
            {keys.data && list.length > 0 && <span className="es-groupe-fin" data-actifs={active.length}>{active.length} actif{active.length > 1 ? "s" : ""} sur {max} au plus</span>}
          </h2>
          <p role="status" className="sr-only">{renamed ? `Jeton renommé : ${renamed.name}.` : ""}</p>
          {keys.loading && !keys.data ? (
            <div className="es-liste" aria-busy="true" aria-label="Chargement des jetons">
              {[0, 1].map((i) => (
                <div key={i} className="es-ligne"><div className="es-ligne-texte"><Skeleton className="h-5 w-40" /><Skeleton className="mt-2.5 h-4 w-2/3" /></div></div>
              ))}
            </div>
          ) : keys.error && !keys.data ? (
            <LoadError className="es-tuile" onRetry={() => void keys.reload()}>
              Tes jetons n'ont pas pu être chargés : le serveur n'a pas répondu. Ils ne sont pas touchés.
            </LoadError>
          ) : list.length === 0 ? (
            <div className="es-vide" data-vide="">
              <span aria-hidden className="es-vide-ico"><IconKey size={18} /></span>
              <div>
                <p className="es-carte-titre">Aucun jeton pour l'instant</p>
                <p className="es-texte mt-1">Il relie le raccourci de ton iPhone à ton compte. Crée-le ci-dessus : il ne s'affichera qu'une fois.</p>
              </div>
            </div>
          ) : (
            <ul className="es-liste">
              {list.map((k) => (
                <li key={k.id} className="es-ligne" data-ligne="jeton" data-id={k.id} data-etat={k.status} data-jeton={k.status}>
                  {renaming?.id === k.id ? (
                    <form onSubmit={(e) => { e.preventDefault(); void saveRename(); }} className="es-ligne-renomme">
                      <label className="sr-only" htmlFor={`rn-${k.id}`}>Nouveau nom</label>
                      <input id={`rn-${k.id}`} autoFocus maxLength={40} value={renaming.name} onChange={(e) => setRenaming({ id: k.id, name: e.target.value })} className="es-saisie" />
                      <Button type="submit" size="sm" variant="primary">Enregistrer</Button>
                      <Button size="sm" variant="quiet" onClick={() => setRenaming(null)}>Annuler</Button>
                    </form>
                  ) : (
                    <div className="es-ligne-texte">
                      <p className="es-ligne-nom">
                        {k.name}
                        <span className="es-puce" data-ton={STATUS[k.status].ton}>{STATUS[k.status].label}</span>
                        {renamed?.id === k.id && <span aria-hidden className="es-renomme"><IconCheck size={14} />Renommé</span>}
                      </p>
                      <p className="es-ligne-meta">
                        <code>{k.start}••••••••</code>
                        <span>Créé le {fmtDate(k.createdAt)}</span>
                        <span>{k.lastUsedAt ? `Utilisé ${fmtRelative(k.lastUsedAt)}` : "Jamais utilisé"}</span>
                        {k.expiresAt && <span>{k.status === "expired" ? "Expiré" : "Expire"} le {fmtDate(k.expiresAt)}</span>}
                        {k.revokedAt && <span>Révoqué le {fmtDate(k.revokedAt)}</span>}
                      </p>
                    </div>
                  )}
                  {k.status === "active" && renaming?.id !== k.id && (
                    <div className="es-ligne-actions">
                      <Button size="sm" variant="quiet" data-rename={k.id} onClick={() => setRenaming({ id: k.id, name: k.name })}>Renommer</Button>
                      <Button size="sm" variant="secondary" icon={<IconRefresh size={16} />} onClick={() => setConfirm({ kind: "rotate", key: k })}>Régénérer</Button>
                      <Button size="sm" variant="danger" onClick={() => setConfirm({ kind: "revoke", key: k })}>Révoquer</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <Extensions items={extensions} loading={keys.loading && !keys.data} onRevoke={(k) => setConfirm({ kind: "revoke-extension", key: k })} />
        {premiere.length > 0 && (
          <Extensions items={premiere} loading={false} texts={PREMIERE_TEXTS} max={MAX_PREMIERE} onRevoke={(k) => setConfirm({ kind: "revoke-premiere", key: k })} />
        )}
        {desktop.length > 0 && (
          <Extensions items={desktop} loading={false} texts={DESKTOP_TEXTS} max={MAX_DESKTOP} onRevoke={(k) => setConfirm({ kind: "revoke-desktop", key: k })} />
        )}

        <div className="es-duo">
          {/* Sécurité : jamais cachée (affichage unique, ce qui est conservé, révocation). */}
          <section aria-labelledby="keys-securite" className="es-section" data-securite="">
            <h2 id="keys-securite" className="es-groupe">Sécurité de tes jetons</h2>
            <ul className="es-reperes">
              <li><span className="es-tuile-ico" aria-hidden><IconLock size={16} /></span><b>Affiché une seule fois.</b><span>Le serveur n'en garde qu'une empreinte : personne ne peut le relire.</span></li>
              <li><span className="es-tuile-ico" aria-hidden><IconShield size={16} /></span><b>Conservé :</b><span>son nom, son début ({"ytc_"}…) et ses dates.</span></li>
              <li><span className="es-tuile-ico" aria-hidden><IconTrash size={16} /></span><b>Révocable.</b><span>Refusé dès la requête suivante ; régénérer révoque l'ancien.</span></li>
            </ul>
            <Link to="/confidentialite" className="es-lien justify-self-start">Tout ce que le service conserve</Link>
          </section>

          <section aria-labelledby="keys-verifier" className="es-section">
            <h2 id="keys-verifier" className="es-groupe">Vérifier un jeton</h2>
            <div className="es-tuile">
              <p className="es-note">Encore actif ? Colle-le ici : il n'est ni affiché ni gardé.</p>
              <form onSubmit={check} className="es-champ">
                <IconLock size={16} />
                <label htmlFor="check" className="sr-only">Jeton à vérifier</label>
                <input id="check" type="password" autoComplete="off" spellCheck={false} placeholder="ytc_…" value={checkValue} onChange={(e) => setCheckValue(e.target.value)} className="font-mono" />
                <Button type="submit" variant="secondary" size="sm" disabled={checkValue.trim().length < 10}>Vérifier</Button>
              </form>
              <p className="es-texte min-h-[22px]" aria-live="polite">{checkResult}</p>
            </div>
          </section>
        </div>
      </div>

      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm?.kind === "revoke-desktop"
          ? `Déconnecter AETHRYON Desktop sur « ${deviceOf(confirm.key)} » ?`
          : confirm?.kind === "revoke-premiere"
          ? `Révoquer Premiere Pro sur « ${deviceOf(confirm.key)} » ?`
          : confirm?.kind === "revoke-extension"
          ? `Révoquer l'extension sur « ${deviceOf(confirm.key)} » ?`
          : confirm?.kind === "revoke" ? `Révoquer « ${confirm?.key.name} » ?` : `Régénérer « ${confirm?.key.name ?? ""} » ?`}
        description={confirm?.kind === "revoke-desktop"
          ? "AETHRYON Desktop sur cet ordinateur perd l'accès à ton compte tout de suite (et au Cloud). Ses médias locaux et tes fichiers du Cloud restent en place. Pour le relier de nouveau : ton profil, dans AETHRYON Desktop."
          : confirm?.kind === "revoke-premiere"
          ? "Premiere Pro sur cet ordinateur sera déconnecté de ton compte tout de suite : il ne pourra plus convertir. Pour le reconnecter, relance la connexion depuis le panneau AETHRYON de Premiere Pro."
          : confirm?.kind === "revoke-extension"
          ? "L'extension de cet appareil sera déconnectée de ton compte tout de suite : elle ne pourra plus convertir. Pour la reconnecter, il faudra l'autoriser à nouveau depuis l'extension."
          : confirm?.kind === "revoke"
            ? "Le raccourci qui utilise ce jeton ne pourra plus convertir. Cette action est définitive."
            : "Un nouveau jeton sera créé et l'actuel cessera immédiatement de fonctionner. Il faudra coller le nouveau dans le raccourci."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Annuler</Button>
            <Button variant={confirm?.kind === "rotate" ? "primary" : "danger"} loading={busy} onClick={doConfirm}>
              {confirm?.kind === "rotate" ? "Régénérer" : "Révoquer"}
            </Button>
          </>
        }
      />
    </div>
  );
}
