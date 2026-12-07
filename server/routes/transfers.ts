import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb, withTransaction } from '../db/client';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { CreateTransferSchema } from '../../src/shared/validation';
import { formatMoney } from '../../src/lib/money';
import { getPaymentCollectionProvider, getPayoutProvider } from '../providers/adapters';
import { getTransferLedgerEntries, getUserLedgerBalances, postBalancedJournal } from '../services/ledger';
import { verifyHmacSignature } from '../services/security';
import type { TransferEvent, TransferRecord, TransferStatus } from '../../src/shared/types';
import type { DeliveryMethodCode, FundingMethodCode } from '../../src/config/platform';

const router = Router();

function mapTransferRow(row: Record<string, unknown>): TransferRecord {
  const sendCurrency = String(row.send_currency);
  const receiveCurrency = String(row.receive_currency);
  const sendAmountMinor = Number(row.send_amount_minor);
  const totalFeeMinor = Number(row.total_fee_minor);
  const receiveAmountMinor = Number(row.receive_amount_minor);

  return {
    id: String(row.id),
    reference: String(row.reference),
    userId: String(row.user_id),
    recipientId: String(row.recipient_id),
    recipientName: String(row.recipient_name || 'Recipient'),
    recipientCountry: String(row.recipient_country || ''),
    recipientMaskedAccount: String(row.recipient_masked || ''),
    quoteId: String(row.quote_id),
    idempotencyKey: String(row.idempotency_key),
    sendCurrency,
    receiveCurrency,
    sendAmountMinor,
    sendAmountFormatted: formatMoney(sendAmountMinor, sendCurrency),
    totalFeeMinor,
    totalFeeFormatted: formatMoney(totalFeeMinor, sendCurrency),
    receiveAmountMinor,
    receiveAmountFormatted: formatMoney(receiveAmountMinor, receiveCurrency),
    exchangeRate: String(row.exchange_rate),
    fundingMethod: row.funding_method as FundingMethodCode,
    deliveryMethod: row.delivery_method as DeliveryMethodCode,
    status: row.status as TransferStatus,
    isSimulated: Boolean(row.is_simulated),
    providerReference: row.provider_reference ? String(row.provider_reference) : null,
    estimatedArrival: String(row.estimated_arrival),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function getTransferQueryBase(): string {
  return `
    SELECT
      t.*,
      r.full_name AS recipient_name,
      r.country_code AS recipient_country,
      r.masked_identifier AS recipient_masked
    FROM transfers t
    JOIN recipients r ON r.id = t.recipient_id
  `;
}

router.get('/dashboard/summary', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;

  const balances = getUserLedgerBalances(db, userId);

  const recentRows = db
    .prepare(`${getTransferQueryBase()} WHERE t.user_id = ? ORDER BY t.created_at DESC LIMIT 6`)
    .all(userId) as Array<Record<string, unknown>>;

  const stats = db
    .prepare(
      `SELECT
         COUNT(*) AS total_count,
         SUM(CASE WHEN status IN ('awaiting_payment','payment_processing','funds_received','compliance_review','processing','sent_to_payout_provider') THEN 1 ELSE 0 END) AS pending_count,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count
       FROM transfers WHERE user_id = ?`
    )
    .get(userId) as { total_count: number; pending_count: number | null; completed_count: number | null };

  const monthlySeries = db
    .prepare(
      `SELECT
         substr(created_at, 1, 7) AS month,
         COUNT(*) AS transfer_count,
         SUM(send_amount_minor) AS total_send_minor,
         send_currency
       FROM transfers
       WHERE user_id = ? AND status != 'cancelled'
       GROUP BY substr(created_at, 1, 7), send_currency
       ORDER BY month ASC
       LIMIT 12`
    )
    .all(userId) as Array<{
    month: string;
    transfer_count: number;
    total_send_minor: number;
    send_currency: string;
  }>;

  const corridorDistribution = db
    .prepare(
      `SELECT
         send_currency || ' → ' || receive_currency AS corridor,
         COUNT(*) AS count,
         SUM(send_amount_minor) AS volume_minor
       FROM transfers
       WHERE user_id = ?
       GROUP BY send_currency, receive_currency
       ORDER BY count DESC`
    )
    .all(userId) as Array<{ corridor: string; count: number; volume_minor: number }>;

  res.json({
    balances,
    recentTransfers: recentRows.map(mapTransferRow),
    metrics: {
      totalTransfers: stats.total_count || 0,
      pendingTransfers: stats.pending_count || 0,
      completedTransfers: stats.completed_count || 0,
    },
    monthlySeries,
    corridorDistribution,
    isSimulated: true,
  });
});

router.get('/transfers', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const search = String(req.query.q || '').trim().toLowerCase();
  const status = String(req.query.status || '').trim();
  const currency = String(req.query.currency || '').trim().toUpperCase();
  const fromDate = String(req.query.from || '').trim();
  const toDate = String(req.query.to || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(5, Number(req.query.limit || 15)));
  const offset = (page - 1) * limit;

  let where = `WHERE t.user_id = ?`;
  const params: Array<string | number> = [userId];

  if (status) {
    where += ` AND t.status = ?`;
    params.push(status);
  }
  if (currency) {
    where += ` AND (t.send_currency = ? OR t.receive_currency = ?)`;
    params.push(currency, currency);
  }
  if (fromDate) {
    where += ` AND t.created_at >= ?`;
    params.push(fromDate);
  }
  if (toDate) {
    where += ` AND t.created_at <= ?`;
    params.push(`${toDate}T23:59:59.999Z`);
  }
  if (search) {
    where += ` AND (LOWER(t.reference) LIKE ? OR LOWER(r.full_name) LIKE ?)`;
    const pat = `%${search}%`;
    params.push(pat, pat);
  }

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM transfers t JOIN recipients r ON r.id = t.recipient_id ${where}`)
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(
      `${getTransferQueryBase()} ${where} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;

  res.json({
    transfers: rows.map(mapTransferRow),
    pagination: {
      page,
      limit,
      total: totalRow.cnt,
      totalPages: Math.max(1, Math.ceil(totalRow.cnt / limit)),
    },
  });
});

