-- 017 : Premium+ (décision du propriétaire du 2026-11-23, docs/FACTURATION.md « Premium+ ») : troisième offre payante,
-- abonnement annuel à 20 €, identifiant interne « plus ». Les contraintes CHECK de 011 n'acceptent que 'annuel' (abonnements)
-- et ('annuel', 'vie') (droits, demandes expresses) ; SQLite ne sait pas modifier une contrainte : les trois tables sont
-- reconstruites À L'IDENTIQUE (mêmes colonnes, mêmes valeurs par défaut, mêmes clés étrangères et index), seule la liste
-- des offres permises s'allonge de 'plus'. TOUTES les lignes sont gardées, rowid compris. Aucune table ne référence ces
-- trois tables ; aucun déclencheur ni vue ne les lit. ytc_billing_purchase (À vie seulement) n'est pas touchée. La
-- migration entière est une transaction (db.ts) : en cas d'erreur, rien ne change.

-- 1. Abonnements : Premium (annuel) ou Premium+ (plus), d'après le prix relu chez Stripe ; NULL = prix inconnu.
CREATE TABLE ytc_billing_subscription_017 (
  stripe_subscription_id TEXT PRIMARY KEY CHECK (length(stripe_subscription_id) BETWEEN 5 AND 64),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  stripe_customer_id TEXT NOT NULL,
  plan TEXT CHECK (plan IS NULL OR plan IN ('annuel', 'plus')),
  status TEXT NOT NULL CHECK (length(status) BETWEEN 3 AND 32),
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  current_period_start TEXT,
  current_period_end TEXT,
  canceled_at TEXT,
  renewal_notice_for TEXT,
  renewal_notice_at TEXT,
  confirmed_at TEXT,
  livemode INTEGER NOT NULL CHECK (livemode IN (0, 1)),
  created_at TEXT NOT NULL,
  synced_at TEXT NOT NULL
);
INSERT INTO ytc_billing_subscription_017 (rowid, stripe_subscription_id, user_id, stripe_customer_id, plan, status, cancel_at_period_end,
  current_period_start, current_period_end, canceled_at, renewal_notice_for, renewal_notice_at, confirmed_at, livemode, created_at, synced_at)
  SELECT rowid, stripe_subscription_id, user_id, stripe_customer_id, plan, status, cancel_at_period_end,
  current_period_start, current_period_end, canceled_at, renewal_notice_for, renewal_notice_at, confirmed_at, livemode, created_at, synced_at
  FROM ytc_billing_subscription;
DROP TABLE ytc_billing_subscription;
ALTER TABLE ytc_billing_subscription_017 RENAME TO ytc_billing_subscription;
CREATE INDEX ytc_billing_subscription_user ON ytc_billing_subscription(user_id);

-- 2. Droits : 'plus' s'ajoute à 'annuel' et 'vie'.
CREATE TABLE ytc_entitlement_017 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('annuel', 'vie', 'plus')),
  source TEXT NOT NULL CHECK (source IN ('discord', 'web', 'manual')),
  external_id TEXT,
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (source, external_id)
);
INSERT INTO ytc_entitlement_017 (rowid, id, user_id, plan, source, external_id, starts_at, ends_at, revoked_at, created_at, updated_at)
  SELECT rowid, id, user_id, plan, source, external_id, starts_at, ends_at, revoked_at, created_at, updated_at FROM ytc_entitlement;
DROP TABLE ytc_entitlement;
ALTER TABLE ytc_entitlement_017 RENAME TO ytc_entitlement;
CREATE INDEX ytc_entitlement_user ON ytc_entitlement(user_id);

-- 3. Demandes expresses de démarrage immédiat : 'plus' s'ajoute à 'annuel' et 'vie'.
CREATE TABLE ytc_billing_consent_017 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('execution_immediate')),
  text_version TEXT NOT NULL CHECK (length(text_version) BETWEEN 3 AND 40),
  plan TEXT NOT NULL CHECK (plan IN ('annuel', 'vie', 'plus')),
  created_at TEXT NOT NULL
);
INSERT INTO ytc_billing_consent_017 (rowid, id, user_id, kind, text_version, plan, created_at)
  SELECT rowid, id, user_id, kind, text_version, plan, created_at FROM ytc_billing_consent;
DROP TABLE ytc_billing_consent;
ALTER TABLE ytc_billing_consent_017 RENAME TO ytc_billing_consent;
CREATE INDEX ytc_billing_consent_user ON ytc_billing_consent(user_id, created_at);
