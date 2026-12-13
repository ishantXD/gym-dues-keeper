/*
# Create gym_members and gym_payments tables

1. New Tables
- `gym_members` — one row per gym membership.
  - `id` (text, primary key) — the member number shown in the app (e.g. "1001").
  - `name` (text, not null) — full name.
  - `phone` (text, not null, default "") — contact number.
  - `plan` (text, not null) — plan label (e.g. "3-Month Plan").
  - `plan_months` (integer, not null, default 1) — plan length in months.
  - `plan_fee` (integer, not null, default 0) — total plan fee in rupees.
  - `start_date` (date, not null) — membership start.
  - `end_date` (date, not null) — membership expiry.
  - `amount_paid` (integer, not null, default 0) — total paid so far.
  - `balance_due` (integer, not null, default 0) — pending balance.
  - `created_at` (timestamptz, default now()).
- `gym_payments` — one row per recorded payment.
  - `payment_id` (text, primary key) — receipt id (e.g. "pay_..." or "CASH-...").
  - `member_id` (text, not null) — member number; no foreign key on purpose so
    ledger rows ingested from external webhook data cannot be rejected.
  - `member_name` (text, not null, default "").
  - `plan` (text, not null, default "").
  - `mode` (text, not null, default "UPI") — UPI / Razorpay / Cash / Card.
  - `amount` (integer, not null, default 0) — amount in rupees.
  - `date` (date, not null) — payment date.
  - `created_at` (timestamptz, default now()).

2. Indexes
- `idx_gym_payments_member` on `gym_payments(member_id)` for fast per-member lookups.

3. Security
- Enable RLS on both tables.
- This app has no sign-in screen (single-tenant, owner-only device), so policies
  and grants target `anon` and `authenticated` and intentionally allow full CRUD.
- Grant SELECT, INSERT, UPDATE, DELETE on both tables to `anon` + `authenticated`.
*/

CREATE TABLE IF NOT EXISTS gym_members (
  id text PRIMARY KEY,
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  plan text NOT NULL DEFAULT '',
  plan_months integer NOT NULL DEFAULT 1,
  plan_fee integer NOT NULL DEFAULT 0,
  start_date date NOT NULL,
  end_date date NOT NULL,
  amount_paid integer NOT NULL DEFAULT 0,
  balance_due integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gym_payments (
  payment_id text PRIMARY KEY,
  member_id text NOT NULL,
  member_name text NOT NULL DEFAULT '',
  plan text NOT NULL DEFAULT '',
  mode text NOT NULL DEFAULT 'UPI',
  amount integer NOT NULL DEFAULT 0,
  date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gym_payments_member ON gym_payments (member_id);

ALTER TABLE gym_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_payments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON gym_members TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON gym_payments TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_gym_members" ON gym_members;
CREATE POLICY "anon_select_gym_members" ON gym_members FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_gym_members" ON gym_members;
CREATE POLICY "anon_insert_gym_members" ON gym_members FOR INSERT
TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_gym_members" ON gym_members;
CREATE POLICY "anon_update_gym_members" ON gym_members FOR UPDATE
TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_gym_members" ON gym_members;
CREATE POLICY "anon_delete_gym_members" ON gym_members FOR DELETE
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_select_gym_payments" ON gym_payments;
CREATE POLICY "anon_select_gym_payments" ON gym_payments FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_gym_payments" ON gym_payments;
CREATE POLICY "anon_insert_gym_payments" ON gym_payments FOR INSERT
TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_gym_payments" ON gym_payments;
CREATE POLICY "anon_update_gym_payments" ON gym_payments FOR UPDATE
TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_gym_payments" ON gym_payments;
CREATE POLICY "anon_delete_gym_payments" ON gym_payments FOR DELETE
TO anon, authenticated USING (true);
