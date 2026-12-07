import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, withTransaction } from '../db/client';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth';
import { getProviderHealthOverview } from '../providers/adapters';
import {
  AdminUpdateCorridorSchema,
  AdminUpdatePricingSchema,
  AdminUserStatusSchema,
} from '../../src/shared/validation';
import { formatMoney } from '../../src/lib/money';
import { postBalancedJournal } from '../services/ledger';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(req.user!.id) as Array<Record<string, unknown>>;

  res.json({
    notifications: rows.map((n) => ({
      id: String(n.id),
      userId: String(n.user_id),
      category: n.category,
      title: String(n.title),
      body: String(n.body),
      transferId: n.transfer_id ? String(n.transfer_id) : null,
      readAt: n.read_at ? String(n.read_at) : null,
      emailStatus: String(n.email_status),
      createdAt: String(n.created_at),
    })),
  });
});

notificationsRouter.post('/:id/read', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare(`UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?`).run(
    new Date().toISOString(),
    req.params.id,
    req.user!.id
  );
  res.json({ ok: true });
});

notificationsRouter.post('/read-all', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`).run(
    new Date().toISOString(),
    req.user!.id
  );
  res.json({ ok: true });
});

notificationsRouter.get('/preferences', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const pref = db
    .prepare(`SELECT * FROM notification_preferences WHERE user_id = ?`)
    .get(req.user!.id) as
    | {
        email_transfers: number;
        email_security: number;
        in_app_transfers: number;
        in_app_account: number;
      }
    | undefined;

  res.json({
    preferences: {
      emailTransfers: Boolean(pref?.email_transfers ?? 1),
      emailSecurity: Boolean(pref?.email_security ?? 1),
      inAppTransfers: Boolean(pref?.in_app_transfers ?? 1),
      inAppAccount: Boolean(pref?.in_app_account ?? 1),
    },
  });
});

notificationsRouter.patch('/preferences', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    emailTransfers: z.boolean(),
    emailSecurity: z.boolean(),
    inAppTransfers: z.boolean(),
    inAppAccount: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid preferences' } });
    return;
  }
  const db = getDb();
  db.prepare(
    `INSERT INTO notification_preferences (user_id, email_transfers, email_security, in_app_transfers, in_app_account)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       email_transfers = excluded.email_transfers,
       email_security = excluded.email_security,
       in_app_transfers = excluded.in_app_transfers,
       in_app_account = excluded.in_app_account`
  ).run(
    req.user!.id,
    parsed.data.emailTransfers ? 1 : 0,
    parsed.data.emailSecurity ? 1 : 0,
    parsed.data.inAppTransfers ? 1 : 0,
    parsed.data.inAppAccount ? 1 : 0
  );
  res.json({ preferences: parsed.data });
});

// ==============================================================================
// Administrative Router (Strictly Role-Gated on Server)
// ==============================================================================
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole(['admin', 'compliance', 'support']));

function recordAudit(actorId: string, action: string, targetType: string, targetId: string, metadata: unknown): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), actorId, action, targetType, targetId, JSON.stringify(metadata), new Date().toISOString());
}

adminRouter.get('/overview', (_req, res) => {
  const db = getDb();
  const users = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number };
  const transfers = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status IN ('awaiting_payment','payment_processing','funds_received','compliance_review','processing','sent_to_payout_provider') THEN 1 ELSE 0 END) AS pending,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed
       FROM transfers`
    )
    .get() as { total: number; pending: number | null; failed: number | null; completed: number | null };

  // Real double-entry reconciliation check across all currencies
  const reconciliation = db
    .prepare(
      `SELECT
         currency,
         SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE 0 END) AS total_debits,
         SUM(CASE WHEN direction = 'credit' THEN amount_minor ELSE 0 END) AS total_credits
       FROM ledger_entries
       GROUP BY currency`
    )
    .all() as Array<{ currency: string; total_debits: number; total_credits: number }>;

  const auditLogs = db
    .prepare(
      `SELECT a.*, u.email AS actor_email
       FROM audit_logs a
       JOIN users u ON u.id = a.actor_user_id
       ORDER BY a.created_at DESC LIMIT 20`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    counts: {
      totalUsers: users.cnt,
      totalTransfers: transfers.total || 0,
      pendingTransfers: transfers.pending || 0,
      failedTransfers: transfers.failed || 0,
      completedTransfers: transfers.completed || 0,
    },
    reconciliation: reconciliation.map((r) => ({
      currency: r.currency,
      totalDebitsMinor: r.total_debits,
      totalCreditsMinor: r.total_credits,
      balanced: r.total_debits === r.total_credits,
    })),
    providers: getProviderHealthOverview(),
    auditLogs: auditLogs.map((a) => ({
      id: String(a.id),
      actorUserId: String(a.actor_user_id),
      actorEmail: String(a.actor_email),
      action: String(a.action),
      targetType: String(a.target_type),
      targetId: String(a.target_id),
      metadataJson: String(a.metadata_json),
      createdAt: String(a.created_at),
    })),
  });
});