router.post('/transfers', requireAuth, async (req: AuthenticatedRequest, res) => {
  if (req.user!.accountStatus !== 'active') {
    res.status(403).json({
      error: { code: 'ACCOUNT_RESTRICTED', message: 'Your account is restricted from creating new transfers.' },
    });
    return;
  }

  const parsed = CreateTransferSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid transfer payload',
      },
    });
    return;
  }

  const db = getDb();
  const userId = req.user!.id;
  const { quoteId, recipientId, fundingMethod, idempotencyKey, paymentToken } = parsed.data;

  // 1. Idempotency check
  const existingTransfer = db
    .prepare(`${getTransferQueryBase()} WHERE t.user_id = ? AND t.idempotency_key = ?`)
    .get(userId, idempotencyKey) as Record<string, unknown> | undefined;

  if (existingTransfer) {
    res.status(200).json({
      transfer: mapTransferRow(existingTransfer),
      idempotentReplay: true,
    });
    return;
  }

  // 2. Verify quote validity and expiry
  const quote = db.prepare(`SELECT * FROM transfer_quotes WHERE id = ?`).get(quoteId) as
    | {
        id: string;
        user_id: string | null;
        send_currency: string;
        receive_currency: string;
        send_amount_minor: number;
        total_fee_minor: number;
        net_converted_minor: number;
        receive_amount_minor: number;
        exchange_rate: string;
        funding_method: FundingMethodCode;
        delivery_method: DeliveryMethodCode;
        is_simulated: number;
        expires_at: string;
      }
    | undefined;

  if (!quote) {
    res.status(404).json({ error: { code: 'QUOTE_NOT_FOUND', message: 'Transfer quote not found' } });
    return;
  }
  if (quote.user_id && quote.user_id !== userId) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Quote belongs to another account' } });
    return;
  }
  if (new Date(quote.expires_at).getTime() <= Date.now()) {
    res.status(409).json({
      error: { code: 'QUOTE_EXPIRED', message: 'Your exchange-rate quote has expired. Please refresh your quote.' },
    });
    return;
  }

  // 3. Ownership check on recipient (prevent IDOR)
  const recipient = db
    .prepare(`SELECT * FROM recipients WHERE id = ? AND user_id = ?`)
    .get(recipientId, userId) as
    | {
        id: string;
        full_name: string;
        country_code: string;
        currency: string;
        delivery_method: DeliveryMethodCode;
      }
    | undefined;

  if (!recipient) {
    res.status(404).json({ error: { code: 'RECIPIENT_NOT_FOUND', message: 'Selected recipient not found' } });
    return;
  }

  if (recipient.currency !== quote.receive_currency) {
    res.status(400).json({
      error: {
        code: 'CURRENCY_MISMATCH',
        message: `Recipient accepts ${recipient.currency}, but quote targets ${quote.receive_currency}`,
      },
    });
    return;
  }

  const transferId = crypto.randomUUID();
  const reference = `CB-${new Date().getFullYear()}-${crypto.randomInt(10000, 99999)}`;

  // 4. Invoke provider adapters (Demo or Configured Provider)
  const paymentCollector = getPaymentCollectionProvider();
  const payoutProvider = getPayoutProvider();

  const paymentResult = await paymentCollector.collectPayment({
    transferId,
    userId,
    amountMinor: quote.send_amount_minor,
    currency: quote.send_currency,
    fundingMethod,
    paymentToken,
    idempotencyKey,
  });

  if (paymentResult.status === 'failed') {
    res.status(502).json({
      error: { code: 'PAYMENT_COLLECTION_FAILED', message: paymentResult.message },
    });
    return;
  }

  const payoutResult = await payoutProvider.initiatePayout({
    transferId,
    reference,
    amountMinor: quote.receive_amount_minor,
    currency: quote.receive_currency,
    recipientName: recipient.full_name,
    recipientCountry: recipient.country_code,
    deliveryMethod: quote.delivery_method,
  });

  const pricingRule = db
    .prepare(`SELECT estimated_delivery FROM pricing_rules WHERE funding_method = ?`)
    .get(fundingMethod) as { estimated_delivery: string } | undefined;
  const estimatedArrival = pricingRule?.estimated_delivery || '1–2 business days';

  const now = new Date().toISOString();

  // 5. Commit transfer, immutable events, balanced double-entry ledger, and notification atomically
  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO transfers (
         id, reference, user_id, recipient_id, quote_id, idempotency_key,
         send_currency, receive_currency, send_amount_minor, total_fee_minor,
         receive_amount_minor, exchange_rate, funding_method, delivery_method,
         status, is_simulated, provider_reference, estimated_arrival, completed_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    ).run(
      transferId,
      reference,
      userId,
      recipient.id,
      quote.id,
      idempotencyKey,
      quote.send_currency,
      quote.receive_currency,
      quote.send_amount_minor,
      quote.total_fee_minor,
      quote.receive_amount_minor,
      quote.exchange_rate,
      fundingMethod,
      quote.delivery_method,
      payoutResult.status,
      paymentResult.isSimulated || payoutResult.isSimulated ? 1 : 0,
      payoutResult.providerReference,
      estimatedArrival,
      now,
      now
    );

    const insertEvent = tx.prepare(
      `INSERT INTO transfer_events (id, transfer_id, status, title, description, actor_type, provider_reference, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    insertEvent.run(
      crypto.randomUUID(),
      transferId,
      'awaiting_payment',
      'Transfer initiated',
      `Locked quote ${quote.exchange_rate} (${quote.send_currency} → ${quote.receive_currency}).`,
      'user',
      null,
      now
    );

    insertEvent.run(
      crypto.randomUUID(),
      transferId,
      'funds_received',
      paymentResult.isSimulated ? 'Simulated funding received' : 'Funds received',
      paymentResult.message,
      'system',
      paymentResult.providerReference,
      now
    );

    insertEvent.run(
      crypto.randomUUID(),
      transferId,
      payoutResult.status,
      payoutResult.isSimulated ? 'Sent to simulated payout rail' : 'Sent to payout partner',
      payoutResult.message,
      'provider',
      payoutResult.providerReference,
      now
    );

    // Double-entry ledger journal: Debits === Credits in send_currency
    const journalLines = [
      {
        accountCode: `SYS_FUNDING_CLEARING_${quote.send_currency}`,
        currency: quote.send_currency,
        direction: 'debit' as const,
        amountMinor: quote.send_amount_minor,
        description: `Funding collected for ${reference}`,
      },
      {
        accountCode: `SYS_TRANSFER_LIABILITY_${quote.send_currency}`,
        currency: quote.send_currency,
        direction: 'credit' as const,
        amountMinor: quote.net_converted_minor,
        description: `Clearing liability for ${reference}`,
      },
    ];

    if (quote.total_fee_minor > 0) {
      journalLines.push({
        accountCode: `SYS_FEE_REVENUE_${quote.send_currency}`,
        currency: quote.send_currency,
        direction: 'credit' as const,
        amountMinor: quote.total_fee_minor,
        description: `Transparent transfer fee for ${reference}`,
      });
    }

    postBalancedJournal(tx, transferId, journalLines);

    tx.prepare(
      `INSERT INTO notifications (id, user_id, category, title, body, transfer_id, read_at, email_status, created_at)
       VALUES (?, ?, 'transfer', ?, ?, ?, NULL, 'not_configured', ?)`
    ).run(
      crypto.randomUUID(),
      userId,
      `Simulated transfer ${reference} submitted`,
      `${formatMoney(quote.send_amount_minor, quote.send_currency)} to ${recipient.full_name} is queued on the simulated payout rail.`,
      transferId,
      now
    );
  });

  const created = db
    .prepare(`${getTransferQueryBase()} WHERE t.id = ?`)
    .get(transferId) as Record<string, unknown>;

  res.status(201).json({
    transfer: mapTransferRow(created),
    idempotentReplay: false,
  });
});

router.get('/transfers/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const row = db
    .prepare(`${getTransferQueryBase()} WHERE t.id = ?`)
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Transfer not found' } });
    return;
  }

  const isPrivileged = ['admin', 'compliance', 'support'].includes(req.user!.role);
  if (String(row.user_id) !== req.user!.id && !isPrivileged) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
    return;
  }

  const eventsRows = db
    .prepare(`SELECT * FROM transfer_events WHERE transfer_id = ? ORDER BY created_at ASC`)
    .all(req.params.id) as Array<Record<string, unknown>>;

  const events: TransferEvent[] = eventsRows.map((e) => ({
    id: String(e.id),
    transferId: String(e.transfer_id),
    status: e.status as TransferStatus,
    title: String(e.title),
    description: String(e.description),
    actorType: e.actor_type as TransferEvent['actorType'],
    providerReference: e.provider_reference ? String(e.provider_reference) : null,
    createdAt: String(e.created_at),
  }));

  const ledgerEntries = getTransferLedgerEntries(db, req.params.id);

  const transfer = mapTransferRow(row);
  transfer.events = events;

  res.json({ transfer, ledgerEntries });
});

router.post('/transfers/:id/simulate-advance', requireAuth, (req: AuthenticatedRequest, res) => {
  if ((process.env.APP_MODE || 'demo') !== 'demo') {
    res.status(403).json({
      error: { code: 'DEMO_ONLY', message: 'Manual payout simulation is disabled in production mode.' },
    });
    return;
  }

  const action = String(req.body?.action || 'complete');
  if (!['complete', 'cancel'].includes(action)) {
    res.status(400).json({ error: { code: 'INVALID_ACTION', message: 'Supported actions: complete, cancel' } });
    return;
  }

  const db = getDb();
  const transfer = db
    .prepare(`SELECT t.*, q.net_converted_minor FROM transfers t JOIN transfer_quotes q ON q.id = t.quote_id WHERE t.id = ? AND t.user_id = ?`)
    .get(req.params.id, req.user!.id) as
    | {
        id: string;
        reference: string;
        user_id: string;
        send_currency: string;
        send_amount_minor: number;
        total_fee_minor: number;
        net_converted_minor: number;
        status: TransferStatus;
      }
    | undefined;

  if (!transfer) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Transfer not found' } });
    return;
  }

  if (['completed', 'cancelled', 'refunded', 'failed'].includes(transfer.status)) {
    res.status(409).json({
      error: { code: 'TERMINAL_STATE', message: `Transfer is already in terminal state: ${transfer.status}` },
    });
    return;
  }

  const now = new Date().toISOString();

  withTransaction((tx) => {
    if (action === 'complete') {
      tx.prepare(`UPDATE transfers SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?`).run(
        now,
        now,
        transfer.id
      );
      tx.prepare(
        `INSERT INTO transfer_events (id, transfer_id, status, title, description, actor_type, provider_reference, created_at)
         VALUES (?, ?, 'completed', 'Simulated payout settled', 'Demonstration payout simulation confirmed recipient settlement.', 'provider', ?, ?)`
      ).run(crypto.randomUUID(), transfer.id, `SIM-SETTLE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, now);

      postBalancedJournal(tx, transfer.id, [
        {
          accountCode: `SYS_TRANSFER_LIABILITY_${transfer.send_currency}`,
          currency: transfer.send_currency,
          direction: 'debit',
          amountMinor: transfer.net_converted_minor,
          description: `Simulated settlement release for ${transfer.reference}`,
        },
        {
          accountCode: `SYS_PAYOUT_POOL_${transfer.send_currency}`,
          currency: transfer.send_currency,
          direction: 'credit',
          amountMinor: transfer.net_converted_minor,
          description: `Simulated payout settled for ${transfer.reference}`,
        },
      ]);

      tx.prepare(
        `INSERT INTO notifications (id, user_id, category, title, body, transfer_id, read_at, email_status, created_at)
         VALUES (?, ?, 'transfer', ?, ?, ?, NULL, 'not_configured', ?)`
      ).run(
        crypto.randomUUID(),
        transfer.user_id,
        `Simulated transfer ${transfer.reference} completed`,
        `Demo simulation marked ${transfer.reference} as settled.`,
        transfer.id,
        now
      );
    } else {
      tx.prepare(`UPDATE transfers SET status = 'refunded', updated_at = ? WHERE id = ?`).run(now, transfer.id);
      tx.prepare(
        `INSERT INTO transfer_events (id, transfer_id, status, title, description, actor_type, provider_reference, created_at)
         VALUES (?, ?, 'refunded', 'Simulated transfer cancelled & refunded', 'Reversing double-entry journal posted to restore clearing balance.', 'user', NULL, ?)`
      ).run(crypto.randomUUID(), transfer.id, now);

      const reversingLines = [
        {
          accountCode: `SYS_TRANSFER_LIABILITY_${transfer.send_currency}`,
          currency: transfer.send_currency,
          direction: 'debit' as const,
          amountMinor: transfer.net_converted_minor,
          description: `Reversal of clearing liability for ${transfer.reference}`,
        },
        {
          accountCode: `SYS_FUNDING_CLEARING_${transfer.send_currency}`,
          currency: transfer.send_currency,
          direction: 'credit' as const,
          amountMinor: transfer.send_amount_minor,
          description: `Simulated refund to funding clearing for ${transfer.reference}`,
        },
      ];
      if (transfer.total_fee_minor > 0) {
        reversingLines.push({
          accountCode: `SYS_FEE_REVENUE_${transfer.send_currency}`,
          currency: transfer.send_currency,
          direction: 'debit' as const,
          amountMinor: transfer.total_fee_minor,
          description: `Fee reversal for ${transfer.reference}`,
        });
      }
      postBalancedJournal(tx, transfer.id, reversingLines);
    }
  });

  const updated = db
    .prepare(`${getTransferQueryBase()} WHERE t.id = ?`)
    .get(transfer.id) as Record<string, unknown>;
  res.json({ transfer: mapTransferRow(updated) });
});

