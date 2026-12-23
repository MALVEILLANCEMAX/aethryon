// Espace › Mon abonnement, modèle V2 (docs/FACTURATION.md) : l'offre RÉELLE du compte (Gratuit, Premium — identifiant
// « annuel » —, Premium+ — « plus » — ou Premium à vie — « vie »), ses détails (prix et période, état, prochain prélèvement ou fin), son usage
// du jour (conversions, minutes d'export de Tools) et, selon le serveur (/api/abonnement dit si la facturation existe ;
// /api/facturation n'est lu qu'alors) :
// - facturation fermée (production aujourd'hui) : les offres en aperçu, « Me prévenir » (enregistré sur le compte) ;
// - Gratuit, facturation ouverte : les offres et le récapitulatif obligatoire avant le paiement ;
// - Premium ou Premium+ : actif, résiliation programmée, impayé (délai de grâce) ou résilié ; « Gérer mon abonnement »
//   (accueil du portail client de Stripe), « Passer à Premium+ » / « Passer à Premium » (changement d'offre dans le
//   portail, prorata de Stripe), « Résilier votre contrat », « Reprendre l'abonnement », passer à Premium à vie ;
// - Premium à vie : actif, aucun renouvellement, droits compris, historique des achats ; Premium+ reste proposé.
// L'offre affichée vient des droits du compte (account) : la page reste juste même si Stripe ne répond pas.
// « Les ailes » (2026-10-30, espace.css) : l'offre en grand dans la carte cousue de points d'or, ses limites en pastilles,
// le quota du jour en couronne de points (l'or pour l'utilisé) ; les offres, la facturation et les panneaux légaux sur
// des pas de ton, des pilules. Le sablier 3D a quitté la page (seule la 404 garde sa relique, docs/DESIGN.md §1).
// Obligations tenues ici (Code de la consommation, docs/FACTURATION.md §7) : récapitulatif puis bouton « Commander avec
// obligation de paiement » (L221-14), moyens de paiement et restriction à la France dits avant ; demande expresse de
// démarrage immédiat avec la reconnaissance de L221-25 et acceptation des CGV (version enregistrée) ; « Résilier votre contrat »
// avec récapitulatif et « Notifier la résiliation » (D215-1 à D215-3) ; « Renoncer au contrat ici » pendant 14 jours,
// puis « Confirmer la rétractation » (D221-5). Accusés de réception par e-mail, depuis le serveur.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useConfig, useDocumentTitle, useMe } from "../lib/hooks.ts";
import { quotaView } from "../lib/onboarding.ts";
import { formatEuros, HOW, isSubscriptionPlan, LIFETIME_LINE, LIFETIME_OFFERED, OFFRES_MODE, PERIOD, planById, type OfferPlan, type PaidPlanId, type SubscriptionPlanId } from "../lib/offres.ts";
import { useResource } from "../lib/store.ts";
import type { Abonnement as AbonnementInfo } from "../lib/types.ts";
import { BILLING_URL, confirmReturn, dayLong, money, openPortal, resume, terminate, withdraw, type BillingState, type Facture } from "../lib/facturation.ts";
import { PricingCommon, PricingCompare, PricingNote, PricingPlans } from "../ui/offres/Pricing.tsx";
import { errText, Recap } from "../ui/offres/Recap.tsx";
import { RollingText } from "../ui/RollingText.tsx";
import { Skeleton } from "../ui/bits.tsx";
import { Alert } from "../ui/Alert.tsx";
import { Button } from "../ui/Button.tsx";
import { useToast } from "../ui/Toasts.tsx";
import { PageHeader } from "./common.tsx";

const NB = " ";

/** Couronne du quota du jour : quarante points en cercle, d'or pour la part déjà utilisée ; le chiffre au centre. */
function QuotaRing({ used, limit }: { used: number; limit: number | null }) {
  const N = 40;
  const lit = limit ? Math.min(N, Math.round((Math.min(used, limit) / limit) * N)) : 0;
  const r = 66;
  return (
    <div className="es-couronne-dessin" role="img" aria-label={limit ? `${used} conversion${used > 1 ? "s" : ""} sur ${limit} aujourd'hui` : `${used} conversions aujourd'hui, sans limite`}>
      <svg viewBox="0 0 156 156" aria-hidden="true" focusable="false">
        {Array.from({ length: N }, (_, i) => {
          const a = (i / N) * Math.PI * 2 - Math.PI / 2;
          return <circle key={i} cx={78 + r * Math.cos(a)} cy={78 + r * Math.sin(a)} r={2.6} data-on={i < lit ? "" : undefined} />;
        })}
      </svg>
      <span className="es-couronne-valeur" aria-hidden="true">
        <RollingText value={String(used)} className="abo-ring-used" />
        <span className="abo-ring-limit">{limit ? `sur ${limit}` : "illimité"}</span>
      </span>
    </div>
  );
}

