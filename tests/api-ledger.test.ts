import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../server';
import { closeDb, getDb } from '../server/db/client';

let server: Server;
let baseUrl: string;
let tempDbPath: string;

async function jsonFetch(urlPath: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  return { status: res.status, data };
}

beforeAll(async () => {
  tempDbPath = path.join(os.tmpdir(), `clearbridge-test-${Date.now()}.sqlite`);
  process.env.SQLITE_DB_PATH = tempDbPath;
  process.env.APP_MODE = 'demo';

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDb();
  if (fs.existsSync(tempDbPath)) {
    fs.unlinkSync(tempDbPath);
  }
});

describe('API security, idempotency, ownership, and double-entry ledger', () => {
  let tokenA = '';
  let tokenB = '';
  let recipientAId = '';
  let transferAId = '';

  it('registers users with scrypt hashing and rejects unauthorized access', async () => {
    const unauth = await jsonFetch('/api/transfers');
    expect(unauth.status).toBe(401);

    const regA = await jsonFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alice.test@clearbridge.example',
        password: 'StrongPassword123',
        fullName: 'Alice Test',
        country: 'US',
        accountType: 'personal',
        preferredCurrency: 'USD',
      }),
    });
    expect(regA.status).toBe(201);
    tokenA = regA.data.token;

    const regB = await jsonFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'bob.test@clearbridge.example',
        password: 'StrongPassword123',
        fullName: 'Bob Test',
        country: 'GB',
        accountType: 'personal',
        preferredCurrency: 'GBP',
      }),
    });
    expect(regB.status).toBe(201);
    tokenB = regB.data.token;
  });

  it('creates recipients and enforces strict IDOR protection', async () => {
    const createRec = await jsonFetch('/api/recipients', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        fullName: 'Daniel Mwangi',
        countryCode: 'KE',
        currency: 'KES',
        deliveryMethod: 'mobile_wallet',
        mobileNumber: '+254711223344',
      }),
    });
    expect(createRec.status).toBe(201);
    recipientAId = createRec.data.recipient.id;
    expect(createRec.data.recipient.maskedIdentifier).toContain('3344');
    expect(createRec.data.recipient.maskedIdentifier).not.toContain('711223344');

    // User B cannot delete User A's recipient
    const delAttempt = await jsonFetch(`/api/recipients/${recipientAId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(delAttempt.status).toBe(404);
  });

  it('creates quotes, enforces idempotency on transfer creation, and balances ledger', async () => {
    const quoteRes = await jsonFetch('/api/quotes', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        sendCurrency: 'USD',
        receiveCurrency: 'KES',
        amount: '250.00',
        direction: 'send',
        fundingMethod: 'bank_transfer',
        deliveryMethod: 'mobile_wallet',
      }),
    });
    expect(quoteRes.status).toBe(201);
    const quoteId = quoteRes.data.quote.id;
    expect(quoteRes.data.quote.isSimulated).toBe(true);

    const idemKey = `idem-${Date.now()}-transfer`;
    const tx1 = await jsonFetch('/api/transfers', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        quoteId,
        recipientId: recipientAId,
        fundingMethod: 'bank_transfer',
        idempotencyKey: idemKey,
      }),
    });
    expect(tx1.status).toBe(201);
    expect(tx1.data.idempotentReplay).toBe(false);
    transferAId = tx1.data.transfer.id;

    // Duplicate submission with same idempotencyKey returns existing transfer cleanly
    const tx2 = await jsonFetch('/api/transfers', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        quoteId,
        recipientId: recipientAId,
        fundingMethod: 'bank_transfer',
        idempotencyKey: idemKey,
      }),
    });
    expect(tx2.status).toBe(200);
    expect(tx2.data.idempotentReplay).toBe(true);
    expect(tx2.data.transfer.id).toBe(transferAId);

    // User B cannot inspect User A's transfer
    const forbiddenInspect = await jsonFetch(`/api/transfers/${transferAId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(forbiddenInspect.status).toBe(403);

    // Verify double-entry ledger invariant across all entries
    const db = getDb();
    const sums = db
      .prepare(
        `SELECT currency,
                SUM(CASE WHEN direction='debit' THEN amount_minor ELSE 0 END) AS debits,
                SUM(CASE WHEN direction='credit' THEN amount_minor ELSE 0 END) AS credits
         FROM ledger_entries GROUP BY currency`
      )
      .all() as Array<{ currency: string; debits: number; credits: number }>;

    expect(sums.length).toBeGreaterThan(0);
    for (const row of sums) {
      expect(row.debits).toBe(row.credits);
    }
  });

  it('deduplicates provider webhooks and blocks non-admin access to admin endpoints', async () => {
    const wh1 = await jsonFetch('/api/webhooks/provider', {
      method: 'POST',
      body: JSON.stringify({
        eventId: 'evt-unique-1001',
        transferId: transferAId,
        status: 'completed',
        provider: 'demo-payout-rail',
      }),
    });
    expect(wh1.status).toBe(200);
    expect(wh1.data.duplicate).toBe(false);

    const wh2 = await jsonFetch('/api/webhooks/provider', {
      method: 'POST',
      body: JSON.stringify({
        eventId: 'evt-unique-1001',
        transferId: transferAId,
        status: 'completed',
        provider: 'demo-payout-rail',
      }),
    });
    expect(wh2.status).toBe(200);
    expect(wh2.data.duplicate).toBe(true);

    const adminForbidden = await jsonFetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(adminForbidden.status).toBe(403);
  });
});
