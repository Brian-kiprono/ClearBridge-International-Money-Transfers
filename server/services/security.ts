import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function getEncryptionKey(): Buffer {
  const raw = process.env.SESSION_SECRET || process.env.ENCRYPTION_KEY;
  if (raw && raw.length >= 16) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  // Ephemeral deterministic-per-process fallback only when env secret is unset in local demo mode
  if (!globalThis.__cbDemoEncryptionKey) {
    globalThis.__cbDemoEncryptionKey = crypto.randomBytes(32);
  }
  return globalThis.__cbDemoEncryptionKey;
}

declare global {
  var __cbDemoEncryptionKey: Buffer | undefined;
}

export function encryptSensitiveText(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function verifyHmacSignature(payload: string, signatureHeader: string, secret: string): boolean {
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function ensureSystemLedgerAccounts(db: DatabaseSync): void {
  const now = new Date().toISOString();
  const systemAccounts = [
    { code: 'SYS_FUNDING_CLEARING_USD', name: 'Platform Funding Clearing (USD)', cls: 'asset', ccy: 'USD' },
    { code: 'SYS_FUNDING_CLEARING_EUR', name: 'Platform Funding Clearing (EUR)', cls: 'asset', ccy: 'EUR' },
    { code: 'SYS_FUNDING_CLEARING_GBP', name: 'Platform Funding Clearing (GBP)', cls: 'asset', ccy: 'GBP' },
    { code: 'SYS_TRANSFER_LIABILITY_USD', name: 'Customer Transfer Clearing Liability (USD)', cls: 'liability', ccy: 'USD' },
    { code: 'SYS_TRANSFER_LIABILITY_EUR', name: 'Customer Transfer Clearing Liability (EUR)', cls: 'liability', ccy: 'EUR' },
    { code: 'SYS_TRANSFER_LIABILITY_GBP', name: 'Customer Transfer Clearing Liability (GBP)', cls: 'liability', ccy: 'GBP' },
    { code: 'SYS_FEE_REVENUE_USD', name: 'Platform Transfer Fee Revenue (USD)', cls: 'revenue', ccy: 'USD' },
    { code: 'SYS_FEE_REVENUE_EUR', name: 'Platform Transfer Fee Revenue (EUR)', cls: 'revenue', ccy: 'EUR' },
    { code: 'SYS_FEE_REVENUE_GBP', name: 'Platform Transfer Fee Revenue (GBP)', cls: 'revenue', ccy: 'GBP' },
    { code: 'SYS_PAYOUT_POOL_USD', name: 'International Payout Settlement Pool (USD)', cls: 'asset', ccy: 'USD' },
    { code: 'SYS_PAYOUT_POOL_EUR', name: 'International Payout Settlement Pool (EUR)', cls: 'asset', ccy: 'EUR' },
    { code: 'SYS_PAYOUT_POOL_GBP', name: 'International Payout Settlement Pool (GBP)', cls: 'asset', ccy: 'GBP' },
  ];

  const insert = db.prepare(`
    INSERT OR IGNORE INTO ledger_accounts (id, user_id, account_code, account_name, account_class, currency, is_simulated, created_at)
    VALUES (?, NULL, ?, ?, ?, ?, 1, ?)
  `);

  for (const acc of systemAccounts) {
    insert.run(crypto.randomUUID(), acc.code, acc.name, acc.cls, acc.ccy, now);
  }
}

export function ensureUserWalletLedgerAccounts(db: DatabaseSync, userId: string): void {
  const now = new Date().toISOString();
  const currencies = ['USD', 'EUR', 'GBP'];
  const insert = db.prepare(`
    INSERT OR IGNORE INTO ledger_accounts (id, user_id, account_code, account_name, account_class, currency, is_simulated, created_at)
    VALUES (?, ?, ?, ?, 'liability', ?, 1, ?)
  `);
  for (const ccy of currencies) {
    insert.run(
      crypto.randomUUID(),
      userId,
      `USER_WALLET_${userId}_${ccy}`,
      `Simulated ${ccy} Holding Account`,
      ccy,
      now
    );
  }
}
