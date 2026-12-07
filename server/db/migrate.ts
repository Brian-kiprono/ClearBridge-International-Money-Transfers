import { getDb } from './client';

export function runMigrations(): void {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'support', 'compliance', 'admin')),
      email_verified INTEGER NOT NULL DEFAULT 0,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'restricted', 'suspended')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'personal' CHECK (account_type IN ('personal', 'business')),
      country TEXT NOT NULL DEFAULT 'US',
      preferred_language TEXT NOT NULL DEFAULT 'en',
      preferred_currency TEXT NOT NULL DEFAULT 'USD',
      verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'demo_pending', 'demo_verified', 'requires_provider')),
      avatar_url TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);

    CREATE TABLE IF NOT EXISTS verification_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_type TEXT NOT NULL CHECK (token_type IN ('email_verify', 'password_reset')),
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipients (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      nickname TEXT,
      country_code TEXT NOT NULL,
      currency TEXT NOT NULL,
      delivery_method TEXT NOT NULL CHECK (delivery_method IN ('bank_deposit', 'mobile_wallet', 'instant_rail')),
      bank_name TEXT,
      encrypted_identifier TEXT NOT NULL,
      masked_identifier TEXT NOT NULL,
      routing_code_masked TEXT,
      is_preferred INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_recipients_user ON recipients(user_id);

    CREATE TABLE IF NOT EXISTS pricing_rules (
      id TEXT PRIMARY KEY,
      funding_method TEXT NOT NULL UNIQUE CHECK (funding_method IN ('bank_transfer', 'debit_card', 'credit_card', 'mobile_money')),
      fixed_fee_usd TEXT NOT NULL,
      percentage_fee_bps INTEGER NOT NULL CHECK (percentage_fee_bps >= 0 AND percentage_fee_bps <= 1000),
      min_fee_usd TEXT NOT NULL,
      max_fee_usd TEXT NOT NULL,
      estimated_delivery TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS corridors (
      id TEXT PRIMARY KEY,
      source_currency TEXT NOT NULL,
      destination_currency TEXT NOT NULL,
      destination_country_code TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      min_send_minor INTEGER NOT NULL CHECK (min_send_minor > 0),
      max_send_minor INTEGER NOT NULL CHECK (max_send_minor >= min_send_minor),
      payout_provider TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS transfer_quotes (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      send_currency TEXT NOT NULL,
      receive_currency TEXT NOT NULL,
      direction TEXT NOT NULL CHECK (direction IN ('send', 'receive')),
      send_amount_minor INTEGER NOT NULL CHECK (send_amount_minor > 0),
      transfer_fee_minor INTEGER NOT NULL CHECK (transfer_fee_minor >= 0),
      funding_fee_minor INTEGER NOT NULL CHECK (funding_fee_minor >= 0),
      total_fee_minor INTEGER NOT NULL CHECK (total_fee_minor >= 0),
      net_converted_minor INTEGER NOT NULL CHECK (net_converted_minor > 0),
      receive_amount_minor INTEGER NOT NULL CHECK (receive_amount_minor > 0),
      exchange_rate TEXT NOT NULL,
      funding_method TEXT NOT NULL,
      delivery_method TEXT NOT NULL,
      rate_source TEXT NOT NULL,
      is_simulated INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transfers (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      recipient_id TEXT NOT NULL REFERENCES recipients(id) ON DELETE RESTRICT,
      quote_id TEXT NOT NULL REFERENCES transfer_quotes(id) ON DELETE RESTRICT,
      idempotency_key TEXT NOT NULL,
      send_currency TEXT NOT NULL,
      receive_currency TEXT NOT NULL,
      send_amount_minor INTEGER NOT NULL CHECK (send_amount_minor > 0),
      total_fee_minor INTEGER NOT NULL CHECK (total_fee_minor >= 0),
      receive_amount_minor INTEGER NOT NULL CHECK (receive_amount_minor > 0),
      exchange_rate TEXT NOT NULL,
      funding_method TEXT NOT NULL,
      delivery_method TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN (
        'draft', 'awaiting_payment', 'payment_processing', 'funds_received',
        'compliance_review', 'processing', 'sent_to_payout_provider',
        'completed', 'failed', 'cancelled', 'refunded'
      )),
      is_simulated INTEGER NOT NULL DEFAULT 1,
      provider_reference TEXT,
      estimated_arrival TEXT NOT NULL,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS idx_transfers_user_created ON transfers(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_transfers_status ON transfers(status);

    CREATE TABLE IF NOT EXISTS transfer_events (
      id TEXT PRIMARY KEY,
      transfer_id TEXT NOT NULL REFERENCES transfers(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'user', 'provider', 'admin')),
      provider_reference TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_transfer_events_transfer ON transfer_events(transfer_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS ledger_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
      account_code TEXT NOT NULL UNIQUE,
      account_name TEXT NOT NULL,
      account_class TEXT NOT NULL CHECK (account_class IN ('asset', 'liability', 'revenue', 'expense')),
      currency TEXT NOT NULL,
      is_simulated INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      journal_id TEXT NOT NULL,
      ledger_account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
      transfer_id TEXT REFERENCES transfers(id) ON DELETE RESTRICT,
      currency TEXT NOT NULL,
      direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
      amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
      description TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ledger_entries_account ON ledger_entries(ledger_account_id);
    CREATE INDEX IF NOT EXISTS idx_ledger_entries_journal ON ledger_entries(journal_id);

    CREATE TABLE IF NOT EXISTS payment_provider_events (
      id TEXT PRIMARY KEY,
      provider_name TEXT NOT NULL,
      provider_event_id TEXT NOT NULL UNIQUE,
      transfer_id TEXT REFERENCES transfers(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK (category IN ('transfer', 'security', 'account')),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      transfer_id TEXT REFERENCES transfers(id) ON DELETE SET NULL,
      read_at TEXT,
      email_status TEXT NOT NULL DEFAULT 'not_configured',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email_transfers INTEGER NOT NULL DEFAULT 1,
      email_security INTEGER NOT NULL DEFAULT 1,
      in_app_transfers INTEGER NOT NULL DEFAULT 1,
      in_app_account INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations();
  console.log('ClearBridge SQLite migrations applied successfully.');
}
