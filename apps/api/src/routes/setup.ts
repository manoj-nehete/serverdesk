import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { hashPassword, hashToken, setupOwnerSchema } from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import { panelSettings, users } from '../db/schema.js';
import { createSession, requireFullAuth } from '../auth.js';
import { recordAudit } from '../audit.js';
import type { ApiConfig } from '../config.js';

export function registerSetupRoutes(
  app: FastifyInstance,
  db: ServerDeskDb,
  config: ApiConfig,
): void {
  app.get('/api/setup/status', async () => {
    const [settings] = await db
      .select()
      .from(panelSettings)
      .where(eq(panelSettings.id, 1))
      .limit(1);

    const existingOwners = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'owner'))
      .limit(1);

    return {
      setupCompleted: settings?.setupCompleted ?? false,
      ownerCreated: existingOwners.length > 0,
      panelAddress: settings?.panelAddress ?? null,
      panelAddressType: settings?.panelAddressType ?? null,
      appsBaseDomain: settings?.appsBaseDomain ?? config.appsBaseDomain,
      hostingMode: settings?.hostingMode ?? 'vps_shared',
    };
  });

  app.post('/api/setup/owner', async (req, reply) => {
    const parsed = setupOwnerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid setup payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    const [settings] = await db
      .select()
      .from(panelSettings)
      .where(eq(panelSettings.id, 1))
      .limit(1);

    if (settings?.setupCompleted) {
      return reply.code(409).send({ error: 'Setup has already been completed.' });
    }

    const existingOwners = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'owner'))
      .limit(1);

    if (existingOwners.length > 0) {
      return reply.code(409).send({ error: 'Owner account already exists.' });
    }

    if (!settings?.setupTokenHash || !settings.setupTokenExpiresAt) {
      return reply.code(403).send({ error: 'No active bootstrap setup token. Reissue from SSH.' });
    }
    if (settings.setupTokenExpiresAt.getTime() < Date.now()) {
      return reply.code(403).send({ error: 'Setup token has expired. Reissue from SSH.' });
    }
    if (hashToken(body.setupToken) !== settings.setupTokenHash) {
      return reply.code(403).send({ error: 'Invalid setup token.' });
    }

    const passwordHash = await hashPassword(body.password);
    const nameParts = body.name.trim().split(/\s+/);
    const firstName = nameParts[0] || 'Root';
    const lastName = nameParts.slice(1).join(' ') || 'Admin';

    const [owner] = await db
      .insert(users)
      .values({
        username: 'root', // Non-changeable root admin username
        email: body.email.toLowerCase(),
        passwordHash,
        role: 'owner',
        firstName,
        lastName,
        mustEnroll2fa: true,
        totpEnabled: false,
      })
      .returning();

    await db
      .update(panelSettings)
      .set({
        panelAddress: body.panelAddress,
        panelAddressType: body.panelAddressType,
        appsBaseDomain: body.appsBaseDomain ?? config.appsBaseDomain,
        hostingMode: body.hostingMode,
        setupTokenHash: null,
        setupTokenExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(panelSettings.id, 1));

    await recordAudit(db, {
      actorUserId: owner.id,
      action: 'setup.owner_created',
      targetType: 'user',
      targetId: owner.id,
      ipAddress: req.ip,
    });

    await createSession(db, reply, {
      userId: owner.id,
      twoFactorVerified: false,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      secureCookie: config.nodeEnv === 'production',
    });

    return reply.code(201).send({
      ownerId: owner.id,
      email: owner.email,
      mustEnroll2fa: true,
    });
  });

  app.post(
    '/api/setup/complete',
    { preHandler: [requireFullAuth(db)] },
    async (req, reply) => {
      if (req.auth!.user.role !== 'owner') {
        return reply.code(403).send({ error: 'Only the server owner can finalize setup.' });
      }
      await db
        .update(panelSettings)
        .set({ setupCompleted: true, updatedAt: new Date() })
        .where(eq(panelSettings.id, 1));

      await recordAudit(db, {
        actorUserId: req.auth!.user.id,
        action: 'setup.completed',
        targetType: 'panel_settings',
        targetId: '1',
        ipAddress: req.ip,
      });

      return { setupCompleted: true };
    },
  );
}
