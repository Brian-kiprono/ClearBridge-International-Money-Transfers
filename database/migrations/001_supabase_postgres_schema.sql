-- ==============================================================================
-- ClearBridge International Money Transfer Platform
-- Production PostgreSQL / Supabase Migration (001_initial_schema.sql)
-- Includes Double-Entry Ledger, Idempotency Keys, Audit Logs, and RLS Policies
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users & Profiles
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'support', 'compliance', 'admin')),
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'restricted', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'personal' CHECK (account_type IN ('personal', 'business')),
  country CHAR(2) NOT NULL DEFAULT 'US',
  preferred_language TEXT NOT NULL DEFAULT 'en',
  preferred_currency CHAR(3) NOT NULL DEFAULT 'USD',
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'demo_pending', 'demo_verified', 'requires_provider')),
  avatar_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Recipients (sensitive account numbers stored encrypted server-side)
CREATE TABLE IF NOT EXISTS public.recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  nickname TEXT,
  country_code CHAR(2) NOT NULL,
  currency CHAR(3) NOT NULL,
  delivery_method TEXT NOT NULL CHECK (delivery_method IN ('bank_deposit', 'mobile_wallet', 'instant_rail')),
  bank_name TEXT,
  encrypted_identifier TEXT NOT NULL,
  masked_identifier TEXT NOT NULL,
  routing_code_masked TEXT,
  is_preferred BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_recipients_user ON public.recipients(user_id);

-- 3. Transfer Quotes & Pricing Rules
CREATE TABLE IF NOT EXISTS public.pricing_rules (
  id TEXT PRIMARY KEY,
  funding_method TEXT NOT NULL UNIQUE CHECK (funding_method IN ('bank_transfer', 'debit_card', 'credit_card', 'mobile_money')),
  fixed_fee_usd NUMERIC(12, 4) NOT NULL,
  percentage_fee_bps INTEGER NOT NULL CHECK (percentage_fee_bps >= 0 AND percentage_fee_bps <= 1000),
  min_fee_usd NUMERIC(12, 4) NOT NULL,
  max_fee_usd NUMERIC(12, 4) NOT NULL,
  estimated_delivery TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.corridors (
  id TEXT PRIMARY KEY,
  source_currency CHAR(3) NOT NULL,
  destination_currency CHAR(3) NOT NULL,
  destination_country_code CHAR(2) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  min_send_minor BIGINT NOT NULL CHECK (min_send_minor > 0),
  max_send_minor BIGINT NOT NULL CHECK (max_send_minor >= min_send_minor),
  payout_provider TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.transfer_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  send_currency CHAR(3) NOT NULL,
  receive_currency CHAR(3) NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('send', 'receive')),
  send_amount_minor BIGINT NOT NULL CHECK (send_amount_minor > 0),
  transfer_fee_minor BIGINT NOT NULL CHECK (transfer_fee_minor >= 0),
  funding_fee_minor BIGINT NOT NULL CHECK (funding_fee_minor >= 0),
  total_fee_minor BIGINT NOT NULL CHECK (total_fee_minor >= 0),
  net_converted_minor BIGINT NOT NULL CHECK (net_converted_minor > 0),
  receive_amount_minor BIGINT NOT NULL CHECK (receive_amount_minor > 0),
  exchange_rate NUMERIC(20, 8) NOT NULL,
  funding_method TEXT NOT NULL,
  delivery_method TEXT NOT NULL,
  rate_source TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Transfers & Immutable Event History
CREATE TABLE IF NOT EXISTS public.transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  recipient_id UUID NOT NULL REFERENCES public.recipients(id) ON DELETE RESTRICT,
  quote_id UUID NOT NULL REFERENCES public.transfer_quotes(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL,
  send_currency CHAR(3) NOT NULL,
  receive_currency CHAR(3) NOT NULL,
  send_amount_minor BIGINT NOT NULL CHECK (send_amount_minor > 0),
  total_fee_minor BIGINT NOT NULL CHECK (total_fee_minor >= 0),
  receive_amount_minor BIGINT NOT NULL CHECK (receive_amount_minor > 0),
  exchange_rate NUMERIC(20, 8) NOT NULL,
  funding_method TEXT NOT NULL,
  delivery_method TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'draft', 'awaiting_payment', 'payment_processing', 'funds_received',
    'compliance_review', 'processing', 'sent_to_payout_provider',
    'completed', 'failed', 'cancelled', 'refunded'
  )),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  provider_reference TEXT,
  estimated_arrival TEXT NOT NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_transfers_user_created ON public.transfers(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transfers_status ON public.transfers(status);

CREATE TABLE IF NOT EXISTS public.transfer_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id UUID NOT NULL REFERENCES public.transfers(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'user', 'provider', 'admin')),
  provider_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transfer_events_transfer ON public.transfer_events(transfer_id, created_at ASC);

-- 5. Double-Entry Financial Ledger (Append-Only)
CREATE TABLE IF NOT EXISTS public.ledger_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE RESTRICT,
  account_code TEXT NOT NULL UNIQUE,
  account_name TEXT NOT NULL,
  account_class TEXT NOT NULL CHECK (account_class IN ('asset', 'liability', 'revenue', 'expense')),
  currency CHAR(3) NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id UUID NOT NULL,
  ledger_account_id UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  transfer_id UUID REFERENCES public.transfers(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account ON public.ledger_entries(ledger_account_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_journal ON public.ledger_entries(journal_id);

-- 6. Webhook Deduplication, Notifications & Audit Logs
CREATE TABLE IF NOT EXISTS public.payment_provider_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_name TEXT NOT NULL,
  provider_event_id TEXT NOT NULL UNIQUE,
  transfer_id UUID REFERENCES public.transfers(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('transfer', 'security', 'account')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  transfer_id UUID REFERENCES public.transfers(id) ON DELETE SET NULL,
  read_at TIMESTAMPTZ,
  email_status TEXT NOT NULL DEFAULT 'not_configured',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Supabase Row Level Security (RLS)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_self_select ON public.users
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY profiles_self_access ON public.profiles
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY recipients_owner_access ON public.recipients
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY transfers_owner_select ON public.transfers
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY transfer_events_owner_select ON public.transfer_events
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.transfers t WHERE t.id = transfer_id AND t.user_id = auth.uid())
  );

CREATE POLICY notifications_owner_access ON public.notifications
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
