import type { FastifyInstance } from 'fastify';
import type PgBoss from 'pg-boss';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { resolve4, resolve6, resolveCname } from 'node:dns/promises';
import { and, desc, eq } from 'drizzle-orm';
import {
  addDomainSchema,
  createAppSchema,
  encryptSecret,
  rollbackSchema,
  triggerDeploySchema,
  type DeployAppJobPayload,
  type RollbackAppJobPayload,
} from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import {
  appDomains,
  appEnvVars,
  apps,
  panelSettings,
  releases,
  resellers,
  tenants,
} from '../db/schema.js';
import { requireFullAuth, type AuthenticatedContext } from '../auth.js';
import { recordAudit } from '../audit.js';
import type { ApiConfig } from '../config.js';

async function canAccessTenant(
  db: ServerDeskDb,
  auth: AuthenticatedContext,
  tenantId: string,
): Promise<boolean> {
  if (auth.user.role === 'owner' || auth.user.role === 'operator') return true;
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!tenant) return false;
  if (auth.user.role === 'customer') {
    return tenant.ownerUserId === auth.user.id;
  }
  if (auth.user.role === 'reseller') {
    const [reseller] = await db
      .select()
      .from(resellers)
      .where(eq(resellers.userId, auth.user.id))
      .limit(1);
    return Boolean(reseller && tenant.resellerId === reseller.id);
  }
  return false;
}

