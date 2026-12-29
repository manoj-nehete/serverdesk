import type { FastifyInstance } from 'fastify';
import { eq, and, isNull, desc, gt, or } from 'drizzle-orm';
import {
  buildTotpUri,
  changePasswordSchema,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashPassword,
  hashToken,
  loginSchema,
  totpVerifySchema,
  updateProfileSchema,
  verifyPassword,
  verifyTotpCode,
} from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import { auditEvents, recoveryCodes, sessions, users } from '../db/schema.js';
import {
  createSession,
  requireFullAuth,
  requirePartialAuth,
  resolveSession,
  SESSION_COOKIE_NAME,
} from '../auth.js';
import { recordAudit } from '../audit.js';
import type { ApiConfig } from '../config.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  db: ServerDeskDb,
  config: ApiConfig,
): void {
  app.get('/api/auth/me', async (req, reply) => {
    const auth = await resolveSession(db, req);
    if (!auth) {
      return reply.code(401).send({ error: 'Not authenticated' });
    }
    const [lastLogin] = await db
      .select({ ipAddress: auditEvents.ipAddress, createdAt: auditEvents.createdAt })
      .from(auditEvents)
      .where(and(eq(auditEvents.actorUserId, auth.user.id), eq(auditEvents.action, 'auth.password_verified')))
      .orderBy(desc(auditEvents.createdAt))
      .limit(1);

    return {
      user: auth.user,
      twoFactorVerified: auth.twoFactorVerified,
      lastLoginIp: lastLogin?.ipAddress ?? req.ip,
    };
  });

  app.post(
    '/api/auth/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid credentials payload' });
      }
      const { identifier, password } = parsed.data;
      const normalized = identifier.trim().toLowerCase();
      const [user] = await db
        .select()
        .from(users)
        .where(or(eq(users.email, normalized), eq(users.username, normalized)))
        .limit(1);

      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        await recordAudit(db, {
          action: 'auth.login_failed',
          targetType: 'user',
          targetId: user?.id ?? null,
          metadata: { identifier: normalized },
          ipAddress: req.ip,
        });
        return reply.code(401).send({ error: 'Invalid username/email or password' });
      }

      if (user.status !== 'active') {
        return reply.code(403).send({ error: 'Account is suspended' });
      }

      const twoFactorVerified = !user.totpEnabled && !user.mustEnroll2fa;

      await createSession(db, reply, {
        userId: user.id,
        twoFactorVerified,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        secureCookie: config.nodeEnv === 'production',
      });

      await recordAudit(db, {
        actorUserId: user.id,
        action: 'auth.password_verified',
        targetType: 'user',
        targetId: user.id,
        ipAddress: req.ip,
      });

      return {
        requires2faEnrollment: user.mustEnroll2fa && !user.totpEnabled,
        requires2faVerification: user.totpEnabled,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          firstName: user.firstName,
          lastName: user.lastName,
        },
      };
    },
  );

  app.post(
    '/api/auth/2fa/enroll/begin',
    { preHandler: [requirePartialAuth(db)] },
    async (req, reply) => {
      const userId = req.auth!.user.id;
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user) return reply.code(404).send({ error: 'User not found' });
      if (user.totpEnabled) {
        return reply.code(409).send({ error: '2FA is already enabled. Use factor change flow.' });
      }

      const secret = generateTotpSecret();
      const encrypted = encryptSecret(secret, config.masterKeyHex);

      await db
        .update(users)
        .set({ totpSecretEncrypted: encrypted, updatedAt: new Date() })
        .where(eq(users.id, userId));

      return {
        manualKey: secret,
        otpauthUri: buildTotpUri({ secret, accountName: user.email }),
      };
    },
  );

  app.post(
    '/api/auth/2fa/enroll/confirm',
    {
      preHandler: [requirePartialAuth(db)],
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const parsed = totpVerifySchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid 2FA code format' });
      }

      const userId = req.auth!.user.id;
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user || !user.totpSecretEncrypted) {
        return reply.code(400).send({ error: '2FA enrollment has not been started' });
      }

      const secret = decryptSecret(user.totpSecretEncrypted, config.masterKeyHex);
      const matchedStep = verifyTotpCode(secret, parsed.data.code);
      if (matchedStep === null) {
        return reply.code(401).send({ error: 'Invalid authenticator code' });
      }

      const plainCodes = generateRecoveryCodes(8);
      await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
      await db.insert(recoveryCodes).values(
        plainCodes.map((code) => ({
          userId,
          codeHash: hashToken(code.toUpperCase()),
        })),
      );

      await db
        .update(users)
        .set({
          totpEnabled: true,
          totpLastUsedStep: matchedStep,
          mustEnroll2fa: false,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      await db
        .update(sessions)
        .set({ twoFactorVerified: true })
        .where(eq(sessions.id, req.auth!.sessionId));

      await recordAudit(db, {
        actorUserId: userId,
        action: 'auth.2fa_enrolled',
        targetType: 'user',
        targetId: userId,
        ipAddress: req.ip,
      });

      return {
        totpEnabled: true,
        recoveryCodes: plainCodes,
      };
    },
  );

  app.post(
    '/api/auth/2fa/verify',
    {
      preHandler: [requirePartialAuth(db)],
      config: { rateLimit: { max: 8, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const parsed = totpVerifySchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid code' });
      }

      const userId = req.auth!.user.id;
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user || !user.totpEnabled || !user.totpSecretEncrypted) {
        return reply.code(400).send({ error: '2FA is not enabled on this account' });
      }

      const candidate = parsed.data.code.trim();
      let verified = false;

      if (/^\d{6}$/.test(candidate)) {
        const secret = decryptSecret(user.totpSecretEncrypted, config.masterKeyHex);
        const matchedStep = verifyTotpCode(secret, candidate);
        if (
          matchedStep !== null &&
          (user.totpLastUsedStep === null || matchedStep > user.totpLastUsedStep)
        ) {
          verified = true;
          await db
            .update(users)
            .set({ totpLastUsedStep: matchedStep, updatedAt: new Date() })
            .where(eq(users.id, userId));
        }
      } else {
        const candidateHash = hashToken(candidate.toUpperCase());
        const [matchingCode] = await db
          .select()
          .from(recoveryCodes)
          .where(
            and(
              eq(recoveryCodes.userId, userId),
              eq(recoveryCodes.codeHash, candidateHash),
              isNull(recoveryCodes.usedAt),
            ),
          )
          .limit(1);

        if (matchingCode) {
          verified = true;
          await db
            .update(recoveryCodes)
            .set({ usedAt: new Date() })
            .where(eq(recoveryCodes.id, matchingCode.id));

          await recordAudit(db, {
            actorUserId: userId,
            action: 'auth.recovery_code_used',
            targetType: 'user',
            targetId: userId,
            ipAddress: req.ip,
          });
        }
      }

      if (!verified) {
        await recordAudit(db, {
          actorUserId: userId,
          action: 'auth.2fa_failed',
          targetType: 'user',
          targetId: userId,
          ipAddress: req.ip,
        });
        return reply.code(401).send({ error: 'Invalid or already used 2FA code' });
      }

      await db
        .update(sessions)
        .set({ twoFactorVerified: true })
        .where(eq(sessions.id, req.auth!.sessionId));

      await recordAudit(db, {
        actorUserId: userId,
        action: 'auth.2fa_verified',
        targetType: 'user',
        targetId: userId,
        ipAddress: req.ip,
      });

      return { twoFactorVerified: true };
    },
  );

  app.post('/api/auth/logout', async (req, reply) => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (rawToken) {
      await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(rawToken)));
    }
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { ok: true };
  });

  app.get('/api/profile', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const userId = req.auth!.user.id;
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return reply.code(404).send({ error: 'User not found' });

    const activeSessions = await db
      .select({
        id: sessions.id,
        ipAddress: sessions.ipAddress,
        userAgent: sessions.userAgent,
        createdAt: sessions.createdAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.createdAt));

    return {
      profile: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
        mobileNo: user.mobileNo ?? '',
        address: user.address ?? '',
        postalCode: user.postalCode ?? '',
        country: user.country ?? '',
        totpEnabled: user.totpEnabled,
        mustEnroll2fa: user.mustEnroll2fa,
      },
      activeSessions: activeSessions.map((s) => ({
        ...s,
        isCurrent: s.id === req.auth!.sessionId,
      })),
    };
  });

  app.put('/api/profile', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid profile payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    await db
      .update(users)
      .set({
        firstName: body.firstName,
        lastName: body.lastName,
        mobileNo: body.mobileNo ?? null,
        address: body.address ?? null,
        postalCode: body.postalCode ?? null,
        country: body.country ?? null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.auth!.user.id));

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'profile.updated',
      targetType: 'user',
      targetId: req.auth!.user.id,
      ipAddress: req.ip,
    });
    return { ok: true };
  });

  app.post('/api/profile/password', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid password payload', details: parsed.error.flatten() });
    }
    const [user] = await db.select().from(users).where(eq(users.id, req.auth!.user.id)).limit(1);
    if (!user || !(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
      return reply.code(401).send({ error: 'Current password is incorrect' });
    }

    const passwordHash = await hashPassword(parsed.data.newPassword);
    await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await recordAudit(db, {
      actorUserId: user.id,
      action: 'profile.password_changed',
      targetType: 'user',
      targetId: user.id,
      ipAddress: req.ip,
    });
    return { ok: true };
  });

  app.post('/api/auth/2fa/disable', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const { password, code } = (req.body ?? {}) as { password?: string; code?: string };
    const [user] = await db.select().from(users).where(eq(users.id, req.auth!.user.id)).limit(1);
    if (!user) return reply.code(404).send({ error: 'User not found' });

    if (['owner', 'operator', 'reseller'].includes(user.role)) {
      return reply.code(403).send({ error: '2FA is mandatory for owner, operator, and reseller accounts' });
    }
    if (!password || !(await verifyPassword(password, user.passwordHash))) {
      return reply.code(401).send({ error: 'Invalid password' });
    }
    if (!user.totpSecretEncrypted || !code) {
      return reply.code(400).send({ error: 'Authenticator code is required' });
    }
    const secret = decryptSecret(user.totpSecretEncrypted, config.masterKeyHex);
    if (verifyTotpCode(secret, code) === null) {
      return reply.code(401).send({ error: 'Invalid authenticator code' });
    }

    await db
      .update(users)
      .set({ totpEnabled: false, totpSecretEncrypted: null, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, user.id));

    await recordAudit(db, {
      actorUserId: user.id,
      action: 'auth.2fa_disabled',
      targetType: 'user',
      targetId: user.id,
      ipAddress: req.ip,
    });
    return { totpEnabled: false };
  });

  app.post('/api/auth/2fa/regenerate-recovery', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const [user] = await db.select().from(users).where(eq(users.id, req.auth!.user.id)).limit(1);
    if (!user || !user.totpEnabled) {
      return reply.code(400).send({ error: '2FA must be enabled first' });
    }

    const plainCodes = generateRecoveryCodes(8);
    await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, user.id));
    await db.insert(recoveryCodes).values(
      plainCodes.map((code) => ({
        userId: user.id,
        codeHash: hashToken(code.toUpperCase()),
      })),
    );

    await recordAudit(db, {
      actorUserId: user.id,
      action: 'auth.recovery_codes_regenerated',
      targetType: 'user',
      targetId: user.id,
      ipAddress: req.ip,
    });
    return { recoveryCodes: plainCodes };
  });

  app.delete('/api/profile/sessions/:id', { preHandler: [requireFullAuth(db)] }, async (req) => {
    const { id } = req.params as { id: string };
    await db
      .delete(sessions)
      .where(and(eq(sessions.id, id), eq(sessions.userId, req.auth!.user.id)));
    return { ok: true };
  });
}
