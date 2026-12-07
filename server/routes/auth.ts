import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, withTransaction } from '../db/client';
import {
  ensureUserWalletLedgerAccounts,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../services/security';
import { seedSimulatedOpeningBalance } from '../services/ledger';
import {
  createRateLimiter,
  loadAuthenticatedUser,
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { LoginSchema, ProfileUpdateSchema, RegisterSchema } from '../../src/shared/validation';

const router = Router();
const authLimiter = createRateLimiter(25, 60 * 1000);

function issueSession(userId: string): string {
  const db = getDb();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24); // 24 hours
  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, tokenHash, expires.toISOString(), now.toISOString());
  return rawToken;
}

router.post('/register', authLimiter, (req, res) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid registration details',
        issues: parsed.error.issues,
      },
    });
    return;
  }

  const db = getDb();
  const emailLower = parsed.data.email.toLowerCase();
  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(emailLower);
  if (existing) {
    res.status(409).json({
      error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists' },
    });
    return;
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const pwHash = hashPassword(parsed.data.password);
  const verifyToken = generateOpaqueToken(24);
  const verifyExpires = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO users (id, email, password_hash, role, email_verified, mfa_enabled, account_status, created_at, updated_at)
       VALUES (?, ?, ?, 'customer', 0, 0, 'active', ?, ?)`
    ).run(userId, emailLower, pwHash, now, now);

    tx.prepare(
      `INSERT INTO profiles (user_id, full_name, account_type, country, preferred_language, preferred_currency, verification_status, avatar_url, updated_at)
       VALUES (?, ?, ?, ?, 'en', ?, 'unverified', NULL, ?)`
    ).run(
      userId,
      parsed.data.fullName,
      parsed.data.accountType,
      parsed.data.country,
      parsed.data.preferredCurrency,
      now
    );

    tx.prepare(
      `INSERT INTO notification_preferences (user_id, email_transfers, email_security, in_app_transfers, in_app_account)
       VALUES (?, 1, 1, 1, 1)`
    ).run(userId);

    tx.prepare(
      `INSERT INTO verification_tokens (id, user_id, token_type, token_hash, expires_at, used_at, created_at)
       VALUES (?, ?, 'email_verify', ?, ?, NULL, ?)`
    ).run(crypto.randomUUID(), userId, hashToken(verifyToken), verifyExpires, now);

    tx.prepare(
      `INSERT INTO notifications (id, user_id, category, title, body, transfer_id, read_at, email_status, created_at)
       VALUES (?, ?, 'account', 'Welcome to ClearBridge (Demo Mode)', 'Your account was created in local demonstration mode. Simulated opening balances have been provisioned in your double-entry ledger.', NULL, NULL, 'not_configured', ?)`
    ).run(crypto.randomUUID(), userId, now);

    ensureUserWalletLedgerAccounts(tx, userId);
  });

  if ((process.env.APP_MODE || 'demo') === 'demo') {
    seedSimulatedOpeningBalance(userId, 'USD', 500000, 'Simulated welcome demo allocation ($5,000.00)');
    seedSimulatedOpeningBalance(userId, 'EUR', 150000, 'Simulated welcome demo allocation (€1,500.00)');
  }

  const token = issueSession(userId);
  const loaded = loadAuthenticatedUser(token);

  res.status(201).json({
    token,
    user: loaded?.user,
    demoEmailVerificationToken: (process.env.APP_MODE || 'demo') === 'demo' ? verifyToken : undefined,
    emailStatus: 'not_configured',
  });
});

router.post('/login', authLimiter, (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Email and password are required' },
    });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(`SELECT id, password_hash, account_status FROM users WHERE email = ?`)
    .get(parsed.data.email.toLowerCase()) as
    | { id: string; password_hash: string; account_status: string }
    | undefined;

  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({
      error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect email or password' },
    });
    return;
  }

  if (row.account_status === 'suspended') {
    res.status(403).json({
      error: { code: 'ACCOUNT_SUSPENDED', message: 'This account has been suspended by an administrator.' },
    });
    return;
  }

  const token = issueSession(row.id);
  const loaded = loadAuthenticatedUser(token);
  res.json({ token, user: loaded?.user });
});

router.post('/demo-login', authLimiter, (req, res) => {
  if ((process.env.APP_MODE || 'demo') !== 'demo') {
    res.status(403).json({
      error: { code: 'DEMO_DISABLED', message: 'Demo quick login is disabled outside demo mode.' },
    });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(`SELECT id, account_status FROM users WHERE email = ?`)
    .get('maya.lin@clearbridge.example') as { id: string; account_status: string } | undefined;

  if (!row) {
    res.status(404).json({
      error: { code: 'DEMO_USER_MISSING', message: 'Demo user is not seeded.' },
    });
    return;
  }

  if (row.account_status === 'suspended') {
    res.status(403).json({
      error: { code: 'ACCOUNT_SUSPENDED', message: 'Demo account is currently suspended.' },
    });
    return;
  }

  const token = issueSession(row.id);
  const loaded = loadAuthenticatedUser(token);
  res.json({ token, user: loaded?.user });
});

router.get('/admin-bootstrap-status', (_req, res) => {
  const db = getDb();
  const adminRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`).get() as {
    cnt: number;
  };
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  res.json({
    adminExists: adminRow.cnt > 0,
    requiresPasscodeEnv: hasEnvPasscode,
    appMode: process.env.APP_MODE || 'demo',
  });
});

const ClaimAdminSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(120),
  password: z
    .string()
    .min(10, 'Admin password must be at least 10 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[0-9]/, 'Password must include a number'),
  passcode: z.string().optional(),
});

router.post('/claim-admin', authLimiter, (req, res) => {
  const parsed = ClaimAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid admin setup input',
      },
    });
    return;
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const db = getDb();
  const adminCount = db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`).get() as {
    cnt: number;
  };

  // If an admin already exists and no ADMIN_PASSCODE matches, block claiming
  if (adminCount.cnt > 0) {
    if (!envPasscode || parsed.data.passcode !== envPasscode) {
      res.status(403).json({
        error: {
          code: 'ADMIN_ALREADY_CLAIMED',
          message: 'An administrator account already exists. Sign in with your administrator credentials.',
        },
      });
      return;
    }
  } else if (envPasscode && parsed.data.passcode !== envPasscode) {
    res.status(403).json({
      error: { code: 'INVALID_PASSCODE', message: 'Invalid administrator setup passcode.' },
    });
    return;
  }

  const emailLower = parsed.data.email.toLowerCase();
  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(emailLower) as
    | { id: string }
    | undefined;
  if (existing) {
    res.status(409).json({
      error: {
        code: 'EMAIL_EXISTS',
        message: 'Use a dedicated email address for the administrator account.',
      },
    });
    return;
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const pwHash = hashPassword(parsed.data.password);

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO users (id, email, password_hash, role, email_verified, mfa_enabled, account_status, created_at, updated_at)
       VALUES (?, ?, ?, 'admin', 1, 0, 'active', ?, ?)`
    ).run(userId, emailLower, pwHash, now, now);

    tx.prepare(
      `INSERT INTO profiles (user_id, full_name, account_type, country, preferred_language, preferred_currency, verification_status, avatar_url, updated_at)
       VALUES (?, ?, 'business', 'US', 'en', 'USD', 'demo_verified', NULL, ?)`
    ).run(userId, parsed.data.fullName, now);

    tx.prepare(
      `INSERT INTO notification_preferences (user_id, email_transfers, email_security, in_app_transfers, in_app_account)
       VALUES (?, 1, 1, 1, 1)`
    ).run(userId);

    ensureUserWalletLedgerAccounts(tx, userId);

    tx.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, 'ADMIN_BOOTSTRAP_CLAIMED', 'user', ?, ?, ?)`
    ).run(crypto.randomUUID(), userId, userId, JSON.stringify({ email: emailLower }), now);
  });

  const token = issueSession(userId);
  const loaded = loadAuthenticatedUser(token);
  res.status(201).json({ token, user: loaded?.user });
});

router.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.sessionId) {
    const db = getDb();
    db.prepare(`DELETE FROM user_sessions WHERE id = ?`).run(req.sessionId);
  }
  res.json({ success: true });
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

router.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = ProfileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid profile update',
      },
    });
    return;
  }

  const user = req.user!;
  const db = getDb();
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE profiles
     SET full_name = COALESCE(?, full_name),
         country = COALESCE(?, country),
         preferred_language = COALESCE(?, preferred_language),
         preferred_currency = COALESCE(?, preferred_currency),
         account_type = COALESCE(?, account_type),
         updated_at = ?
     WHERE user_id = ?`
  ).run(
    parsed.data.fullName ?? null,
    parsed.data.country ?? null,
    parsed.data.preferredLanguage ?? null,
    parsed.data.preferredCurrency ?? null,
    parsed.data.accountType ?? null,
    now,
    user.id
  );

  const authHeader = req.headers.authorization!.slice('Bearer '.length).trim();
  const refreshed = loadAuthenticatedUser(authHeader);
  res.json({ user: refreshed?.user });
});