export function registerAppRoutes(
  app: FastifyInstance,
  db: ServerDeskDb,
  boss: PgBoss,
  config: ApiConfig,
): void {
  const authGuard = [requireFullAuth(db)];

  app.get('/api/apps', { preHandler: authGuard }, async (req) => {
    const auth = req.auth!;
    const baseQuery = db
      .select({
        id: apps.id,
        tenantId: apps.tenantId,
        tenantSlug: tenants.slug,
        name: apps.name,
        slug: apps.slug,
        appType: apps.appType,
        nodeVersion: apps.nodeVersion,
        gitUrl: apps.gitUrl,
        branch: apps.branch,
        rootDirectory: apps.rootDirectory,
        startCommand: apps.startCommand,
        port: apps.port,
        healthCheckPath: apps.healthCheckPath,
        subdomainHost: apps.subdomainHost,
        activeReleaseId: apps.activeReleaseId,
        status: apps.status,
        updatedAt: apps.updatedAt,
      })
      .from(apps)
      .innerJoin(tenants, eq(apps.tenantId, tenants.id));

    if (auth.user.role === 'customer') {
      return baseQuery
        .where(eq(tenants.ownerUserId, auth.user.id))
        .orderBy(desc(apps.updatedAt));
    }
    if (auth.user.role === 'reseller') {
      const [reseller] = await db
        .select()
        .from(resellers)
        .where(eq(resellers.userId, auth.user.id))
        .limit(1);
      if (!reseller) return [];
      return baseQuery
        .where(eq(tenants.resellerId, reseller.id))
        .orderBy(desc(apps.updatedAt));
    }

    return baseQuery.orderBy(desc(apps.updatedAt));
  });

  app.post('/api/apps', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createAppSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid app payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    if (!(await canAccessTenant(db, req.auth!, body.tenantId))) {
      return reply.code(403).send({ error: 'Access denied for this tenant' });
    }

    const [tenant] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.id, body.tenantId))
      .limit(1);

    if (!tenant) return reply.code(404).send({ error: 'Tenant not found' });
    if (tenant.status !== 'active') {
      return reply.code(403).send({ error: 'Tenant is suspended' });
    }

    const existingApps = await db
      .select({ id: apps.id })
      .from(apps)
      .where(eq(apps.tenantId, tenant.id));
    if (existingApps.length >= tenant.maxProjects) {
      return reply.code(403).send({ error: 'Tenant project limit reached' });
    }

    const [settings] = await db
      .select()
      .from(panelSettings)
      .where(eq(panelSettings.id, 1))
      .limit(1);
    const baseDomain = settings?.appsBaseDomain ?? config.appsBaseDomain;
    const subdomainHost = `${body.slug}-${tenant.slug}.${baseDomain}`;

    let resolvedGitUrl = body.gitUrl ?? '';
    let resolvedAppType = body.appType ?? 'auto';
    let secretCredential: string | null = null;

    if (body.deploySource === 'hello_world') {
      resolvedGitUrl = `hello-world://${body.helloWorldTemplate}`;
      if (resolvedAppType === 'auto') {
        resolvedAppType = body.helloWorldTemplate === 'node_express' ? 'node_express' : 'static_html';
      }
    } else if (body.deploySource === 'static_upload') {
      const safeName = basename(body.uploadFileName || 'bundle.zip').replace(/[^a-zA-Z0-9._-]/g, '_');
      const dataDir = process.env.SERVERDESK_DATA_DIR || '/var/lib/serverdesk';
      const uploadDir = join(dataDir, 'uploads', `${tenant.slug}-${body.slug}`);
      mkdirSync(uploadDir, { recursive: true });
      const uploadTarget = join(uploadDir, safeName);
      writeFileSync(uploadTarget, Buffer.from(body.uploadArchiveBase64!, 'base64'));
      resolvedGitUrl = `upload://${uploadTarget}`;
    } else if (body.deploySource === 'git_private') {
      if (body.gitDeployKey?.trim()) {
        secretCredential = body.gitDeployKey.trim();
      } else if (body.gitAccessToken?.trim()) {
        secretCredential = `token:${body.gitAccessToken.trim()}`;
      }
    }

    const [createdApp] = await db
      .insert(apps)
      .values({
        tenantId: tenant.id,
        name: body.name,
        slug: body.slug,
        appType: resolvedAppType,
        nodeVersion: body.nodeVersion,
        gitUrl: resolvedGitUrl,
        gitDeployKeyEncrypted: secretCredential
          ? encryptSecret(secretCredential, config.masterKeyHex)
          : null,
        branch: body.branch,
        rootDirectory: body.rootDirectory,
        buildCommand: body.buildCommand ?? null,
        outputDirectory: body.outputDirectory ?? null,
        startCommand: body.startCommand,
        port: body.port,
        healthCheckPath: body.healthCheckPath,
        subdomainHost,
        status: 'pending',
      })
      .returning();

    if (body.envVars.length > 0) {
      await db.insert(appEnvVars).values(
        body.envVars.map((entry) => ({
          appId: createdApp.id,
          key: entry.key,
          valueEncrypted: encryptSecret(entry.value, config.masterKeyHex),
        })),
      );
    }

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'app.created',
      targetType: 'app',
      targetId: createdApp.id,
      metadata: { slug: createdApp.slug, appType: createdApp.appType, subdomainHost },
      ipAddress: req.ip,
    });

    return reply.code(201).send(createdApp);
  });

  app.get('/api/apps/:id', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });
    if (!(await canAccessTenant(db, req.auth!, foundApp.tenantId))) {
      return reply.code(403).send({ error: 'Access denied' });
    }

    const appReleases = await db
      .select()
      .from(releases)
      .where(eq(releases.appId, id))
      .orderBy(desc(releases.createdAt))
      .limit(20);

    const envKeys = await db
      .select({ id: appEnvVars.id, key: appEnvVars.key, updatedAt: appEnvVars.updatedAt })
      .from(appEnvVars)
      .where(eq(appEnvVars.appId, id));

    const domains = await db.select().from(appDomains).where(eq(appDomains.appId, id));

    return { app: foundApp, releases: appReleases, envKeys, domains };
  });

  app.post('/api/apps/:id/domains', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = addDomainSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid domain payload', details: parsed.error.flatten() });
    }

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });
    if (!(await canAccessTenant(db, req.auth!, foundApp.tenantId))) {
      return reply.code(403).send({ error: 'Access denied' });
    }

    const { domain, pathPrefix } = parsed.data;
    let dnsVerified = false;
    let dnsRecords: string[] = [];

    try {
      const [a, aaaa, cname] = await Promise.allSettled([
        resolve4(domain),
        resolve6(domain),
        resolveCname(domain),
      ]);
      if (a.status === 'fulfilled') dnsRecords = dnsRecords.concat(a.value);
      if (aaaa.status === 'fulfilled') dnsRecords = dnsRecords.concat(aaaa.value);
      if (cname.status === 'fulfilled') dnsRecords = dnsRecords.concat(cname.value);
      dnsVerified = dnsRecords.length > 0;
    } catch {
      dnsVerified = false;
    }

    const [created] = await db
      .insert(appDomains)
      .values({
        appId: id,
        domain,
        pathPrefix,
        dnsVerified,
        tlsStatus: dnsVerified ? 'ready' : 'awaiting_dns',
      })
      .returning();

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'app.domain_added',
      targetType: 'app_domain',
      targetId: created.id,
      metadata: { domain, pathPrefix, dnsVerified, dnsRecords },
      ipAddress: req.ip,
    });

    return reply.code(201).send({ domain: created, dnsRecords });
  });

  app.delete('/api/apps/:id/domains/:domainId', { preHandler: authGuard }, async (req, reply) => {
    const { id, domainId } = req.params as { id: string; domainId: string };
    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });
    if (!(await canAccessTenant(db, req.auth!, foundApp.tenantId))) {
      return reply.code(403).send({ error: 'Access denied' });
    }
    await db
      .delete(appDomains)
      .where(and(eq(appDomains.id, domainId), eq(appDomains.appId, id)));
    return { ok: true };
  });

  app.post('/api/apps/:id/deploy', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = triggerDeploySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid deploy payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });
    if (!(await canAccessTenant(db, req.auth!, foundApp.tenantId))) {
      return reply.code(403).send({ error: 'Access denied' });
    }

    const [tenant] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.id, foundApp.tenantId))
      .limit(1);
    if (!tenant || tenant.status !== 'active') {
      return reply.code(403).send({ error: 'Tenant is suspended' });
    }

    if (
      body.branch ||
      body.appType ||
      body.nodeVersion ||
      body.rootDirectory ||
      body.buildCommand ||
      body.outputDirectory ||
      body.startCommand ||
      body.port ||
      body.healthCheckPath
    ) {
      await db
        .update(apps)
        .set({
          branch: body.branch ?? foundApp.branch,
          appType: body.appType ?? foundApp.appType,
          nodeVersion: body.nodeVersion ?? foundApp.nodeVersion,
          rootDirectory: body.rootDirectory ?? foundApp.rootDirectory,
          buildCommand: body.buildCommand ?? foundApp.buildCommand,
          outputDirectory: body.outputDirectory ?? foundApp.outputDirectory,
          startCommand: body.startCommand ?? foundApp.startCommand,
          port: body.port ?? foundApp.port,
          healthCheckPath: body.healthCheckPath ?? foundApp.healthCheckPath,
          updatedAt: new Date(),
        })
        .where(eq(apps.id, id));
    }

    if (body.envVars && body.envVars.length > 0) {
      for (const entry of body.envVars) {
        const encrypted = encryptSecret(entry.value, config.masterKeyHex);
        await db
          .insert(appEnvVars)
          .values({ appId: id, key: entry.key, valueEncrypted: encrypted })
          .onConflictDoUpdate({
            target: [appEnvVars.appId, appEnvVars.key],
            set: { valueEncrypted: encrypted, updatedAt: new Date() },
          });
      }
    }

    const [release] = await db
      .insert(releases)
      .values({
        appId: foundApp.id,
        status: 'queued',
      })
      .returning();

    const payload: DeployAppJobPayload = {
      type: 'deploy_app',
      appId: foundApp.id,
      releaseId: release.id,
      tenantId: foundApp.tenantId,
      triggeredByUserId: req.auth!.user.id,
    };

    await boss.send('deploy_app', payload, {
      singletonKey: `app:${foundApp.id}`,
      retryLimit: 1,
    });

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'app.deploy_queued',
      targetType: 'release',
      targetId: release.id,
      metadata: { appId: foundApp.id },
      ipAddress: req.ip,
    });

    return reply.code(202).send({ release });
  });

  app.post('/api/apps/:id/rollback', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = rollbackSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid rollback payload' });
    }

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });
    if (!(await canAccessTenant(db, req.auth!, foundApp.tenantId))) {
      return reply.code(403).send({ error: 'Access denied' });
    }

    const [targetRelease] = await db
      .select()
      .from(releases)
      .where(and(eq(releases.id, parsed.data.releaseId), eq(releases.appId, id)))
      .limit(1);

    if (!targetRelease || !targetRelease.imageTag) {
      return reply.code(404).send({ error: 'Target release image not found for rollback' });
    }

    const payload: RollbackAppJobPayload = {
      type: 'rollback_app',
      appId: foundApp.id,
      targetReleaseId: targetRelease.id,
      tenantId: foundApp.tenantId,
      triggeredByUserId: req.auth!.user.id,
    };

    await boss.send('rollback_app', payload, {
      singletonKey: `app:${foundApp.id}`,
    });

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'app.rollback_queued',
      targetType: 'release',
      targetId: targetRelease.id,
      metadata: { appId: foundApp.id },
      ipAddress: req.ip,
    });

    return reply.code(202).send({ ok: true, targetReleaseId: targetRelease.id });
  });

  app.get(
    '/api/releases/:releaseId/logs/stream',
    { preHandler: authGuard },
    async (req, reply) => {
      const { releaseId } = req.params as { releaseId: string };
      const [relRow] = await db
        .select({ appId: releases.appId })
        .from(releases)
        .where(eq(releases.id, releaseId))
        .limit(1);
      if (!relRow) return reply.code(404).send({ error: 'Release not found' });

      const [foundApp] = await db
        .select()
        .from(apps)
        .where(eq(apps.id, relRow.appId))
        .limit(1);
      if (!foundApp || !(await canAccessTenant(db, req.auth!, foundApp.tenantId))) {
        return reply.code(403).send({ error: 'Access denied' });
      }

      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });

      let lastBuildLen = 0;
      let lastRuntimeLen = 0;
      let closed = false;

      req.raw.on('close', () => {
        closed = true;
      });

      const sendEvent = (event: string, data: unknown) => {
        if (!closed) {
          reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
      };

      const poll = async () => {
        if (closed) return;
        const [rel] = await db
          .select()
          .from(releases)
          .where(eq(releases.id, releaseId))
          .limit(1);

        if (!rel) {
          sendEvent('error', { message: 'Release not found' });
          reply.raw.end();
          closed = true;
          return;
        }

        if (rel.buildLog.length > lastBuildLen) {
          sendEvent('log', { stream: 'build', chunk: rel.buildLog.slice(lastBuildLen) });
          lastBuildLen = rel.buildLog.length;
        }
        if (rel.runtimeLog.length > lastRuntimeLen) {
          sendEvent('log', { stream: 'runtime', chunk: rel.runtimeLog.slice(lastRuntimeLen) });
          lastRuntimeLen = rel.runtimeLog.length;
        }
        sendEvent('status', { status: rel.status, errorMessage: rel.errorMessage });

        if (['active', 'failed', 'superseded', 'rolled_back'].includes(rel.status)) {
          sendEvent('done', { status: rel.status });
          reply.raw.end();
          closed = true;
        }
      };

      await poll();
      const interval = setInterval(() => {
        if (closed) {
          clearInterval(interval);
          return;
        }
        void poll();
      }, 1000);
    },
  );
}
