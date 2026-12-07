import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/client';
import { hashToken } from '../services/security';
import type { UserProfile, UserRole } from '../../src/shared/types';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  sessionId?: string;
}

const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateLimitBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please wait briefly before retrying.',
        },
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

export function loadAuthenticatedUser(token: string): { user: UserProfile; sessionId: string } | null {
  const db = getDb();
  const tokenHash = hashToken(token);
  const now = new Date().toISOString();

  const row = db
    .prepare(
      `
      SELECT
        s.id AS session_id,
        s.expires_at,
        u.id,
        u.email,
        u.role,
        u.email_verified,
        u.mfa_enabled,
        u.account_status,
        u.created_at,
        p.full_name,
        p.account_type,
        p.country,
        p.preferred_language,
        p.preferred_currency,
        p.verification_status,
        p.avatar_url
      FROM user_sessions s
      JOIN users u ON u.id = s.user_id
      JOIN profiles p ON p.user_id = u.id
      WHERE s.token_hash = ? AND s.expires_at > ?
    `
    )
    .get(tokenHash, now) as
    | {
        session_id: string;
        expires_at: string;
        id: string;
        email: string;
        role: UserRole;
        email_verified: number;
        mfa_enabled: number;
        account_status: UserProfile['accountStatus'];
        created_at: string;
        full_name: string;
        account_type: UserProfile['accountType'];
        country: string;
        preferred_language: string;
        preferred_currency: string;
        verification_status: UserProfile['verificationStatus'];
        avatar_url: string | null;
      }
    | undefined;

  if (!row) return null;

  return {
    sessionId: row.session_id,
    user: {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      accountType: row.account_type,
      accountStatus: row.account_status,
      verificationStatus: row.verification_status,
      emailVerified: Boolean(row.email_verified),
      mfaEnabled: Boolean(row.mfa_enabled),
      country: row.country,
      preferredLanguage: row.preferred_language,
      preferredCurrency: row.preferred_currency,
      avatarUrl: row.avatar_url,
      createdAt: row.created_at,
    },
  };
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
    return;
  }

  const session = loadAuthenticatedUser(token);
  if (!session) {
    res.status(401).json({
      error: { code: 'SESSION_EXPIRED', message: 'Session is invalid or expired' },
    });
    return;
  }

  req.user = session.user;
  req.sessionId = session.sessionId;
  next();
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (token) {
    const session = loadAuthenticatedUser(token);
    if (session) {
      req.user = session.user;
      req.sessionId = session.sessionId;
    }
  }
  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Insufficient permissions for this resource' },
      });
      return;
    }
    next();
  };
}
