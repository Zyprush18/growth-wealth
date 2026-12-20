-- Source of truth: docs/database.md DDL
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE risk_profile AS ENUM ('konservatif', 'moderat', 'agresif');
CREATE TYPE product_type AS ENUM ('deposito', 'obligasi', 'saham', 'reksadana', 'emas', 'kripto');
CREATE TYPE risk_category AS ENUM ('likuiditas', 'pasar', 'volatilitas', 'gagal_bayar');
CREATE TYPE spending_plan_status AS ENUM ('draft', 'advised', 'applied');
CREATE TYPE fund_source AS ENUM ('pokok', 'darurat', 'keinginan', 'dingin');
CREATE TYPE investment_status AS ENUM ('active', 'closed');
CREATE TYPE monthly_log_status AS ENUM ('sanggup', 'tidak_sanggup');
CREATE TYPE reason_code AS ENUM ('emergency_used', 'unexpected_expense', 'income_dropped', 'other');
CREATE TYPE evaluation_outcome AS ENUM ('lanjut', 'ubah', 'hentikan');
CREATE TYPE notification_type AS ENUM ('evaluation_due', 'monthly_contribution_prompt');
CREATE TYPE notification_status AS ENUM ('pending', 'sent', 'failed', 'cancelled');
CREATE TYPE device_channel AS ENUM ('expo', 'webpush');
CREATE TYPE project_status AS ENUM ('idea', 'building', 'shipped', 'paused');

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  timezone      text NOT NULL DEFAULT 'Asia/Jakarta',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE income_allocations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source_name     text NOT NULL CHECK (length(btrim(source_name)) BETWEEN 1 AND 80),
  gross_amount    numeric(14,2) NOT NULL CHECK (gross_amount > 0),
  uang_pokok      numeric(14,2) NOT NULL CHECK (uang_pokok >= 0),
  dana_darurat    numeric(14,2) NOT NULL CHECK (dana_darurat >= 0),
  dana_keinginan  numeric(14,2) NOT NULL CHECK (dana_keinginan >= 0),
  uang_dingin     numeric(14,2) NOT NULL CHECK (uang_dingin >= 0),
  received_at     date NOT NULL,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT income_allocations_sum_check
    CHECK (uang_pokok + dana_darurat + dana_keinginan + uang_dingin = gross_amount),
  CONSTRAINT income_allocations_rounding_check
    CHECK (uang_pokok = floor(gross_amount * 60 / 100)
       AND dana_darurat = floor(gross_amount * 20 / 100)
       AND dana_keinginan = floor(gross_amount * 10 / 100))
);
CREATE INDEX income_allocations_user_date_idx
  ON income_allocations (user_id, received_at DESC, created_at DESC);

CREATE TABLE spending_plans (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cash_on_hand      numeric(14,2) NOT NULL CHECK (cash_on_hand > 0),
  impact            jsonb NOT NULL DEFAULT '{}'::jsonb,
  status            spending_plan_status NOT NULL DEFAULT 'draft',
  ai_recommendation jsonb,
  ai_model          text,
  ai_tokens         integer CHECK (ai_tokens IS NULL OR ai_tokens > 0),
  cache_key         text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spending_plans_ai_required_check
    CHECK (ai_recommendation IS NULL OR ai_tokens IS NOT NULL)
);
CREATE INDEX spending_plans_user_created_idx ON spending_plans (user_id, created_at DESC);
CREATE INDEX spending_plans_cache_key_idx ON spending_plans (cache_key) WHERE cache_key IS NOT NULL;