adminRouter.get('/users', (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  let sql = `
    SELECT u.id, u.email, u.role, u.email_verified, u.account_status, u.created_at,
           p.full_name, p.account_type, p.country, p.verification_status
    FROM users u
    JOIN profiles p ON p.user_id = u.id
  `;
  const params: string[] = [];
  if (q) {
    sql += ` WHERE LOWER(u.email) LIKE ? OR LOWER(p.full_name) LIKE ?`;
    params.push(`%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY u.created_at DESC LIMIT 100`;
  const rows = db.prepare(sql).all(...params);
  res.json({ users: rows });
});

adminRouter.patch('/users/:id/status', requireRole(['admin', 'compliance']), (req: AuthenticatedRequest, res) => {
  const parsed = AdminUserStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid status update' } });
    return;
  }

  if (req.params.id === req.user!.id && parsed.data.accountStatus !== 'active') {
    res.status(400).json({ error: { code: 'SELF_SUSPEND_BLOCKED', message: 'Cannot restrict your own admin account.' } });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET account_status = ?, updated_at = ? WHERE id = ?`).run(
    parsed.data.accountStatus,
    now,
    req.params.id
  );
  if (parsed.data.verificationStatus) {
    db.prepare(`UPDATE profiles SET verification_status = ?, updated_at = ? WHERE user_id = ?`).run(
      parsed.data.verificationStatus,
      now,
      req.params.id
    );
  }

  recordAudit(req.user!.id, 'USER_STATUS_UPDATED', 'user', req.params.id, parsed.data);
  res.json({ updated: true });
});

adminRouter.get('/transfers', (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  let sql = `
    SELECT t.*, u.email AS user_email, r.full_name AS recipient_name
    FROM transfers t
    JOIN users u ON u.id = t.user_id
    JOIN recipients r ON r.id = t.recipient_id
  `;
  const params: string[] = [];
  if (q) {
    sql += ` WHERE LOWER(t.reference) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(r.full_name) LIKE ?`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY t.created_at DESC LIMIT 100`;
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

  res.json({
    transfers: rows.map((r) => ({
      ...r,
      sendAmountFormatted: formatMoney(Number(r.send_amount_minor), String(r.send_currency)),
      receiveAmountFormatted: formatMoney(Number(r.receive_amount_minor), String(r.receive_currency)),
      totalFeeFormatted: formatMoney(Number(r.total_fee_minor), String(r.send_currency)),
    })),
  });
});

adminRouter.post('/transfers/:id/review', requireRole(['admin', 'compliance']), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    decision: z.enum(['completed', 'failed', 'compliance_review']),
    note: z.string().trim().min(3).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid decision and note required' } });
    return;
  }

  const db = getDb();
  const transfer = db
    .prepare(`SELECT t.*, q.net_converted_minor FROM transfers t JOIN transfer_quotes q ON q.id = t.quote_id WHERE t.id = ?`)
    .get(req.params.id) as
    | {
        id: string;
        reference: string;
        send_currency: string;
        net_converted_minor: number;
        status: string;
      }
    | undefined;

  if (!transfer) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Transfer not found' } });
    return;
  }

  const now = new Date().toISOString();
  withTransaction((tx) => {
    tx.prepare(`UPDATE transfers SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?`).run(
      parsed.data.decision,
      parsed.data.decision === 'completed' ? now : null,
      now,
      transfer.id
    );
    tx.prepare(
      `INSERT INTO transfer_events (id, transfer_id, status, title, description, actor_type, provider_reference, created_at)
       VALUES (?, ?, ?, ?, ?, 'admin', NULL, ?)`
    ).run(
      crypto.randomUUID(),
      transfer.id,
      parsed.data.decision,
      `Compliance/Admin update: ${parsed.data.decision}`,
      parsed.data.note,
      now
    );

    if (parsed.data.decision === 'completed' && transfer.status !== 'completed') {
      postBalancedJournal(tx, transfer.id, [
        {
          accountCode: `SYS_TRANSFER_LIABILITY_${transfer.send_currency}`,
          currency: transfer.send_currency,
          direction: 'debit',
          amountMinor: transfer.net_converted_minor,
          description: `Admin settlement release for ${transfer.reference}`,
        },
        {
          accountCode: `SYS_PAYOUT_POOL_${transfer.send_currency}`,
          currency: transfer.send_currency,
          direction: 'credit',
          amountMinor: transfer.net_converted_minor,
          description: `Admin settlement completed for ${transfer.reference}`,
        },
      ]);
    }
  });

  recordAudit(req.user!.id, 'TRANSFER_REVIEWED', 'transfer', transfer.id, parsed.data);
  res.json({ updated: true });
});