router.post('/verify-email', (req, res) => {
  const schema = z.object({ token: z.string().min(10) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'INVALID_TOKEN', message: 'Verification token required' } });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT id, user_id FROM verification_tokens
       WHERE token_hash = ? AND token_type = 'email_verify' AND used_at IS NULL AND expires_at > ?`
    )
    .get(hashToken(parsed.data.token), now) as { id: string; user_id: string } | undefined;

  if (!row) {
    res.status(400).json({ error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Verification link invalid or expired' } });
    return;
  }

  withTransaction((tx) => {
    tx.prepare(`UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?`).run(now, row.user_id);
    tx.prepare(`UPDATE verification_tokens SET used_at = ? WHERE id = ?`).run(now, row.id);
  });

  res.json({ verified: true });
});

router.post('/forgot-password', authLimiter, (req, res) => {
  const schema = z.object({ email: z.string().trim().email() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid email required' } });
    return;
  }

  const db = getDb();
  const user = db
    .prepare(`SELECT id FROM users WHERE email = ?`)
    .get(parsed.data.email.toLowerCase()) as { id: string } | undefined;

  let demoResetToken: string | undefined;
  if (user) {
    const rawToken = generateOpaqueToken(24);
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 1000 * 60 * 15).toISOString();
    db.prepare(
      `INSERT INTO verification_tokens (id, user_id, token_type, token_hash, expires_at, used_at, created_at)
       VALUES (?, ?, 'password_reset', ?, ?, NULL, ?)`
    ).run(crypto.randomUUID(), user.id, hashToken(rawToken), expires, now);

    if ((process.env.APP_MODE || 'demo') === 'demo') {
      demoResetToken = rawToken;
    }
  }

  res.json({
    accepted: true,
    message: 'If an account matches that email, a password reset instruction has been prepared.',
    demoResetToken,
    emailStatus: 'not_configured',
  });
});

router.post('/reset-password', authLimiter, (req, res) => {
  const schema = z.object({
    token: z.string().min(10),
    newPassword: z
      .string()
      .min(10, 'Password must be at least 10 characters')
      .max(128)
      .regex(/[A-Z]/, 'Password must include an uppercase letter')
      .regex(/[0-9]/, 'Password must include a number'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid reset request' },
    });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT id, user_id FROM verification_tokens
       WHERE token_hash = ? AND token_type = 'password_reset' AND used_at IS NULL AND expires_at > ?`
    )
    .get(hashToken(parsed.data.token), now) as { id: string; user_id: string } | undefined;

  if (!row) {
    res.status(400).json({ error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Reset token is invalid or expired' } });
    return;
  }

  withTransaction((tx) => {
    tx.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
      hashPassword(parsed.data.newPassword),
      now,
      row.user_id
    );
    tx.prepare(`UPDATE verification_tokens SET used_at = ? WHERE id = ?`).run(now, row.id);
    // Revoke all existing sessions after password reset
    tx.prepare(`DELETE FROM user_sessions WHERE user_id = ?`).run(row.user_id);
  });

  res.json({ reset: true });
});

router.post('/security/mfa', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({ enabled: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid MFA toggle payload' } });
    return;
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET mfa_enabled = ?, updated_at = ? WHERE id = ?`).run(
    parsed.data.enabled ? 1 : 0,
    now,
    req.user!.id
  );
  res.json({ mfaEnabled: parsed.data.enabled });
});

router.post('/security/demo-kyc', requireAuth, (req: AuthenticatedRequest, res) => {
  if ((process.env.APP_MODE || 'demo') !== 'demo') {
    res.status(403).json({ error: { code: 'DEMO_ONLY', message: 'Live KYC requires a verification provider.' } });
    return;
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`UPDATE profiles SET verification_status = 'demo_verified', updated_at = ? WHERE user_id = ?`).run(
    now,
    req.user!.id
  );
  res.json({ verificationStatus: 'demo_verified' });
});

export default router;
