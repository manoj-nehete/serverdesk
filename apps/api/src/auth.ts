import type { FastifyReply, FastifyRequest } from 'fastify';
import { eq, and, gt } from 'drizzle-orm';
import { generateToken, hashToken, type UserRole } from '@serverdesk/shared';
import type { ServerDeskDb } from './db/index.js';
import { sessions, users } from './db/schema.js';

export const SESSION_COOKIE_NAME = 'sd_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface AuthenticatedContext {
  sessionId: string;
  twoFactorVerified: boolean;
  user: {
    id: string;
    email: string;
    role: UserRole;
    firstName: string;
    lastName: string;
    totpEnabled: boolean;
    mustEnroll2fa: boolean;
    status: string;
  };
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthenticatedContext;
  }
}

export async function createSession(
  db: ServerDeskDb,
  reply: FastifyReply,
  params: {
    userId: string;
    twoFactorVerified: boolean;
    ipAddress?: string;
    userAgent?: string;
    secureCookie: boolean;
  },
): Promise<string> {
  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    userId: params.userId,
    tokenHash,
    twoFactorVerified: params.twoFactorVerified,
    expiresAt,
    ipAddress: params.ipAddress ?? null,
    userAgent: params.userAgent ?? null,
  });

  reply.setCookie(SESSION_COOKIE_NAME, rawToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: params.secureCookie,
    expires: expiresAt,
  });

  return rawToken;
}

export async function resolveSession(
  db: ServerDeskDb,
  req: FastifyRequest,
): Promise<AuthenticatedContext | null> {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const rows = await db
    .select({
      sessionId: sessions.id,
      twoFactorVerified: sessions.twoFactorVerified,
      userId: users.id,
      email: users.email,
      role: users.role,
      firstName: users.firstName,
      lastName: users.lastName,
      totpEnabled: users.totpEnabled,
      mustEnroll2fa: users.mustEnroll2fa,
      status: users.status,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .limit(1);

  if (rows.length === 0) return null;
  const row = rows[0];
  if (row.status !== 'active') return null;

  return {
    sessionId: row.sessionId,
    twoFactorVerified: row.twoFactorVerified,
    user: {
      id: row.userId,
      email: row.email,
      role: row.role as UserRole,
      firstName: row.firstName,
      lastName: row.lastName,
      totpEnabled: row.totpEnabled,
      mustEnroll2fa: row.mustEnroll2fa,
      status: row.status,
    },
  };
}

/**
 * Enforce authenticated session AND completed 2FA (when enabled or required).
 * Pending 2FA sessions cannot access protected dashboard or API routes.
 */
export function requireFullAuth(db: ServerDeskDb) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const auth = await resolveSession(db, req);
    if (!auth) {
      return reply.code(401).send({ error: 'Authentication required' });
    }
    if (auth.user.mustEnroll2fa && !auth.user.totpEnabled) {
      return reply.code(403).send({
        error: 'Two-factor authentication enrollment is required before accessing the dashboard',
        code: '2FA_ENROLLMENT_REQUIRED',
      });
    }
    if (auth.user.totpEnabled && !auth.twoFactorVerified) {
      return reply.code(403).send({
        error: 'Two-factor verification required',
        code: '2FA_VERIFICATION_REQUIRED',
      });
    }
    req.auth = auth;
  };
}

/**
 * Allow partial (password-verified) session for 2FA enrollment and verification endpoints.
 */
export function requirePartialAuth(db: ServerDeskDb) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const auth = await resolveSession(db, req);
    if (!auth) {
      return reply.code(401).send({ error: 'Authentication required' });
    }
    req.auth = auth;
  };
}

export function requireRole(roles: UserRole[]) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.auth || !roles.includes(req.auth.user.role)) {
      return reply.code(403).send({ error: 'Insufficient permissions' });
    }
  };
}
