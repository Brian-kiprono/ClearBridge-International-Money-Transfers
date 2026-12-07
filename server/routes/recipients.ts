import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/client';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { RecipientInputSchema } from '../../src/shared/validation';
import { encryptSensitiveText } from '../services/security';
import { maskAccountIdentifier } from '../../src/lib/money';
import type { Recipient } from '../../src/shared/types';

const router = Router();
router.use(requireAuth);

function mapRecipientRow(r: Record<string, unknown>): Recipient {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    fullName: String(r.full_name),
    nickname: r.nickname ? String(r.nickname) : null,
    countryCode: String(r.country_code),
    currency: String(r.currency),
    deliveryMethod: r.delivery_method as Recipient['deliveryMethod'],
    bankName: r.bank_name ? String(r.bank_name) : null,
    maskedIdentifier: String(r.masked_identifier),
    routingCodeMasked: r.routing_code_masked ? String(r.routing_code_masked) : null,
    isPreferred: Boolean(r.is_preferred),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

router.get('/', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const currency = String(req.query.currency || '').trim().toUpperCase();

  let sql = `SELECT * FROM recipients WHERE user_id = ?`;
  const params: Array<string> = [req.user!.id];

  if (currency) {
    sql += ` AND currency = ?`;
    params.push(currency);
  }
  if (q) {
    sql += ` AND (LOWER(full_name) LIKE ? OR LOWER(COALESCE(nickname, '')) LIKE ? OR LOWER(COALESCE(bank_name, '')) LIKE ?)`;
    const pattern = `%${q}%`;
    params.push(pattern, pattern, pattern);
  }
  sql += ` ORDER BY is_preferred DESC, created_at DESC`;

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json({ recipients: rows.map(mapRecipientRow) });
});

router.post('/', (req: AuthenticatedRequest, res) => {
  const parsed = RecipientInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid recipient details',
      },
    });
    return;
  }

  const d = parsed.data;
  const rawIdentifier =
    d.deliveryMethod === 'mobile_wallet'
      ? d.mobileNumber || ''
      : d.iban || d.accountNumber || '';

  const encryptedIdentifier = encryptSensitiveText(rawIdentifier);
  const maskedIdentifier = maskAccountIdentifier(rawIdentifier);
  const routingMasked = d.routingCode
    ? maskAccountIdentifier(d.routingCode)
    : d.swiftBic
      ? d.swiftBic.toUpperCase()
      : null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getDb();

  db.prepare(
    `INSERT INTO recipients (
       id, user_id, full_name, nickname, country_code, currency, delivery_method,
       bank_name, encrypted_identifier, masked_identifier, routing_code_masked, is_preferred, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    d.fullName,
    d.nickname ?? null,
    d.countryCode,
    d.currency,
    d.deliveryMethod,
    d.bankName ?? null,
    encryptedIdentifier,
    maskedIdentifier,
    routingMasked,
    d.isPreferred ? 1 : 0,
    now,
    now
  );

  const created = db.prepare(`SELECT * FROM recipients WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json({ recipient: mapRecipientRow(created) });
});

router.patch('/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM recipients WHERE id = ? AND user_id = ?`)
    .get(req.params.id, req.user!.id) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recipient not found' } });
    return;
  }

  const parsed = RecipientInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid recipient details',
      },
    });
    return;
  }

  const d = parsed.data;
  const rawIdentifier =
    d.deliveryMethod === 'mobile_wallet'
      ? d.mobileNumber || ''
      : d.iban || d.accountNumber || '';
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE recipients
     SET full_name = ?, nickname = ?, country_code = ?, currency = ?, delivery_method = ?,
         bank_name = ?, encrypted_identifier = ?, masked_identifier = ?, routing_code_masked = ?,
         is_preferred = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    d.fullName,
    d.nickname ?? null,
    d.countryCode,
    d.currency,
    d.deliveryMethod,
    d.bankName ?? null,
    encryptSensitiveText(rawIdentifier),
    maskAccountIdentifier(rawIdentifier),
    d.routingCode ? maskAccountIdentifier(d.routingCode) : d.swiftBic ? d.swiftBic.toUpperCase() : null,
    d.isPreferred ? 1 : 0,
    now,
    req.params.id,
    req.user!.id
  );

  const updated = db.prepare(`SELECT * FROM recipients WHERE id = ?`).get(req.params.id) as Record<string, unknown>;
  res.json({ recipient: mapRecipientRow(updated) });
});

router.delete('/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id FROM recipients WHERE id = ? AND user_id = ?`)
    .get(req.params.id, req.user!.id);

  if (!existing) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recipient not found' } });
    return;
  }

  const usedInTransfer = db
    .prepare(`SELECT COUNT(*) AS cnt FROM transfers WHERE recipient_id = ?`)
    .get(req.params.id) as { cnt: number };

  if (usedInTransfer.cnt > 0) {
    res.status(409).json({
      error: {
        code: 'RECIPIENT_IN_USE',
        message: 'Recipients referenced by existing transfers cannot be deleted for audit compliance.',
      },
    });
    return;
  }

  db.prepare(`DELETE FROM recipients WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
  res.json({ deleted: true });
});

export default router;
