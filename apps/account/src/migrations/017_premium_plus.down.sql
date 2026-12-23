-- Retour arrière de 017 : les trois tables reprennent les contraintes de 011 (sans 'plus'), toutes leurs lignes gardées.
-- REFUSÉ s'il existe la moindre ligne Premium+ (plan = 'plus') : l'ancien code ne saurait ni la lire ni la garder, et la
-- supprimer effacerait un contrat ou un droit payé. Résilie d'abord ces abonnements chez Stripe, puis décide de leur sort
-- (docs/FACTURATION.md, « Premium+ »). Le refus arrête la transaction : rien n'est modifié.
CREATE TEMP TABLE ytc_garde_017 (n INTEGER NOT NULL);
CREATE TEMP TRIGGER ytc_garde_017_refus BEFORE INSERT ON ytc_garde_017 WHEN NEW.n > 0
BEGIN
  SELECT RAISE(ABORT, 'retour arrière de 017 refusé : des lignes Premium+ (plan = ''plus'') existent dans ytc_billing_subscription, ytc_entitlement ou ytc_billing_consent');
END;
INSERT INTO ytc_garde_017 (n) SELECT
  (SELECT count(*) FROM ytc_billing_subscription WHERE plan = 'plus') +
  (SELECT count(*) FROM ytc_entitlement WHERE plan = 'plus') +
  (SELECT count(*) FROM ytc_billing_consent WHERE plan = 'plus');
DROP TABLE ytc_garde_017;

CREATE TABLE ytc_billing_subscription_011 (
  stripe_subscription_id TEXT PRIMARY KEY CHECK (length(stripe_subscription_id) BETWEEN 5 AND 64),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  stripe_customer_id TEXT NOT NULL,
  plan TEXT CHECK (plan IS NULL OR plan = 'annuel'),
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
INSERT INTO ytc_billing_subscription_011 (rowid, stripe_subscription_id, user_id, stripe_customer_id, plan, status, cancel_at_period_end,
  current_period_start, current_period_end, canceled_at, renewal_notice_for, renewal_notice_at, confirmed_at, livemode, created_at, synced_at)
  SELECT rowid, stripe_subscription_id, user_id, stripe_customer_id, plan, status, cancel_at_period_end,
  current_period_start, current_period_end, canceled_at, renewal_notice_for, renewal_notice_at, confirmed_at, livemode, created_at, synced_at
  FROM ytc_billing_subscription;
DROP TABLE ytc_billing_subscription;
ALTER TABLE ytc_billing_subscription_011 RENAME TO ytc_billing_subscription;
CREATE INDEX ytc_billing_subscription_user ON ytc_billing_subscription(user_id);

CREATE TABLE ytc_entitlement_011 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('annuel', 'vie')),
  source TEXT NOT NULL CHECK (source IN ('discord', 'web', 'manual')),
  external_id TEXT,
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (source, external_id)
);
INSERT INTO ytc_entitlement_011 (rowid, id, user_id, plan, source, external_id, starts_at, ends_at, revoked_at, created_at, updated_at)
  SELECT rowid, id, user_id, plan, source, external_id, starts_at, ends_at, revoked_at, created_at, updated_at FROM ytc_entitlement;
DROP TABLE ytc_entitlement;
ALTER TABLE ytc_entitlement_011 RENAME TO ytc_entitlement;
CREATE INDEX ytc_entitlement_user ON ytc_entitlement(user_id);

CREATE TABLE ytc_billing_consent_011 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('execution_immediate')),
  text_version TEXT NOT NULL CHECK (length(text_version) BETWEEN 3 AND 40),
  plan TEXT NOT NULL CHECK (plan IN ('annuel', 'vie')),
  created_at TEXT NOT NULL
);
INSERT INTO ytc_billing_consent_011 (rowid, id, user_id, kind, text_version, plan, created_at)
  SELECT rowid, id, user_id, kind, text_version, plan, created_at FROM ytc_billing_consent;
DROP TABLE ytc_billing_consent;
ALTER TABLE ytc_billing_consent_011 RENAME TO ytc_billing_consent;
CREATE INDEX ytc_billing_consent_user ON ytc_billing_consent(user_id, created_at);