const fmt1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/** Offre de l'abonnement en cours (Premium ou Premium+) : celle que donne le serveur, sinon celle du compte. */
const subOffer = (b: BillingState | null, planId: string): SubscriptionPlanId => b?.abonnement?.offre ?? (planId === "plus" ? "plus" : "annuel");
/** Prix annuel d'un abonnement : celui lu chez Stripe, sinon celui du catalogue. */
const yearlyOf = (b: BillingState | null, offre: SubscriptionPlanId) => {
  const real = b?.prix[offre];
  return real ? `${money(real.montant, real.devise)} par an` : `${formatEuros(planById(offre).price)} ${PERIOD.year}`;
};

/** Ligne d'état sous le nom de l'offre : ce qui se passe, et quand. */
function statusLine(b: BillingState | null, planId: string, beta: boolean): string {
  if (b?.suspendu === "litige" || b?.vie?.etat === "suspendu") return "Accès payant suspendu : contestation bancaire en cours";
  if (planId === "vie" && b?.vie) return `Actif${NB}· sans renouvellement${NB}· acheté le ${dayLong(b.vie.achete)}`;
  if (planId === "vie") return `Actif${NB}· sans renouvellement`;
  const a = b?.abonnement;
  if (!a || a.etat === "termine") return beta ? `Ton offre actuelle${NB}· gratuite pendant la bêta` : "Ton offre actuelle";
  const real = b?.prix[subOffer(b, planId)];
  const prix = real ? `${money(real.montant, real.devise)} par an` : null;
  if (a.etat === "en_attente") return "Paiement en cours de confirmation";
  if (a.etat === "impaye") return `Paiement refusé${NB}· accès jusqu'au ${dayLong(a.fin)}`;
  if (a.etat === "resilie") return `Résilié${NB}· actif jusqu'au ${dayLong(a.fin)}`;
  return `Renouvellement le ${dayLong(a.renouvellement)}${prix ? `${NB}· ${prix}` : ""}`;
}

/** Détails du contrat, lus d'un trait : offre, prix et période, état, prochaine date (prélèvement, ou fin de l'accès). */
function contractDetails(b: BillingState | null, planId: string, plan: OfferPlan): [key: string, label: string, value: string, etat?: string][] {
  const rows: [string, string, string, string?][] = [["offre", "Offre", plan.name]];
  const a = b?.abonnement ?? null;
  if (b?.suspendu === "litige" || b?.vie?.etat === "suspendu") {
    rows.push(["etat", "État", "Suspendu : contestation bancaire en cours", "suspendu"]);
    return rows;
  }
  if (planId === "vie") {
    rows.push(["prix", "Prix", b?.vie ? `${money(b.vie.montant, b.vie.devise)} payés une fois` : `${formatEuros(plan.price)} ${PERIOD.once}`]);
    rows.push(["etat", "État", "Actif, sans renouvellement", "actif"]);
    if (b?.vie) rows.push(["date", "Acheté le", dayLong(b.vie.achete)]);
    return rows;
  }
  const yearly = yearlyOf(b, subOffer(b, planId));
  if (a && a.etat !== "termine") {
    rows.push(["prix", "Prix", yearly]);
    if (a.etat === "actif") rows.push(["etat", "État", "Actif", "actif"], ["date", "Prochain prélèvement", dayLong(a.renouvellement)]);
    else if (a.etat === "resilie") rows.push(["etat", "État", a.arretParVie ? "Renouvellement arrêté (Premium à vie)" : "Résiliation programmée", "programmee"], ["date", "Fin de l'accès", dayLong(a.fin)]);
    else if (a.etat === "impaye") rows.push(["etat", "État", "Impayé : délai de grâce pendant les nouvelles tentatives de paiement", "impaye"], ["date", "Accès jusqu'au", dayLong(a.fin)]);
    else rows.push(["etat", "État", "Paiement en cours de confirmation", "attente"]);
    return rows;
  }
  rows.push(["prix", "Prix", `${formatEuros(0)} ${PERIOD.none}`]);
  if (a?.etat === "termine") rows.push(["etat", "État", `${planById(subOffer(b, planId)).name} résilié : ton compte est sur l'offre Gratuite`, "resilie"]);
  return rows;
}

