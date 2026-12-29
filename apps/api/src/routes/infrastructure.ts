import type { FastifyInstance } from 'fastify';
import type PgBoss from 'pg-boss';
import { desc, eq } from 'drizzle-orm';
import {
  createKvmHostSchema,
  createResellerSchema,
  createVmPoolSchema,
  encryptSecret,
  hashPassword,
  type ProvisionVmJobPayload,
} from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import { kvmHosts, resellers, users, vmPools } from '../db/schema.js';
import { requireFullAuth, requireRole } from '../auth.js';
import { recordAudit } from '../audit.js';
import type { ApiConfig } from '../config.js';

export function registerInfrastructureRoutes(
  app: FastifyInstance,
  db: ServerDeskDb,
  boss: PgBoss,
  config: ApiConfig,
): void {
  const ownerOperatorGuard = [requireFullAuth(db), requireRole(['owner', 'operator'])];

  app.get('/api/infrastructure/hosts', { preHandler: ownerOperatorGuard }, async () => {
    return db
      .select({
        id: kvmHosts.id,
        name: kvmHosts.name,
        hostname: kvmHosts.hostname,
        sshUser: kvmHosts.sshUser,
        totalCpuCores: kvmHosts.totalCpuCores,
        totalRamMb: kvmHosts.totalRamMb,
        totalDiskGb: kvmHosts.totalDiskGb,
        status: kvmHosts.status,
        createdAt: kvmHosts.createdAt,
      })
      .from(kvmHosts)
      .orderBy(desc(kvmHosts.createdAt));
  });

  app.post('/api/infrastructure/hosts', { preHandler: ownerOperatorGuard }, async (req, reply) => {
    const parsed = createKvmHostSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid KVM host payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    const [created] = await db
      .insert(kvmHosts)
      .values({
        name: body.name,
        hostname: body.hostname,
        sshUser: body.sshUser,
        sshKeyEncrypted: encryptSecret(body.sshPrivateKey, config.masterKeyHex),
        totalCpuCores: body.totalCpuCores,
        totalRamMb: body.totalRamMb,
        totalDiskGb: body.totalDiskGb,
      })
      .returning({
        id: kvmHosts.id,
        name: kvmHosts.name,
        hostname: kvmHosts.hostname,
        status: kvmHosts.status,
      });

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'infra.kvm_host_added',
      targetType: 'kvm_host',
      targetId: created.id,
      ipAddress: req.ip,
    });

    return reply.code(201).send(created);
  });

  app.get('/api/infrastructure/pools', { preHandler: ownerOperatorGuard }, async () => {
    return db.select().from(vmPools).orderBy(desc(vmPools.createdAt));
  });

  app.post('/api/infrastructure/pools', { preHandler: ownerOperatorGuard }, async (req, reply) => {
    const parsed = createVmPoolSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid VM pool payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    const [host] = await db.select().from(kvmHosts).where(eq(kvmHosts.id, body.hostId)).limit(1);
    if (!host) return reply.code(404).send({ error: 'KVM host not found' });

    const vmName = `sd-pool-${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString().slice(-4)}`;
    const [pool] = await db
      .insert(vmPools)
      .values({
        hostId: body.hostId,
        name: body.name,
        poolType: body.poolType,
        vcpuCount: body.vcpuCount,
        ramMb: body.ramMb,
        diskGb: body.diskGb,
        vmName,
        status: 'provisioning',
      })
      .returning();

    const payload: ProvisionVmJobPayload = {
      type: 'provision_vm',
      vmPoolId: pool.id,
      hostId: host.id,
      vmName,
    };
    await boss.send('provision_vm', payload);

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'infra.vm_pool_created',
      targetType: 'vm_pool',
      targetId: pool.id,
      metadata: { poolType: body.poolType, vmName },
      ipAddress: req.ip,
    });

    return reply.code(201).send(pool);
  });

  app.get('/api/resellers', { preHandler: ownerOperatorGuard }, async () => {
    return db
      .select({
        id: resellers.id,
        companyName: resellers.companyName,
        vmPoolId: resellers.vmPoolId,
        maxTenants: resellers.maxTenants,
        status: resellers.status,
        email: users.email,
        createdAt: resellers.createdAt,
      })
      .from(resellers)
      .innerJoin(users, eq(resellers.userId, users.id))
      .orderBy(desc(resellers.createdAt));
  });

  app.post('/api/resellers', { preHandler: ownerOperatorGuard }, async (req, reply) => {
    const parsed = createResellerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid reseller payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    const [pool] = await db.select().from(vmPools).where(eq(vmPools.id, body.vmPoolId)).limit(1);
    if (!pool) return reply.code(404).send({ error: 'VM pool not found' });

    const passwordHash = await hashPassword(body.password);
    const [resellerUser] = await db
      .insert(users)
      .values({
        email: body.email.toLowerCase(),
        passwordHash,
        role: 'reseller',
        firstName: body.firstName,
        lastName: body.lastName,
        mustEnroll2fa: true, // Mandatory 2FA for resellers
      })
      .returning();

    const [reseller] = await db
      .insert(resellers)
      .values({
        userId: resellerUser.id,
        companyName: body.companyName,
        vmPoolId: body.vmPoolId,
        maxTenants: body.maxTenants,
      })
      .returning();

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'reseller.created',
      targetType: 'reseller',
      targetId: reseller.id,
      metadata: { companyName: body.companyName, vmPoolId: body.vmPoolId },
      ipAddress: req.ip,
    });

    return reply.code(201).send(reseller);
  });

  app.get('/api/resellers/me', { preHandler: [requireFullAuth(db), requireRole(['reseller'])] }, async (req, reply) => {
    const [reseller] = await db
      .select({
        id: resellers.id,
        companyName: resellers.companyName,
        vmPoolId: resellers.vmPoolId,
        maxTenants: resellers.maxTenants,
        status: resellers.status,
        poolName: vmPools.name,
        poolVcpu: vmPools.vcpuCount,
        poolRamMb: vmPools.ramMb,
        poolDiskGb: vmPools.diskGb,
      })
      .from(resellers)
      .leftJoin(vmPools, eq(resellers.vmPoolId, vmPools.id))
      .where(eq(resellers.userId, req.auth!.user.id))
      .limit(1);
    if (!reseller) return reply.code(404).send({ error: 'Reseller profile not found' });
    return reseller;
  });

  app.post('/api/resellers/:id/suspend', { preHandler: ownerOperatorGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [updated] = await db.update(resellers).set({ status: 'suspended' }).where(eq(resellers.id, id)).returning();
    if (!updated) return reply.code(404).send({ error: 'Reseller not found' });
    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'reseller.suspended',
      targetType: 'reseller',
      targetId: id,
      ipAddress: req.ip,
    });
    return updated;
  });

  app.post('/api/resellers/:id/restore', { preHandler: ownerOperatorGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [updated] = await db.update(resellers).set({ status: 'active' }).where(eq(resellers.id, id)).returning();
    if (!updated) return reply.code(404).send({ error: 'Reseller not found' });
    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'reseller.restored',
      targetType: 'reseller',
      targetId: id,
      ipAddress: req.ip,
    });
    return updated;
  });
}
