import type { FastifyInstance } from 'fastify';
import { desc, eq, sql } from 'drizzle-orm';
import { createTenantSchema, hashPassword } from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import { resellers, tenants, users } from '../db/schema.js';
import { requireFullAuth, requireRole } from '../auth.js';
import { recordAudit } from '../audit.js';
import { getEffectiveLicenseState } from '../licensing.js';

export function registerTenantRoutes(app: FastifyInstance, db: ServerDeskDb): void {
  const managerGuard = [requireFullAuth(db), requireRole(['owner', 'operator', 'reseller'])];

  app.get('/api/tenants/mine', { preHandler: [requireFullAuth(db)] }, async (req) => {
    return db
      .select()
      .from(tenants)
      .where(eq(tenants.ownerUserId, req.auth!.user.id));
  });

  app.get('/api/tenants', { preHandler: managerGuard }, async (req) => {
    const user = req.auth!.user;
    const baseQuery = db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        resellerId: tenants.resellerId,
        vmPoolId: tenants.vmPoolId,
        linuxUid: tenants.linuxUid,
        dockerNetwork: tenants.dockerNetwork,
        cpuLimitMillicores: tenants.cpuLimitMillicores,
        memoryLimitMb: tenants.memoryLimitMb,
        diskLimitMb: tenants.diskLimitMb,
        maxProjects: tenants.maxProjects,
        status: tenants.status,
        createdAt: tenants.createdAt,
        ownerEmail: users.email,
      })
      .from(tenants)
      .innerJoin(users, eq(tenants.ownerUserId, users.id));

    if (user.role === 'reseller') {
      const [reseller] = await db
        .select()
        .from(resellers)
        .where(eq(resellers.userId, user.id))
        .limit(1);
      if (!reseller) return [];
      return baseQuery
        .where(eq(tenants.resellerId, reseller.id))
        .orderBy(desc(tenants.createdAt));
    }

    return baseQuery.orderBy(desc(tenants.createdAt));
  });

  app.post('/api/tenants', { preHandler: managerGuard }, async (req, reply) => {
    const parsed = createTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid tenant payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    const actor = req.auth!.user;
    const licenseState = await getEffectiveLicenseState();

    if ((actor.role === 'reseller' || body.resellerId) && !licenseState.entitlements.resellers) {
      return reply.code(403).send({
        error: 'Reseller operations require an active ServerDesk Pro/Reseller license.',
        continuity: licenseState.continuity,
      });
    }

    if (licenseState.entitlements.maxUsers >= 0) {
      const allTenants = await db.select({ id: tenants.id }).from(tenants);
      if (allTenants.length >= licenseState.entitlements.maxUsers) {
        return reply.code(403).send({
          error: `Community Edition is limited to ${licenseState.entitlements.maxUsers} user accounts. Upgrade to ServerDesk Pro for unlimited users.`,
          continuity: licenseState.continuity,
        });
      }
    }

    let resellerId: string | null = null;
    let vmPoolId: string | null = null;

    if (actor.role === 'reseller') {
      const [reseller] = await db
        .select()
        .from(resellers)
        .where(eq(resellers.userId, actor.id))
        .limit(1);
      if (!reseller || reseller.status !== 'active') {
        return reply.code(403).send({ error: 'Active reseller profile required' });
      }
      const existingCount = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.resellerId, reseller.id));
      if (existingCount.length >= reseller.maxTenants) {
        return reply.code(403).send({ error: 'Reseller tenant quota reached' });
      }
      resellerId = reseller.id;
      vmPoolId = reseller.vmPoolId;
    } else if (body.resellerId) {
      const [reseller] = await db
        .select()
        .from(resellers)
        .where(eq(resellers.id, body.resellerId))
        .limit(1);
      if (!reseller) {
        return reply.code(404).send({ error: 'Selected reseller not found' });
      }
      resellerId = reseller.id;
      vmPoolId = reseller.vmPoolId;
    }

    const existing = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, body.slug))
      .limit(1);
    if (existing.length > 0) {
      return reply.code(409).send({ error: `Tenant slug "${body.slug}" already exists.` });
    }

    const passwordHash = await hashPassword(body.password);
    const [customer] = await db
      .insert(users)
      .values({
        email: body.email.toLowerCase(),
        passwordHash,
        role: 'customer',
        firstName: body.name,
        lastName: 'Tenant',
        mustEnroll2fa: false,
      })
      .returning();

    const [{ maxUid }] = await db
      .select({ maxUid: sql<number>`coalesce(max(${tenants.linuxUid}), 19999)` })
      .from(tenants);

    const linuxUid = Number(maxUid) + 1;
    const dockerNetwork = `sd-tenant-${body.slug}`;

    const [tenant] = await db
      .insert(tenants)
      .values({
        name: body.name,
        slug: body.slug,
        ownerUserId: customer.id,
        resellerId,
        vmPoolId,
        linuxUid,
        dockerNetwork,
        cpuLimitMillicores: body.cpuLimitMillicores,
        memoryLimitMb: body.memoryLimitMb,
        diskLimitMb: body.diskLimitMb,
        maxProjects: body.maxProjects,
      })
      .returning();

    await recordAudit(db, {
      actorUserId: actor.id,
      action: 'tenant.created',
      targetType: 'tenant',
      targetId: tenant.id,
      metadata: { slug: tenant.slug, linuxUid, resellerId },
      ipAddress: req.ip,
    });

    return reply.code(201).send(tenant);
  });

  app.post('/api/tenants/:id/suspend', { preHandler: managerGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [target] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
    if (!target) return reply.code(404).send({ error: 'Tenant not found' });

    if (req.auth!.user.role === 'reseller') {
      const [reseller] = await db
        .select()
        .from(resellers)
        .where(eq(resellers.userId, req.auth!.user.id))
        .limit(1);
      if (!reseller || target.resellerId !== reseller.id) {
        return reply.code(403).send({ error: 'Cannot manage tenants outside your reseller pool' });
      }
    }

    const [updated] = await db
      .update(tenants)
      .set({ status: 'suspended' })
      .where(eq(tenants.id, id))
      .returning();

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'tenant.suspended',
      targetType: 'tenant',
      targetId: id,
      ipAddress: req.ip,
    });

    return updated;
  });

  app.post('/api/tenants/:id/restore', { preHandler: managerGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [target] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
    if (!target) return reply.code(404).send({ error: 'Tenant not found' });

    if (req.auth!.user.role === 'reseller') {
      const [reseller] = await db
        .select()
        .from(resellers)
        .where(eq(resellers.userId, req.auth!.user.id))
        .limit(1);
      if (!reseller || target.resellerId !== reseller.id) {
        return reply.code(403).send({ error: 'Cannot manage tenants outside your reseller pool' });
      }
    }

    const [updated] = await db
      .update(tenants)
      .set({ status: 'active' })
      .where(eq(tenants.id, id))
      .returning();

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'tenant.restored',
      targetType: 'tenant',
      targetId: id,
      ipAddress: req.ip,
    });

    return updated;
  });
}