/** Formulaire légal : récapitulatif (nom, e-mail, contrat, effet) puis bouton de confirmation (résilier, renoncer). */
function LegalPanel({ id, title, lead, rows, confirm, onConfirm, onCancel }: {
  id: string; title: string; lead: ReactNode; rows: [string, ReactNode][]; confirm: string; onConfirm: () => Promise<void>; onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "start", behavior: "smooth" }); ref.current?.focus(); }, []);
  return (
    <section ref={ref} tabIndex={-1} className="abo-recap" aria-labelledby={`${id}-titre`} data-panneau={id}>
      <h2 id={`${id}-titre`} className="es-carte-nom">{title}</h2>
      <p className="es-texte max-w-[42rem]">{lead}</p>
      <dl className="abo-recap-list">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="flex flex-wrap gap-3">
        <Button variant="danger" loading={busy} onClick={() => { setBusy(true); void onConfirm().finally(() => setBusy(false)); }} data-confirmer={id}>{confirm}</Button>
        <Button variant="quiet" onClick={onCancel}>Annuler</Button>
      </div>
    </section>
  );
}

/** Historique : factures (Premium) et reçus (Premium à vie), liens hébergés par Stripe ; montants PAYÉS. */
function History() {
  const r = useResource<{ factures: Facture[] }>("/api/facturation/factures", 60_000);
  const list = r.data?.factures ?? [];
  if (!r.data) return r.error ? <p className="es-note">L'historique des paiements est indisponible pour le moment.</p> : null;
  return (
    <section className="es-section" aria-labelledby="abo-historique" data-factures="">
      <h2 id="abo-historique" className="es-groupe">Historique des paiements</h2>
      {list.length === 0 ? <p className="es-note">Aucun paiement pour l'instant.</p> : (
        <ul className="abo-invoices">
          {list.map((f) => (
            <li key={f.id}>
              <span className="tabular">{dayLong(f.date)}</span>
              <span className="text-fg-2">{f.objet}{f.numero ? `${NB}· ${f.numero}` : ""}</span>
              <b className="tabular">{money(f.montant, f.devise)}</b>
              <span>{f.statut === "paid" ? "Payé" : f.statut === "open" ? "À payer" : f.statut === "void" ? "Annulé" : f.statut === "rembourse" ? "Remboursé" : f.statut ?? ""}</span>
              {f.lien && <a href={f.lien} target="_blank" rel="noopener noreferrer" className="es-lien">Voir<span className="sr-only"> {f.numero ? `la facture ${f.numero}` : "le reçu"} (Stripe, nouvel onglet)</span></a>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Panel = { kind: "recap"; plan: PaidPlanId } | { kind: "resilier" } | { kind: "retracter" } | null;

export default function Abonnement() {
  useDocumentTitle("Mon abonnement");
  const me = useMe();
  const cfg = useConfig();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const abo = useResource<AbonnementInfo>("/api/abonnement", 60_000);
  const billing = useResource<BillingState>(abo.data?.checkout ? BILLING_URL : null, 30_000);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "info" | "warn"; text: string } | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const d = me.data;
  const b = billing.data ?? null;
  const q = d ? quotaView(d.today) : null;
  const open = !!b?.disponible;
  // Nouveaux achats (offres, récapitulatif, « Passer à vie ») : seulement si les ventes sont ouvertes ; la gestion des
  // contrats en cours (résiliation, rétractation, factures) reste là quand elles sont fermées.
  const vente = open && b?.vente !== false;
  // L'offre vient des droits du compte (account) : juste même si la facturation ne répond pas.
  const planId = b?.offre.id ?? abo.data?.plan.id ?? "free";
  const plan = planById(planId);
  const daily = planId === "free" ? cfg.data?.quotas.daily ?? plan.limits.daily : plan.limits.daily;
  const maxActive = planId === "free" ? cfg.data?.quotas.maxActive ?? plan.limits.maxActive : plan.limits.maxActive;
  const a = b?.abonnement && b.abonnement.etat !== "termine" ? b.abonnement : null;
  const life = planId === "vie";
  const exp = d?.exportMinutes;

  // Retour de la page de paiement, du portail ou d'une résiliation : messages, puis adresse nettoyée.
  useEffect(() => {
    const paiement = params.get("paiement"), session = params.get("session"), offre = params.get("offre");
    if (!paiement && !params.get("resiliation") && !params.get("changement") && !offre) return;
    if (paiement === "annule") setNotice({ tone: "info", text: "Paiement annulé : rien n'a été prélevé." });
    if (params.get("resiliation") === "faite") setNotice({ tone: "ok", text: "Résiliation enregistrée : ton offre reste active jusqu'à la fin de la période payée." });
    if (paiement === "retour" && session) {
      setNotice({ tone: "info", text: "Paiement reçu : confirmation en cours…" });
      void confirmReturn(session).then(
        (s) => setNotice(s.offre.id !== "free" ? { tone: "ok", text: `Bienvenue dans AETHRYON ${s.offre.nom}. La confirmation t'a été envoyée par e-mail.` } : { tone: "info", text: "Paiement en cours de confirmation : cette page se mettra à jour." }),
        () => setNotice({ tone: "warn", text: "La confirmation tarde : si le paiement a abouti, ton offre s'affichera dans quelques minutes." }),
      );
    }
    if (offre === "annuel" || offre === "plus" || offre === "vie") setPanel({ kind: "recap", plan: offre });
    if (params.get("changement") === "fait") setNotice({ tone: "info", text: "Changement d'offre demandé : ton offre se met à jour dès que Stripe le confirme, en général en quelques secondes. Une confirmation part par e-mail." });
    setParams({}, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (key: string, run: () => Promise<unknown>, ok?: string) => {
    setActing(key);
    try { await run(); if (ok) toast.show("success", ok); } catch (e) { toast.show("error", "Action impossible", errText(e)); } finally { setActing(null); }
  };
  const goPortal = (action: "accueil" | "paiement" | "factures" | "resilier" | "changer") => act(`portail-${action}`, async () => window.location.assign(await openPortal(action)));
  const w = b?.retractation ?? null;
  // Abonnement en cours : son offre, et l'autre (Premium ↔ Premium+), proposée par le portail de Stripe.
  const offre = subOffer(b, planId);
  const other: SubscriptionPlanId = offre === "plus" ? "annuel" : "plus";
  const canSwitch = vente && !!a && a.etat === "actif" && !!b?.prix[other];

  return (
    <div data-page-abonnement="" data-facturation={open ? "ouverte" : "fermee"} data-offre={planId}>
      {/* Phrase fixe : elle ne dépend pas de la réponse de la facturation (sa disparition faisait remonter la page). */}
      <PageHeader title="Mon abonnement" lead="Ton offre, son prix, son état et ton usage du jour." />

      <div className="es-pile es-pile--large">
        {(notice || (abo.data?.checkout && billing.error)) && (
          <div className="grid gap-3">
            {notice && <Alert tone={notice.tone} live>{notice.text}</Alert>}
            {abo.data?.checkout && billing.error && <Alert tone="warn">Le service de paiement ne répond pas pour le moment. Ton offre ci-dessous reste valable.</Alert>}
          </div>
        )}

        <div className="grid gap-4">
          <section className="es-carte es-offre" aria-labelledby="abo-offre" data-abo-offre={planId}>
            <div className="min-w-0">
              <h2 id="abo-offre" className="es-offre-nom">{plan.name}<span className="sr-only">, ton offre actuelle</span></h2>
              <p className="es-offre-etat">{statusLine(b, planId, !open)}</p>
              {open && (
                <dl className="es-details" data-abo-details="">
                  {contractDetails(b, planId, plan).map(([k, label, value, etat]) => (
                    <div key={k} data-abo-detail={k}><dt>{label}</dt><dd>{etat ? <span className="abo-state" data-etat={etat}>{value}</span> : value}</dd></div>
                  ))}
                </dl>
              )}
              <ul className="es-puces" aria-label="Ce que comprend ton offre">
                <li className="es-puce es-puce--sans es-puce--texte"><b>{daily}</b> conversions par jour</li>
                {exp && exp.limit === null
                  ? <li className="es-puce es-puce--sans es-puce--texte">Export Tools <b>sans limite</b> quotidienne</li>
                  : <li className="es-puce es-puce--sans es-puce--texte"><b>{exp?.limit ?? plan.limits.exportMinutes}</b> min d'export Tools par jour</li>}
                <li className="es-puce es-puce--sans es-puce--texte"><b>{maxActive}</b> à la fois</li>
                <li className="es-puce es-puce--sans es-puce--texte"><b>{plan.limits.historyDays === 365 ? "1 an" : `${plan.limits.historyDays} jours`}</b> d'historique</li>
              </ul>
              {life && <p className="es-note mt-4">{LIFETIME_LINE}</p>}
              {a?.arretParVie && <p className="es-note mt-4">Ton abonnement Premium ne sera pas renouvelé{NB}: il s'arrête le {dayLong(a.fin)}.</p>}
              {!a && !life && <p className="es-note mt-4">{open ? "Aucune carte enregistrée, aucun prélèvement." : "Aucune carte enregistrée, aucun paiement, rien à résilier."}</p>}
            </div>
            <div className="es-couronne" data-abo-quota={q ? q.used : undefined}>
              {q ? <QuotaRing used={q.used} limit={q.limit} /> : <Skeleton className="size-[156px] rounded-full" />}
              <p className="es-note max-w-[15rem]">{q?.exhausted ? "Quota du jour atteint." : "Aujourd'hui."} Repart à minuit, heure de Paris.</p>
              {exp && <p className="es-note max-w-[15rem]" data-minutes-export={exp.used}>Export Tools{NB}: {fmt1(exp.used)}{exp.limit !== null ? ` sur ${exp.limit}` : ""}{NB}min aujourd'hui.</p>}
            </div>
          </section>

          {/* Premium en cours : ses actions. « Gérer mon abonnement » : accueil du portail client de Stripe (factures, moyen de
              paiement, résiliation) ; les boutons légaux restent ici (D215-1 à D215-3). */}
          {open && a && (
            <div className="es-actions" data-abo-actions="">
              {a.etat === "resilie" && !a.arretParVie && <Button variant="primary" loading={acting === "reprendre"} onClick={() => void act("reprendre", resume, "Abonnement repris")} data-reprendre="">Reprendre l'abonnement</Button>}
              <Button variant={a.etat === "resilie" ? "secondary" : "primary"} loading={acting === "portail-accueil"} onClick={() => void goPortal("accueil")} data-gerer="">Gérer mon abonnement</Button>
              {a.etat === "impaye" && <Button variant="secondary" loading={acting === "portail-paiement"} onClick={() => void goPortal("paiement")}>Mettre à jour le paiement</Button>}
              {canSwitch && <Button variant="secondary" loading={acting === "portail-changer"} onClick={() => void goPortal("changer")} data-changer={other}>Passer à {planById(other).name}</Button>}
              {vente && !life && offre !== "plus" && LIFETIME_OFFERED && b?.prix.vie && <Button variant="secondary" onClick={() => setPanel({ kind: "recap", plan: "vie" })} data-passer="vie">Passer à Premium à vie</Button>}
              {a.etat !== "resilie" && <Button variant="quiet" onClick={() => setPanel({ kind: "resilier" })} data-resilier="">Résilier votre contrat</Button>}
            </div>
          )}
          {canSwitch && (
            <p className="es-note" data-changer-note="">{planById(other).name}{NB}: {yearlyOf(b, other)}, {other === "plus" ? "avec des limites plus hautes" : "avec les limites de Premium"}. Le changement se fait sur la page sécurisée de Stripe{NB}; l'écart est réglé au prorata de la période en cours, calculé par Stripe. Ta date de renouvellement ne change pas.</p>
          )}
          {vente && !life && offre !== "plus" && LIFETIME_OFFERED && a && a.etat !== "resilie" && b?.prix.vie && (
            <p className="es-note">Premium à vie{NB}: {money(b.prix.vie.montant, b.prix.vie.devise)} une seule fois{NB}; ton abonnement Premium ne sera plus renouvelé.</p>
          )}
          {open && w && d && <div><Button variant="quiet" onClick={() => setPanel({ kind: "retracter" })} data-renoncer="">Renoncer au contrat ici</Button></div>}
        </div>

        {panel?.kind === "resilier" && a && d && (
          <LegalPanel id="resilier" title="Résilier votre contrat" confirm="Notifier la résiliation" onCancel={() => setPanel(null)}
            lead={<>Aucun nouveau prélèvement. Ton offre reste active jusqu'à la fin de l'année payée, puis ton compte passe sur l'offre Gratuite. Un accusé de réception part par e-mail.</>}
            rows={[["Nom", d.user.name], ["E-mail", d.user.email], ["Contrat", <>AETHRYON {planById(offre).name}{NB}· <span className="font-mono text-note">{a.reference}</span></>], ["Fin d'accès", dayLong(a.fin ?? a.renouvellement)]]}
            onConfirm={() => act("resilier", async () => { await terminate(); setPanel(null); setNotice({ tone: "ok", text: "Résiliation enregistrée. L'accusé de réception t'a été envoyé par e-mail." }); })} />
        )}
        {panel?.kind === "retracter" && d && w && (
          <LegalPanel id="retracter" title="Renoncer au contrat" confirm="Confirmer la rétractation" onCancel={() => setPanel(null)}
            lead={w.contrat === "vie"
              ? <>L'offre Premium à vie s'arrête tout de suite et ton compte repasse sur l'offre Gratuite. Le montant payé t'est remboursé en entier, sur ton moyen de paiement. Un accusé de réception daté part par e-mail.</>
              : <>L'abonnement {planById(offre).name} s'arrête tout de suite et ton compte {b?.vie?.etat === "actif" ? "retrouve Premium à vie" : "repasse sur l'offre Gratuite"}. Le montant payé t'est remboursé en entier (CGV 8.4), sur ton moyen de paiement. Un accusé de réception daté part par e-mail.</>}
            rows={[["Nom", d.user.name], ["E-mail", d.user.email],
              ["Contrat", <>AETHRYON {planById(w.contrat === "vie" ? "vie" : offre).name}{NB}· <span className="font-mono text-note">{w.contrat === "vie" ? b?.vie?.reference : a?.reference}</span></>],
              ["Possible jusqu'au", dayLong(w.jusqua)]]}
            onConfirm={() => act("retracter", async () => { await withdraw(w.contrat); setPanel(null); setNotice({ tone: "ok", text: "Rétractation enregistrée. Le remboursement et l'accusé de réception suivent par e-mail." }); })} />
        )}

        {/* Gratuit (ou abonnement terminé) : les offres. Premium à vie : seulement Premium+ (limites plus hautes). */}
        {!a && life && vente && b?.prix.plus && (
          <div className="grid gap-3" data-vie-plus="">
            <p className="es-note">{planById("plus").name}{NB}: {yearlyOf(b, "plus")}, avec des limites plus hautes que Premium à vie. Ton offre à vie reste acquise{NB}: tu la retrouves si tu arrêtes {planById("plus").name}.</p>
            <div><Button variant="secondary" onClick={() => setPanel({ kind: "recap", plan: "plus" })} data-passer="plus">Passer à {planById("plus").name}</Button></div>
          </div>
        )}
        {!a && !life && (
          <section className="es-section" aria-labelledby="abo-offres">
            <h2 id="abo-offres" className="es-groupe">Les offres</h2>
            <PricingPlans context="espace" currentPlan={planId}
              prices={vente ? { annuel: b?.prix.annuel?.montant ?? null, plus: b?.prix.plus?.montant ?? null, vie: b?.prix.vie?.montant ?? null } : undefined}
              onChoose={vente ? (p) => setPanel({ kind: "recap", plan: p }) : undefined} />
            <PricingCommon className="mt-2" />
            <PricingCompare />
            <PricingNote vente={vente} />
          </section>
        )}
        {panel?.kind === "recap" && vente && b && (!life || panel.plan === "plus") && !(a && isSubscriptionPlan(panel.plan)) && <Recap plan={panel.plan} billing={b} annualOpen={!!a && a.etat === "actif"} onCancel={() => setPanel(null)} />}

        {open && (b?.abonnement || b?.vie) && <History />}

        {!open && OFFRES_MODE !== "reelles" && (
          <details className="fold" data-abo-pourquoi="">
            <summary>Quand ouvrira Premium{NB}?</summary>
            <div className="fold-body"><p>
              Quand leur cadre juridique et le paiement seront prêts. D'ici là, rien n'est vendu ni demandé{NB}; avec l'alerte, tu recevras un seul e-mail à l'ouverture. {HOW.year}{LIFETIME_OFFERED ? ` ${HOW.once}` : ""}
            </p></div>
          </details>
        )}
        {open && b?.mode === "test" && <p className="es-note" data-mode-test="">Mode test{NB}: aucun paiement réel n'est possible sur ce serveur.</p>}
      </div>
    </div>
  );
}
