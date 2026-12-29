import type { FastifyInstance } from 'fastify';
import { and, desc, eq } from 'drizzle-orm';
import { assignPackageSchema, createPackageSchema } from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import { hostingPackages, resellers, tenants } from '../db/schema.js';
import { requireFullAuth, requireRole } from '../auth.js';
import { recordAudit } from '../audit.js';
import { checkEntitlement } from '../licensing.js';

export function registerPackageRoutes(app: FastifyInstance, db: ServerDeskDb): void {
  const managerGuard = [requireFullAuth(db), requireRole(['owner', 'operator', 'reseller'])];

  app.get('/api/packages', { preHandler: managerGuard }, async (req) => {
    const user = req.auth!.user;
    if (user.role === 'reseller') {
      return db
        .select()
        .from(hostingPackages)
        .where(eq(hostingPackages.ownerUserId, user.id))
        .orderBy(desc(hostingPackages.createdAt));
    }
    return db.select().from(hostingPackages).orderBy(desc(hostingPackages.createdAt));
  });

  app.post('/api/packages', { preHandler: managerGuard }, async (req, reply) => {
    const ent = await checkEntitlement('packages');
    if (!ent.allowed) {
      return reply.code(403).send({
        error: 'Packages management requires an active ServerDesk Pro/Reseller license.',
        continuity: ent.state.continuity,
      });
    }
    const parsed = createPackageSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid package payload', details: parsed.error.flatten() });
    }
    const actor = req.auth!.user;
    const targetRole = actor.role === 'reseller' ? 'user' : parsed.data.targetRole;

    const [created] = await db
      .insert(hostingPackages)
      .values({
        ownerUserId: actor.id,
        ...parsed.data,
        targetRole,
      })
      .returning();

    await recordAudit(db, {
      actorUserId: actor.id,
      action: 'package.created',
      targetType: 'package',
      targetId: created.id,
      metadata: { name: created.name, targetRole },
      ipAddress: req.ip,
    });

    return reply.code(201).send(created);
  });

  app.put('/api/packages/:id', { preHandler: managerGuard }, async (req, reply) => {
    const ent = await checkEntitlement('packages');
    if (!ent.allowed) {
      return reply.code(403).send({
        error: 'Packages management requires an active ServerDesk Pro/Reseller license.',
        continuity: ent.state.continuity,
      });
    }
    const { id } = req.params as { id: string };
    const parsed = createPackageSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid package payload', details: parsed.error.flatten() });
    }
    const actor = req.auth!.user;
    const whereClause =
      actor.role === 'reseller'
        ? and(eq(hostingPackages.id, id), eq(hostingPackages.ownerUserId, actor.id))
        : eq(hostingPackages.id, id);

    const [updated] = await db
      .update(hostingPackages)
      .set({
        ...parsed.data,
        targetRole: actor.role === 'reseller' ? 'user' : parsed.data.targetRole,
        updatedAt: new Date(),
      })
      .where(whereClause)
      .returning();

    if (!updated) return reply.code(404).send({ error: 'Package not found' });

    await recordAudit(db, {
      actorUserId: actor.id,
      action: 'package.updated',
      targetType: 'package',
      targetId: id,
      metadata: { name: updated.name },
      ipAddress: req.ip,
    });

    return updated;
  });

  app.delete('/api/packages/:id', { preHandler: managerGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const actor = req.auth!.user;
    const whereClause =
      actor.role === 'reseller'
        ? and(eq(hostingPackages.id, id), eq(hostingPackages.ownerUserId, actor.id))
        : eq(hostingPackages.id, id);

    const deleted = await db.delete(hostingPackages).where(whereClause).returning({ id: hostingPackages.id });
    if (deleted.length === 0) return reply.code(404).send({ error: 'Package not found' });

    await recordAudit(db, {
      actorUserId: actor.id,
      action: 'package.deleted',
      targetType: 'package',
      targetId: id,
      ipAddress: req.ip,
    });

    return { ok: true };
  });

  app.post('/api/packages/:id/assign', { preHandler: managerGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = assignPackageSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid assign payload', details: parsed.error.flatten() });
    }
    const actor = req.auth!.user;
    const [pkg] = await db.select().from(hostingPackages).where(eq(hostingPackages.id, id)).limit(1);
    if (!pkg) return reply.code(404).send({ error: 'Package not found' });

    if (parsed.data.targetType === 'reseller') {
      if (actor.role === 'reseller') {
        return reply.code(403).send({ error: 'Only root/operator can assign packages to resellers' });
      }
      const [updatedReseller] = await db
        .update(resellers)
        .set({ maxTenants: pkg.maxResellerUsers > 0 ? pkg.maxResellerUsers : 20 })
        .where(eq(resellers.id, parsed.data.targetId))
        .returning();
      if (!updatedReseller) return reply.code(404).send({ error: 'Reseller not found' });
      await recordAudit(db, {
        actorUserId: actor.id,
        action: 'package.assigned_reseller',
        targetType: 'reseller',
        targetId: updatedReseller.id,
        metadata: { packageId: pkg.id, packageName: pkg.name },
        ipAddress: req.ip,
      });
      return { ok: true, assignedTo: 'reseller', targetId: updatedReseller.id, packageName: pkg.name };
    }

    const [updatedTenant] = await db
      .update(tenants)
      .set({
        memoryLimitMb: pkg.ramMb,
        cpuLimitMillicores: pkg.cpuMillicores,
        diskLimitMb: pkg.diskMb,
        maxProjects: pkg.maxApps,
      })
      .where(eq(tenants.id, parsed.data.targetId))
      .returning();

    if (!updatedTenant) return reply.code(404).send({ error: 'User/Tenant not found' });

    await recordAudit(db, {
      actorUserId: actor.id,
      action: 'package.assigned_user',
      targetType: 'tenant',
      targetId: updatedTenant.id,
      metadata: { packageId: pkg.id, packageName: pkg.name },
      ipAddress: req.ip,
    });

    return { ok: true, assignedTo: 'user', targetId: updatedTenant.id, packageName: pkg.name };
  });
}
