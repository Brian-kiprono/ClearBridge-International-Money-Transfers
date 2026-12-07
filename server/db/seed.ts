import crypto from 'node:crypto';
import { runMigrations } from './migrate';
import { getDb, withTransaction } from './client';
import {
  encryptSensitiveText,
  ensureSystemLedgerAccounts,
  ensureUserWalletLedgerAccounts,
  hashPassword,
} from '../services/security';
import { seedSimulatedOpeningBalance } from '../services/ledger';
import { maskAccountIdentifier } from '../../src/lib/money';

export function seedDemoDatabase(): void {
  runMigrations();
  const db = getDb();

  const now = new Date().toISOString();

  withTransaction((tx) => {
    ensureSystemLedgerAccounts(tx);

    // 1. Seed default server-side pricing rules
    const pricingInsert = tx.prepare(`
      INSERT OR IGNORE INTO pricing_rules (id, funding_method, fixed_fee_usd, percentage_fee_bps, min_fee_usd, max_fee_usd, estimated_delivery, active, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    pricingInsert.run('rule_bank_transfer', 'bank_transfer', '2.50', 0, '1.50', '75.00', '1–2 business days', now);
    pricingInsert.run('rule_debit_card', 'debit_card', '2.50', 85, '2.50', '150.00', 'Minutes to 4 hours', now);
    pricingInsert.run('rule_credit_card', 'credit_card', '2.50', 195, '3.50', '250.00', 'Minutes to 4 hours', now);
    pricingInsert.run('rule_mobile_money', 'mobile_money', '1.80', 45, '1.20', '90.00', 'Under 30 minutes', now);

    // 2. Seed configurable corridors
    const corridorInsert = tx.prepare(`
      INSERT OR IGNORE INTO corridors (id, source_currency, destination_currency, destination_country_code, active, min_send_minor, max_send_minor, payout_provider, notes)
      VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
    `);
    corridorInsert.run('USD_GBP', 'USD', 'GBP', 'GB', 1000, 4000000, 'demo-payout-rail', 'Faster Payments simulation');
    corridorInsert.run('USD_EUR', 'USD', 'EUR', 'DE', 1000, 5000000, 'demo-payout-rail', 'SEPA Credit Transfer simulation');
    corridorInsert.run('USD_KES', 'USD', 'KES', 'KE', 1000, 2000000, 'demo-payout-rail', 'Mobile wallet & local bank simulation');
    corridorInsert.run('USD_NGN', 'USD', 'NGN', 'NG', 1000, 1500000, 'demo-payout-rail', 'NUBAN bank deposit simulation');
    corridorInsert.run('USD_INR', 'USD', 'INR', 'IN', 1000, 2500000, 'demo-payout-rail', 'IMPS/NEFT simulation');
    corridorInsert.run('GBP_EUR', 'GBP', 'EUR', 'DE', 1000, 4000000, 'demo-payout-rail', 'SEPA simulation');
    corridorInsert.run('EUR_KES', 'EUR', 'KES', 'KE', 1000, 2000000, 'demo-payout-rail', 'East Africa corridor simulation');
    corridorInsert.run('CAD_INR', 'CAD', 'INR', 'IN', 1000, 2500000, 'demo-payout-rail', 'India corridor simulation');
  });

  // 3. Seed clearly-marked Demo Customer account only if not already present (for APP_MODE=demo)
  const demoCustomerEmail = 'maya.lin@clearbridge.example';
  const existingUser = db
    .prepare(`SELECT id FROM users WHERE email = ?`)
    .get(demoCustomerEmail) as { id: string } | undefined;

  if (!existingUser) {
    const userId = crypto.randomUUID();
    const demoPass = process.env.DEMO_USER_PASSWORD || 'ClearBridgeDemo2026!';
    const pwHash = hashPassword(demoPass);

    withTransaction((tx) => {
      tx.prepare(
        `INSERT INTO users (id, email, password_hash, role, email_verified, mfa_enabled, account_status, created_at, updated_at)
         VALUES (?, ?, ?, 'customer', 1, 0, 'active', ?, ?)`
      ).run(userId, demoCustomerEmail, pwHash, now, now);

      tx.prepare(
        `INSERT INTO profiles (user_id, full_name, account_type, country, preferred_language, preferred_currency, verification_status, avatar_url, updated_at)
         VALUES (?, 'Maya Lin', 'business', 'US', 'en', 'USD', 'demo_verified', NULL, ?)`
      ).run(userId, now);

      tx.prepare(
        `INSERT INTO notification_preferences (user_id, email_transfers, email_security, in_app_transfers, in_app_account)
         VALUES (?, 1, 1, 1, 1)`
      ).run(userId);

      ensureUserWalletLedgerAccounts(tx, userId);
    });

    // Seed simulated multi-currency opening balances via double-entry journal
    seedSimulatedOpeningBalance(userId, 'USD', 1425000, 'Simulated USD demo balance ($14,250.00)');
    seedSimulatedOpeningBalance(userId, 'EUR', 385000, 'Simulated EUR demo balance (€3,850.00)');
    seedSimulatedOpeningBalance(userId, 'GBP', 210000, 'Simulated GBP demo balance (£2,100.00)');

    // Seed sample recipients and simulated historical transfers
    withTransaction((tx) => {
      const rec1Id = crypto.randomUUID();
      const rec2Id = crypto.randomUUID();
      const rec3Id = crypto.randomUUID();

      tx.prepare(
        `INSERT INTO recipients (id, user_id, full_name, nickname, country_code, currency, delivery_method, bank_name, encrypted_identifier, masked_identifier, routing_code_masked, is_preferred, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        rec1Id,
        userId,
        'Amara Okafor',
        'Lagos Studio Supplier',
        'NG',
        'NGN',
        'bank_deposit',
        'GTBank Nigeria',
        encryptSensitiveText('0148923410'),
        maskAccountIdentifier('0148923410'),
        null,
        1,
        now,
        now
      );

      tx.prepare(
        `INSERT INTO recipients (id, user_id, full_name, nickname, country_code, currency, delivery_method, bank_name, encrypted_identifier, masked_identifier, routing_code_masked, is_preferred, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        rec2Id,
        userId,
        'Klara Weber GmbH',
        'Berlin Textile Mill',
        'DE',
        'EUR',
        'bank_deposit',
        'Deutsche Bank',
        encryptSensitiveText('DE89370400440532013000'),
        maskAccountIdentifier('DE89370400440532013000'),
        'COBADEFFXXX',
        1,
        now,
        now
      );

      tx.prepare(
        `INSERT INTO recipients (id, user_id, full_name, nickname, country_code, currency, delivery_method, bank_name, encrypted_identifier, masked_identifier, routing_code_masked, is_preferred, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        rec3Id,
        userId,
        'David Kamau',
        'Nairobi Operations',
        'KE',
        'KES',
        'mobile_wallet',
        'M-Pesa Kenya',
        encryptSensitiveText('+254712345678'),
        maskAccountIdentifier('+254712345678'),
        null,
        0,
        now,
        now
      );

      const t1Date = new Date(Date.now() - 1000 * 60 * 60 * 24 * 6).toISOString();
      const t2Date = new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString();
      const q1Id = crypto.randomUUID();
      const q2Id = crypto.randomUUID();
      const t1Id = crypto.randomUUID();
      const t2Id = crypto.randomUUID();

      tx.prepare(
        `INSERT INTO transfer_quotes (id, user_id, send_currency, receive_currency, direction, send_amount_minor, transfer_fee_minor, funding_fee_minor, total_fee_minor, net_converted_minor, receive_amount_minor, exchange_rate, funding_method, delivery_method, rate_source, is_simulated, expires_at, created_at)
         VALUES (?, ?, 'USD', 'EUR', 'send', 250000, 1125, 0, 1125, 248875, 229313, '0.921400', 'bank_transfer', 'bank_deposit', 'demo-simulated-fx', 1, ?, ?)`
      ).run(q1Id, userId, t1Date, t1Date);

      tx.prepare(
        `INSERT INTO transfers (id, reference, user_id, recipient_id, quote_id, idempotency_key, send_currency, receive_currency, send_amount_minor, total_fee_minor, receive_amount_minor, exchange_rate, funding_method, delivery_method, status, is_simulated, provider_reference, estimated_arrival, completed_at, created_at, updated_at)
         VALUES (?, 'CB-2026-84120', ?, ?, ?, 'seed-tx-1', 'USD', 'EUR', 250000, 1125, 229313, '0.921400', 'bank_transfer', 'bank_deposit', 'completed', 1, 'SIM-OUT-9041A2', '1–2 business days', ?, ?, ?)`
      ).run(t1Id, userId, rec2Id, q1Id, t1Date, t1Date, t1Date);

      const evInsert = tx.prepare(
        `INSERT INTO transfer_events (id, transfer_id, status, title, description, actor_type, provider_reference, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      evInsert.run(crypto.randomUUID(), t1Id, 'awaiting_payment', 'Transfer initiated', 'Quote locked and simulated funding instructions generated.', 'user', null, t1Date);
      evInsert.run(crypto.randomUUID(), t1Id, 'funds_received', 'Simulated funds received', 'Double-entry clearing journal posted.', 'system', 'SIM-PAY-4410B1', t1Date);
      evInsert.run(crypto.randomUUID(), t1Id, 'completed', 'Simulated payout completed', 'Settled via simulated SEPA demonstration rail.', 'provider', 'SIM-OUT-9041A2', t1Date);

      tx.prepare(
        `INSERT INTO transfer_quotes (id, user_id, send_currency, receive_currency, direction, send_amount_minor, transfer_fee_minor, funding_fee_minor, total_fee_minor, net_converted_minor, receive_amount_minor, exchange_rate, funding_method, delivery_method, rate_source, is_simulated, expires_at, created_at)
         VALUES (?, ?, 'USD', 'KES', 'send', 65000, 408, 293, 701, 64299, 8323506, '129.450000', 'mobile_money', 'mobile_wallet', 'demo-simulated-fx', 1, ?, ?)`
      ).run(q2Id, userId, t2Date, t2Date);

      tx.prepare(
        `INSERT INTO transfers (id, reference, user_id, recipient_id, quote_id, idempotency_key, send_currency, receive_currency, send_amount_minor, total_fee_minor, receive_amount_minor, exchange_rate, funding_method, delivery_method, status, is_simulated, provider_reference, estimated_arrival, completed_at, created_at, updated_at)
         VALUES (?, 'CB-2026-84905', ?, ?, ?, 'seed-tx-2', 'USD', 'KES', 65000, 701, 8323506, '129.450000', 'mobile_money', 'mobile_wallet', 'sent_to_payout_provider', 1, 'SIM-OUT-773C19', 'Under 30 minutes', NULL, ?, ?)`
      ).run(t2Id, userId, rec3Id, q2Id, t2Date, t2Date);

      evInsert.run(crypto.randomUUID(), t2Id, 'awaiting_payment', 'Transfer initiated', 'Quote locked for USD → KES corridor.', 'user', null, t2Date);
      evInsert.run(crypto.randomUUID(), t2Id, 'funds_received', 'Simulated funds received', 'Double-entry clearing journal recorded.', 'system', 'SIM-PAY-7120F8', t2Date);
      evInsert.run(crypto.randomUUID(), t2Id, 'sent_to_payout_provider', 'Sent to simulated payout partner', 'Awaiting simulated delivery confirmation.', 'provider', 'SIM-OUT-773C19', t2Date);

      tx.prepare(
        `INSERT INTO notifications (id, user_id, category, title, body, transfer_id, read_at, email_status, created_at)
         VALUES (?, ?, 'transfer', 'Simulated transfer CB-2026-84905 in transit', 'Sent to simulated payout partner for David Kamau (KES 83,235.06).', ?, NULL, 'not_configured', ?)`
      ).run(crypto.randomUUID(), userId, t2Id, t2Date);
    });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedDemoDatabase();
  console.log('ClearBridge demo database seeded successfully.');
}