router.post('/webhooks/provider', (req, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  const signature = String(req.headers['x-provider-signature'] || '');
  const rawBody = JSON.stringify(req.body || {});

  if (secret && (!signature || !verifyHmacSignature(rawBody, signature, secret))) {
    res.status(401).json({ error: { code: 'INVALID_SIGNATURE', message: 'Webhook signature invalid' } });
    return;
  }

  const eventId = String(req.body?.eventId || '');
  const transferId = String(req.body?.transferId || '');
  const status = String(req.body?.status || '') as TransferStatus;
  if (!eventId || !transferId || !['completed', 'failed'].includes(status)) {
    res.status(400).json({ error: { code: 'INVALID_WEBHOOK_PAYLOAD', message: 'Missing required webhook fields' } });
    return;
  }

  const db = getDb();
  const duplicate = db
    .prepare(`SELECT id FROM payment_provider_events WHERE provider_event_id = ?`)
    .get(eventId);
  if (duplicate) {
    res.status(200).json({ acknowledged: true, duplicate: true });
    return;
  }

  const now = new Date().toISOString();
  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO payment_provider_events (id, provider_name, provider_event_id, transfer_id, event_type, payload_json, processed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), String(req.body?.provider || 'external'), eventId, transferId, status, rawBody, now);

    tx.prepare(`UPDATE transfers SET status = ?, updated_at = ? WHERE id = ?`).run(status, now, transferId);
    tx.prepare(
      `INSERT INTO transfer_events (id, transfer_id, status, title, description, actor_type, provider_reference, created_at)
       VALUES (?, ?, ?, ?, ?, 'provider', ?, ?)`
    ).run(
      crypto.randomUUID(),
      transferId,
      status,
      `Provider webhook: ${status}`,
      'Verified provider webhook event processed.',
      eventId,
      now
    );
  });

  res.status(200).json({ acknowledged: true, duplicate: false });
});

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  // Neutralize spreadsheet formula prefixes
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

router.get('/statements/csv', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare(`${getTransferQueryBase()} WHERE t.user_id = ? ORDER BY t.created_at DESC LIMIT 1000`)
    .all(req.user!.id) as Array<Record<string, unknown>>;

  const headers = [
    'Reference',
    'Created At',
    'Recipient',
    'Destination Country',
    'Send Currency',
    'Send Amount',
    'Fee',
    'Exchange Rate',
    'Receive Currency',
    'Receive Amount',
    'Funding Method',
    'Status',
    'Environment',
  ];

  const csvLines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    const t = mapTransferRow(r);
    csvLines.push(
      [
        t.reference,
        t.createdAt,
        t.recipientName,
        t.recipientCountry,
        t.sendCurrency,
        t.sendAmountFormatted,
        t.totalFeeFormatted,
        t.exchangeRate,
        t.receiveCurrency,
        t.receiveAmountFormatted,
        t.fundingMethod,
        t.status,
        t.isSimulated ? 'DEMO_SIMULATED' : 'LIVE',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="clearbridge-statement.csv"');
  res.send(csvLines.join('\n'));
});

export default router;