CREATE TABLE spending_plan_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     uuid NOT NULL REFERENCES spending_plans(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  amount      numeric(14,2) NOT NULL CHECK (amount > 0),
  fund_source fund_source NOT NULL,
  priority    smallint NOT NULL CHECK (priority BETWEEN 1 AND 3),
  executed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX spending_plan_items_plan_idx ON spending_plan_items (plan_id);
CREATE INDEX spending_plan_items_executed_idx
  ON spending_plan_items (fund_source, executed_at) WHERE executed_at IS NOT NULL;

CREATE TABLE investments (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name                    text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  goal                    text NOT NULL CHECK (length(btrim(goal)) BETWEEN 1 AND 300),
  horizon_months          smallint NOT NULL CHECK (horizon_months > 0),
  risk_profile            risk_profile NOT NULL,
  product_type            product_type NOT NULL,
  risk_note               text NOT NULL CHECK (length(btrim(risk_note)) BETWEEN 1 AND 500),
  monthly_target          numeric(14,2) NOT NULL CHECK (monthly_target > 0),
  evaluation_interval_days smallint NOT NULL DEFAULT 30 CHECK (evaluation_interval_days BETWEEN 30 AND 365),
  next_evaluation_at      date NOT NULL,
  status                  investment_status NOT NULL DEFAULT 'active',
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX investments_user_status_idx ON investments (user_id, status);
CREATE INDEX investments_eval_due_idx
  ON investments (next_evaluation_at) WHERE status = 'active';

CREATE TABLE investment_risk_categories (
  investment_id uuid NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  category      risk_category NOT NULL,
  PRIMARY KEY (investment_id, category)
);

CREATE TABLE investment_monthly_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investment_id uuid NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  period        date NOT NULL CHECK (date_trunc('month', period) = period),
  status        monthly_log_status NOT NULL,
  amount_actual numeric(14,2) NOT NULL DEFAULT 0 CHECK (amount_actual >= 0),
  reason_code   reason_code,
  reason_note   text,
  ai_analysis   jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT investment_monthly_logs_unique UNIQUE (investment_id, period),
  CONSTRAINT investment_monthly_logs_status_check CHECK (
    (status = 'sanggup' AND amount_actual > 0 AND reason_code IS NULL AND reason_note IS NULL)
    OR
    (status = 'tidak_sanggup' AND reason_code IS NOT NULL)
  ),
  CONSTRAINT investment_monthly_logs_other_note_check CHECK (
    reason_code IS DISTINCT FROM 'other'
    OR (reason_note IS NOT NULL AND length(btrim(reason_note)) BETWEEN 5 AND 300)
  )
);
CREATE INDEX investment_monthly_logs_inv_period_idx
  ON investment_monthly_logs (investment_id, period DESC);

CREATE TABLE investment_evaluations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investment_id uuid NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  scheduled_for date NOT NULL,
  completed_at  timestamptz,
  outcome       evaluation_outcome,
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT investment_evaluations_completion_check
    CHECK ((completed_at IS NULL) = (outcome IS NULL))
);
CREATE INDEX investment_evaluations_inv_sched_idx
  ON investment_evaluations (investment_id, scheduled_for DESC);

CREATE TABLE notifications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  investment_id uuid REFERENCES investments(id) ON DELETE CASCADE,
  type          notification_type NOT NULL,
  payload       jsonb NOT NULL DEFAULT '{}'::jsonb,
  scheduled_at  timestamptz NOT NULL,
  sent_at       timestamptz,
  read_at       timestamptz,
  status        notification_status NOT NULL DEFAULT 'pending',
  attempts      smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  dedupe_key    text NOT NULL UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_due_idx ON notifications (status, scheduled_at)
  WHERE status = 'pending';
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE device_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel      device_channel NOT NULL,
  token        text NOT NULL UNIQUE,
  auth_keys    jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT device_tokens_webpush_keys_check
    CHECK (channel <> 'webpush' OR (auth_keys IS NOT NULL AND (auth_keys ? 'p256dh') AND (auth_keys ? 'auth')))
);

CREATE TABLE projects (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug         citext NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  description  text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 2000),
  status       project_status NOT NULL DEFAULT 'idea',
  repo_url     text CHECK (repo_url IS NULL OR repo_url ~ '^https?://'),
  demo_url     text CHECK (demo_url IS NULL OR demo_url ~ '^https?://'),
  is_public    boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_published_check CHECK (is_public = (published_at IS NOT NULL))
);
CREATE INDEX projects_public_idx
  ON projects (published_at DESC) WHERE is_public;

CREATE TABLE project_stack (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  tech       text NOT NULL CHECK (length(btrim(tech)) BETWEEN 1 AND 40),
  PRIMARY KEY (project_id, tech)
);

CREATE TABLE project_logs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  content    text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 500),
  logged_on  date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_logs_project_date_idx ON project_logs (project_id, logged_on DESC);

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER investments_updated_at BEFORE UPDATE ON investments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER projects_updated_at BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
