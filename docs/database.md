# Database — Growth & Wealth OS

PostgreSQL 15+ (Neon). Semua uang `numeric(14,2)` (IDR, tanpa sen tapi 2 desimal untuk hasil bagi). Semua ID `uuid`. Kapitalisasi nama tabel/kolom snake_case. Ownership check di API (`user_id = JWT.sub`), bukan RLS (single-user, Neon tanpa Supabase).

## ERD

```mermaid
erDiagram
  users ||--o{ income_allocations : "1:N"
  users ||--o{ spending_plans : "1:N"
  spending_plans ||--|{ spending_plan_items : "1:N"
  users ||--o{ investments : "1:N"
  investments ||--|{ investment_risk_categories : "1:N"
  investments ||--o{ investment_monthly_logs : "1:N"
  investments ||--o{ investment_evaluations : "1:N"
  users ||--o{ notifications : "1:N"
  investments |o--o{ notifications : "0..1:N"
  users ||--o{ device_tokens : "1:N"
  users ||--o{ projects : "1:N"
  projects ||--|{ project_stack : "1:N"
  projects ||--o{ project_logs : "1:N"
```

Kardinalitas:
- `investments`–`notifications`: 0..1 ke N — notifikasi bulanan tidak terikat investasi tunggal (atau terikat salah satu).
- Semua relasi anak → induk `ON DELETE CASCADE`, kecuali `income_allocations.user_id` dan `investments.user_id` → `ON DELETE RESTRICT` (data finansial tidak ikut terhapus bila user dihapus).

## Pemetaan & 1NF (kenapa ada 5 tabel pendukung)

| Kebutuhan di `features.md` | Tabel | Alasan 1NF |
|---|---|---|
| Daftar barang rencana belanja (Modul 2) | `spending_plan_items` | Daftar multi-nilai disimpan sebagai baris, bukan array/JSON di `spending_plans` |
| Kategori risiko per investasi (Modul 3, multi-nilai) | `investment_risk_categories` | Satu investasi bisa punya >1 kategori risiko (saham: pasar + volatilitas + likuiditas) |
| Tech stack proyek (Modul 4) | `project_stack` | Tech stack adalah daftar; dipisah agar tiap tech bisa difilter |
| Progress log proyek (Modul 4) | `project_logs` | Log adalah entitas berwaktu, append-only |
| Token push (Modul 5) | `device_tokens` | Satu user bisa banyak perangkat/channel |

8 tabel inti: `users`, `income_allocations`, `spending_plans`, `investments`, `investment_monthly_logs`, `investment_evaluations`, `notifications`, `projects`.

## Bukti 3NF

- **1NF:** tidak ada kolom berisi daftar/array (kecuali `notifications.payload` yang merupakan atribut tunggal milik notifikasi, bukan entitas terpisah); tiap kolom atomik; tiap tabel punya PK.
- **2NF:** semua tabel memakai PK satu kolom (uuid) atau PK komposit `(investment_id, category)` / `(project_id, tech)` yang atribut non-kuncinya bergantung penuh pada seluruh PK. Untuk tabel PK tunggal, 2NF otomatis terpenuhi.
- **3NF:** tidak ada ketergantungan transitif. Email/hash/timezone hanya di `users` (tidak diduplikasi di anak). Nama produk/risiko disimpan sebagai enum, bukan kolom turunan. Saldo per pos & impact tidak disimpan sebagai kolom `spending_plans` (hasil hitung query) — hanya `impact` jsonb hasil hitung backend yang tidak bisa direkonstruksi tanpa item asli pada saat itu; nilainya bergantung penuh pada PK `spending_plans`.
- Kolom turunan dihindari: `published_at` bukan turunan (timestamp kejadian); `evaluation_interval_days` disimpan di `investments`, bukan dijadwalkan ulang di `investment_evaluations`.

## DDL (siap pakai)

```sql
CREATE EXTENSION IF NOT EXISTS citext;

-- ============ ENUM ============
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

-- ============ TRIGGER updated_at ============
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============ users ============
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  timezone      text NOT NULL DEFAULT 'Asia/Jakarta',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ============ income_allocations (Modul 1) ============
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

-- ============ spending_plans + items (Modul 2) ============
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
-- untuk hitung saldo pos (FR-03): hanya item yang sudah dieksekusi
CREATE INDEX spending_plan_items_executed_idx
  ON spending_plan_items (fund_source, executed_at) WHERE executed_at IS NOT NULL;

-- ============ investments (Modul 3) ============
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

-- ============ log setor bulanan ============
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

-- ============ evaluasi berkala ============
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

-- ============ notifikasi ============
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

-- ============ perangkat penerima push ============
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

-- ============ project showcase (Modul 4) ============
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

-- ============ trigger updated_at ============
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER investments_updated_at BEFORE UPDATE ON investments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER projects_updated_at BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

## Query utama

Saldo per pos (FR-03) — satu query, tanpa `SELECT *`:

```sql
SELECT
  COALESCE(inc.pokok, 0)     - COALESCE(exp.pokok, 0)     AS saldo_pokok,
  COALESCE(inc.darurat, 0)   - COALESCE(exp.darurat, 0)   AS saldo_darurat,
  COALESCE(inc.keinginan, 0) - COALESCE(exp.keinginan, 0) AS saldo_keinginan,
  COALESCE(inc.dingin, 0)    - COALESCE(exp.dingin, 0)    AS saldo_dingin
FROM
  (SELECT
     SUM(uang_pokok)     AS pokok,
     SUM(dana_darurat)   AS darurat,
     SUM(dana_keinginan) AS keinginan,
     SUM(uang_dingin)    AS dingin
   FROM income_allocations WHERE user_id = $1) inc,
  (SELECT
     SUM(amount) FILTER (WHERE fund_source = 'pokok')     AS pokok,
     SUM(amount) FILTER (WHERE fund_source = 'darurat')   AS darurat,
     SUM(amount) FILTER (WHERE fund_source = 'keinginan') AS keinginan,
     SUM(amount) FILTER (WHERE fund_source = 'dingin')    AS dingin
   FROM spending_plan_items i
   JOIN spending_plans p ON p.id = i.plan_id
   WHERE p.user_id = $1 AND i.executed_at IS NOT NULL) exp;
```

Pola 3 bulan terakhir untuk AI-2 (FR-08):

```sql
SELECT period, status, amount_actual
FROM investment_monthly_logs
WHERE investment_id = $1
ORDER BY period DESC
LIMIT 3;
```

Notifikasi jatuh tempo evaluasi (H-1, cron FR-12):

```sql
SELECT id, user_id, name, next_evaluation_at
FROM investments
WHERE status = 'active' AND next_evaluation_at = (CURRENT_DATE + INTERVAL '1 day');
```

Insert notifikasi idempoten:

```sql
INSERT INTO notifications (user_id, investment_id, type, payload, scheduled_at, dedupe_key)
VALUES ($1, $2, 'evaluation_due', $3, $4, $5)
ON CONFLICT (dedupe_key) DO NOTHING;
```

Catatan index: semua kolom di `WHERE`, `JOIN`, `ORDER BY` utama sudah ter-index (parsial untuk query yang selalu memfilter status). Hindari `SELECT *`; saat list proyek publik, ambil kolom publik saja — `published_at, is_public` tidak dikirim ke response.