adminRouter.get('/config', (_req, res) => {
  const db = getDb();
  const pricingRules = db.prepare(`SELECT * FROM pricing_rules ORDER BY percentage_fee_bps ASC`).all();
  const corridors = db.prepare(`SELECT * FROM corridors ORDER BY source_currency, destination_currency`).all();
  res.json({ pricingRules, corridors });
});

adminRouter.patch('/pricing/:fundingMethod', requireRole(['admin']), (req: AuthenticatedRequest, res) => {
  const parsed = AdminUpdatePricingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid pricing rule payload' } });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE pricing_rules
       SET fixed_fee_usd = ?, percentage_fee_bps = ?, min_fee_usd = ?, max_fee_usd = ?, active = ?, updated_at = ?
       WHERE funding_method = ?`
    )
    .run(
      parsed.data.fixedFeeUsd,
      parsed.data.percentageFeeBps,
      parsed.data.minFeeUsd,
      parsed.data.maxFeeUsd,
      parsed.data.active ? 1 : 0,
      now,
      req.params.fundingMethod
    );

  if (result.changes === 0) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Pricing rule not found' } });
    return;
  }

  recordAudit(req.user!.id, 'PRICING_RULE_UPDATED', 'pricing_rule', req.params.fundingMethod, parsed.data);
  res.json({ updated: true });
});

adminRouter.patch('/corridors/:id', requireRole(['admin']), (req: AuthenticatedRequest, res) => {
  const parsed = AdminUpdateCorridorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid corridor update' } });
    return;
  }
  const db = getDb();
  const result = db
    .prepare(`UPDATE corridors SET active = ?, min_send_minor = ?, max_send_minor = ? WHERE id = ?`)
    .run(parsed.data.active ? 1 : 0, parsed.data.minSendMinor, parsed.data.maxSendMinor, req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Corridor not found' } });
    return;
  }

  recordAudit(req.user!.id, 'CORRIDOR_UPDATED', 'corridor', req.params.id, parsed.data);
  res.json({ updated: true });
});
