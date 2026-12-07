import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db/client';
import type { CurrencyAccountBalance, LedgerEntryRecord } from '../../src/shared/types';
import { fromMinorUnits, formatMoney } from '../../src/lib/money';

export interface JournalLineInput {
  accountCode: string;
  currency: string;
  direction: 'debit' | 'credit';
  amountMinor: number;
  description: string;
}

/**
 * Posts a strictly balanced double-entry journal inside an active SQLite transaction.
 * Rejects any unbalanced journal where total debits !== total credits per currency.
 */
export function postBalancedJournal(
  db: DatabaseSync,
  transferId: string | null,
  lines: JournalLineInput[]
): string {
  if (lines.length < 2) {
    throw new Error('Double-entry journal requires at least two lines');
  }

  const totalsByCurrency = new Map<string, { debit: number; credit: number }>();

  for (const line of lines) {
    if (!Number.isInteger(line.amountMinor) || line.amountMinor <= 0) {
      throw new Error(`Invalid ledger line minor unit amount: ${line.amountMinor}`);
    }
    const entry = totalsByCurrency.get(line.currency) ?? { debit: 0, credit: 0 };
    if (line.direction === 'debit') {
      entry.debit += line.amountMinor;
    } else {
      entry.credit += line.amountMinor;
    }
    totalsByCurrency.set(line.currency, entry);
  }

  for (const [currency, totals] of totalsByCurrency.entries()) {
    if (totals.debit !== totals.credit) {
      throw new Error(
        `Unbalanced double-entry journal for ${currency}: debits=${totals.debit}, credits=${totals.credit}`
      );
    }
  }

  const journalId = crypto.randomUUID();
  const now = new Date().toISOString();

  const findAccount = db.prepare(`SELECT id, currency FROM ledger_accounts WHERE account_code = ?`);
  const insertAccount = db.prepare(`
    INSERT INTO ledger_accounts (id, user_id, account_code, account_name, account_class, currency, is_simulated, created_at)
    VALUES (?, NULL, ?, ?, 'asset', ?, 1, ?)
  `);
  const insertEntry = db.prepare(`
    INSERT INTO ledger_entries (id, journal_id, ledger_account_id, transfer_id, currency, direction, amount_minor, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const line of lines) {
    let acc = findAccount.get(line.accountCode) as { id: string; currency: string } | undefined;
    if (!acc) {
      const newAccId = crypto.randomUUID();
      insertAccount.run(
        newAccId,
        line.accountCode,
        `System Clearing (${line.currency})`,
        line.currency,
        now
      );
      acc = { id: newAccId, currency: line.currency };
    }
    insertEntry.run(
      crypto.randomUUID(),
      journalId,
      acc.id,
      transferId,
      line.currency,
      line.direction,
      line.amountMinor,
      line.description,
      now
    );
  }

  return journalId;
}

/**
 * Computes user currency balances strictly from immutable double-entry ledger entries.
 * Liability wallets increase on credit and decrease on debit.
 */
export function getUserLedgerBalances(db: DatabaseSync, userId: string): CurrencyAccountBalance[] {
  const rows = db
    .prepare(
      `
      SELECT
        la.id,
        la.user_id,
        la.currency,
        la.is_simulated,
        la.created_at,
        COALESCE(SUM(CASE WHEN le.direction = 'credit' THEN le.amount_minor ELSE -le.amount_minor END), 0) AS balance_minor,
        MAX(le.created_at) AS last_entry_at
      FROM ledger_accounts la
      LEFT JOIN ledger_entries le ON le.ledger_account_id = la.id
      WHERE la.user_id = ?
      GROUP BY la.id
      ORDER BY la.currency ASC
    `
    )
    .all(userId) as Array<{
    id: string;
    user_id: string;
    currency: string;
    is_simulated: number;
    created_at: string;
    balance_minor: number;
    last_entry_at: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    currency: row.currency,
    ledgerAccountId: row.id,
    balanceMinor: row.balance_minor,
    balanceFormatted: formatMoney(row.balance_minor, row.currency),
    isSimulated: Boolean(row.is_simulated),
    updatedAt: row.last_entry_at ?? row.created_at,
  }));
}

export function seedSimulatedOpeningBalance(
  userId: string,
  currency: string,
  amountMinor: number,
  description: string
): void {
  withTransaction((db) => {
    const walletCode = `USER_WALLET_${userId}_${currency}`;
    const existing = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM ledger_entries le JOIN ledger_accounts la ON la.id = le.ledger_account_id WHERE la.account_code = ?`
      )
      .get(walletCode) as { cnt: number };

    if (existing.cnt > 0) return;

    postBalancedJournal(db, null, [
      {
        accountCode: `SYS_FUNDING_CLEARING_${currency}`,
        currency,
        direction: 'debit',
        amountMinor,
        description: `Simulated demo allocation (${fromMinorUnits(amountMinor, currency)} ${currency})`,
      },
      {
        accountCode: walletCode,
        currency,
        direction: 'credit',
        amountMinor,
        description,
      },
    ]);
  });
}

export function getTransferLedgerEntries(db: DatabaseSync, transferId: string): LedgerEntryRecord[] {
  const rows = db
    .prepare(
      `
      SELECT
        le.id,
        le.journal_id,
        le.ledger_account_id,
        la.account_code,
        la.account_name,
        le.transfer_id,
        le.currency,
        le.direction,
        le.amount_minor,
        le.description,
        le.created_at
      FROM ledger_entries le
      JOIN ledger_accounts la ON la.id = le.ledger_account_id
      WHERE le.transfer_id = ?
      ORDER BY le.created_at ASC, le.direction DESC
    `
    )
    .all(transferId) as Array<{
    id: string;
    journal_id: string;
    ledger_account_id: string;
    account_code: string;
    account_name: string;
    transfer_id: string | null;
    currency: string;
    direction: 'debit' | 'credit';
    amount_minor: number;
    description: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    journalId: r.journal_id,
    ledgerAccountId: r.ledger_account_id,
    accountCode: r.account_code,
    accountName: r.account_name,
    transferId: r.transfer_id,
    currency: r.currency,
    direction: r.direction,
    amountMinor: r.amount_minor,
    amountFormatted: formatMoney(r.amount_minor, r.currency),
    description: r.description,
    createdAt: r.created_at,
  }));
}
