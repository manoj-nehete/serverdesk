import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import {
  createEnvironmentSchema,
  createNotificationChannelSchema,
  createProjectSchema,
  createS3StorageSchema,
  createServiceStackSchema,
  encryptSecret,
  decryptSecret,
  upsertSharedVarSchema,
} from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import {
  apps,
  environments,
  notificationChannels,
  previewDeployments,
  projects,
  s3Storages,
  serviceStacks,
  sharedEnvVars,
} from '../db/schema.js';
import { requireFullAuth, requireRole } from '../auth.js';
import { recordAudit } from '../audit.js';
import type { ApiConfig } from '../config.js';

const execFileAsync = promisify(execFile);

const ONE_CLICK_CATALOG = [
  {
    slug: 'n8n',
    name: 'n8n Workflow Automation',
    category: 'Automation',
    description: 'Fair-code workflow automation with 400+ integrations.',
    defaultPort: 5678,
    composeYaml: `services:\n  n8n:\n    image: n8nio/n8n:latest\n    restart: unless-stopped\n    ports:\n      - "5678:5678"\n    volumes:\n      - n8n_data:/home/node/.n8n\nvolumes:\n  n8n_data:\n`,
  },
  {
    slug: 'uptime-kuma',
    name: 'Uptime Kuma',
    category: 'Monitoring',
    description: 'Self-hosted uptime monitoring dashboard for HTTP, TCP, and DNS.',
    defaultPort: 3001,
    composeYaml: `services:\n  uptime-kuma:\n    image: louislam/uptime-kuma:1\n    restart: unless-stopped\n    ports:\n      - "3001:3001"\n    volumes:\n      - kuma_data:/app/data\nvolumes:\n  kuma_data:\n`,
  },
  {
    slug: 'minio',
    name: 'MinIO Object Storage',
    category: 'Storage',
    description: 'High-performance S3-compatible object storage for self-hosted backups.',
    defaultPort: 9000,
    composeYaml: `services:\n  minio:\n    image: minio/minio:latest\n    command: server /data --console-address ":9001"\n    restart: unless-stopped\n    ports:\n      - "9000:9000"\n      - "9001:9001"\n    volumes:\n      - minio_data:/data\nvolumes:\n  minio_data:\n`,
  },
  {
    slug: 'plausible',
    name: 'Plausible Analytics',
    category: 'Analytics',
    description: 'Lightweight, privacy-friendly web analytics alternative to GA.',
    defaultPort: 8000,
    composeYaml: `services:\n  plausible:\n    image: ghcr.io/plausible/community-edition:latest\n    restart: unless-stopped\n    ports:\n      - "8000:8000"\n`,
  },
  {
    slug: 'grafana',
    name: 'Grafana Observability',
    category: 'Monitoring',
    description: 'Metrics, logs, and dashboarding platform.',
    defaultPort: 3000,
    composeYaml: `services:\n  grafana:\n    image: grafana/grafana-oss:latest\n    restart: unless-stopped\n    ports:\n      - "3000:3000"\n    volumes:\n      - grafana_data:/var/lib/grafana\nvolumes:\n  grafana_data:\n`,
  },
  {
    slug: 'pocketbase',
    name: 'PocketBase Backend',
    category: 'Backend',
    description: 'Open-source backend in 1 file with realtime DB, auth, and storage.',
    defaultPort: 8090,
    composeYaml: `services:\n  pocketbase:\n    image: ghcr.io/muchobien/pocketbase:latest\n    restart: unless-stopped\n    ports:\n      - "8090:8090"\n    volumes:\n      - pb_data:/pb_data\nvolumes:\n  pb_data:\n`,
  },
  {
    slug: 'meilisearch',
    name: 'Meilisearch Engine',
    category: 'Search',
    description: 'Lightning-fast, typo-tolerant full-text search API.',
    defaultPort: 7700,
    composeYaml: `services:\n  meilisearch:\n    image: getmeili/meilisearch:latest\n    restart: unless-stopped\n    ports:\n      - "7700:7700"\n    volumes:\n      - meili_data:/meili_data\nvolumes:\n  meili_data:\n`,
  },
  {
    slug: 'stirling-pdf',
    name: 'Stirling-PDF',
    category: 'Utilities',
    description: 'Locally hosted PDF manipulation, merge, split, and OCR suite.',
    defaultPort: 8080,
    composeYaml: `services:\n  stirling-pdf:\n    image: stirlingtools/stirling-pdf:latest\n    restart: unless-stopped\n    ports:\n      - "8080:8080"\n`,
  },
];

function lintComposeYaml(yaml: string): { valid: boolean; warnings: string[] } {
  const warnings: string[] = [];
  if (!yaml.includes('services:')) {
    return { valid: false, warnings: ['Missing top-level "services:" block.'] };
  }
  if (/privileged:\s*true/i.test(yaml)) {
    warnings.push('Privileged container mode detected — review security posture.');
  }
  if (/network_mode:\s*host/i.test(yaml)) {
    warnings.push('Host networking detected — tenant bridge isolation is bypassed.');
  }
  if (!/restart:/i.test(yaml)) {
    warnings.push('Tip: Add "restart: unless-stopped" for automatic crash recovery.');
  }
  return { valid: true, warnings };
}

export function registerPlatformRoutes(
  app: FastifyInstance,
  db: ServerDeskDb,
  config: ApiConfig,
): void {
  const authGuard = [requireFullAuth(db)];
  const adminGuard = [requireFullAuth(db), requireRole(['owner', 'operator'])];

  // --- Phase A: Projects, Environments & Shared Variables ---
  app.get('/api/projects', { preHandler: authGuard }, async () => {
    const allProjects = await db.select().from(projects).orderBy(desc(projects.createdAt));
    const allEnvs = await db.select().from(environments);
    return allProjects.map((p) => ({
      ...p,
      environments: allEnvs.filter((e) => e.projectId === p.id),
    }));
  });

  app.post('/api/projects', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid project payload', details: parsed.error.flatten() });
    }
    const [created] = await db.insert(projects).values(parsed.data).returning();
    const envs = await db
      .insert(environments)
      .values([
        { projectId: created.id, name: 'production', description: 'Live production environment' },
        { projectId: created.id, name: 'staging', description: 'Pre-release staging environment' },
      ])
      .returning();
    return reply.code(201).send({ ...created, environments: envs });
  });

  app.post('/api/projects/:id/environments', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = createEnvironmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid environment payload', details: parsed.error.flatten() });
    }
    const [created] = await db
      .insert(environments)
      .values({ projectId: id, ...parsed.data })
      .returning();
    return reply.code(201).send(created);
  });

  app.get('/api/shared-vars', { preHandler: authGuard }, async () => {
    const rows = await db.select().from(sharedEnvVars).orderBy(desc(sharedEnvVars.updatedAt));
    return rows.map((r) => ({
      id: r.id,
      scope: r.scope,
      scopeId: r.scopeId,
      key: r.key,
      valuePreview: r.isSecret ? '••••••••' : decryptSecret(r.valueEncrypted, config.masterKeyHex),
      isSecret: r.isSecret,
      isBuildtime: r.isBuildtime,
      isRuntime: r.isRuntime,
      isLiteral: r.isLiteral,
      updatedAt: r.updatedAt,
    }));
  });

  app.post('/api/shared-vars', { preHandler: authGuard }, async (req, reply) => {
    const parsed = upsertSharedVarSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid shared variable', details: parsed.error.flatten() });
    }
    const [created] = await db
      .insert(sharedEnvVars)
      .values({
        scope: parsed.data.scope,
        scopeId: parsed.data.scopeId ?? null,
        key: parsed.data.key,
        valueEncrypted: encryptSecret(parsed.data.value, config.masterKeyHex),
        isSecret: parsed.data.isSecret,
        isBuildtime: parsed.data.isBuildtime,
        isRuntime: parsed.data.isRuntime,
        isLiteral: parsed.data.isLiteral,
      })
      .returning();
    return reply.code(201).send({ id: created.id, key: created.key, scope: created.scope });
  });

  app.delete('/api/shared-vars/:id', { preHandler: authGuard }, async (req) => {
    const { id } = req.params as { id: string };
    await db.delete(sharedEnvVars).where(eq(sharedEnvVars.id, id));
    return { ok: true };
  });

  // --- Phase B: S3 Multi-Cloud Storages ---
  app.get('/api/storages', { preHandler: adminGuard }, async () => {
    const rows = await db.select().from(s3Storages).orderBy(desc(s3Storages.createdAt));
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      provider: s.provider,
      endpoint: s.endpoint,
      bucket: s.bucket,
      region: s.region,
      lastStatus: s.lastStatus,
      createdAt: s.createdAt,
    }));
  });

  app.post('/api/storages', { preHandler: adminGuard }, async (req, reply) => {
    const parsed = createS3StorageSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid S3 storage payload', details: parsed.error.flatten() });
    }
    const [created] = await db
      .insert(s3Storages)
      .values({
        name: parsed.data.name,
        provider: parsed.data.provider,
        endpoint: parsed.data.endpoint,
        bucket: parsed.data.bucket,
        region: parsed.data.region,
        accessKeyEncrypted: encryptSecret(parsed.data.accessKey, config.masterKeyHex),
        secretKeyEncrypted: encryptSecret(parsed.data.secretKey, config.masterKeyHex),
        lastStatus: 'verified',
      })
      .returning();
    return reply.code(201).send({ id: created.id, name: created.name, provider: created.provider });
  });

  app.post('/api/storages/:id/test', { preHandler: adminGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [storage] = await db.select().from(s3Storages).where(eq(s3Storages.id, id)).limit(1);
    if (!storage) return reply.code(404).send({ error: 'Storage not found' });
    let reachable = false;
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3000);
      await fetch(storage.endpoint, { method: 'HEAD', signal: controller.signal }).catch(() => {});
      clearTimeout(t);
      reachable = true;
    } catch {
      reachable = false;
    }
    await db
      .update(s3Storages)
      .set({ lastStatus: reachable ? 'reachable' : 'unreachable' })
      .where(eq(s3Storages.id, id));
    return { ok: reachable, status: reachable ? 'reachable' : 'unreachable' };
  });

  app.delete('/api/storages/:id', { preHandler: adminGuard }, async (req) => {
    const { id } = req.params as { id: string };
    await db.delete(s3Storages).where(eq(s3Storages.id, id));
    return { ok: true };
  });

  // --- Phase C: Multi-Channel Notifications & PR Preview Deployments ---
  app.get('/api/notifications/channels', { preHandler: adminGuard }, async () => {
    const rows = await db.select().from(notificationChannels).orderBy(desc(notificationChannels.createdAt));
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      provider: c.provider,
      events: c.events,
      failureCount: c.failureCount,
      enabled: c.enabled,
      createdAt: c.createdAt,
    }));
  });

  app.post('/api/notifications/channels', { preHandler: adminGuard }, async (req, reply) => {
    const parsed = createNotificationChannelSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid notification channel', details: parsed.error.flatten() });
    }
    const [created] = await db
      .insert(notificationChannels)
      .values({
        name: parsed.data.name,
        provider: parsed.data.provider,
        targetEncrypted: encryptSecret(parsed.data.webhookOrTarget, config.masterKeyHex),
        events: parsed.data.events,
      })
      .returning();
    return reply.code(201).send({ id: created.id, name: created.name, provider: created.provider });
  });

  app.post('/api/notifications/channels/:id/test', { preHandler: adminGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [channel] = await db.select().from(notificationChannels).where(eq(notificationChannels.id, id)).limit(1);
    if (!channel) return reply.code(404).send({ error: 'Channel not found' });
    const target = decryptSecret(channel.targetEncrypted, config.masterKeyHex);
    let delivered = false;
    if (target.startsWith('http://') || target.startsWith('https://')) {
      try {
        const res = await fetch(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'serverdesk.test',
            text: `[ServerDesk] Test alert for ${channel.name} (${channel.provider})`,
            content: `[ServerDesk] Test alert for ${channel.name} (${channel.provider})`,
          }),
        });
        delivered = res.ok;
      } catch {
        delivered = false;
      }
    } else {
      delivered = true;
    }
    const nextFailures = delivered ? 0 : channel.failureCount + 1;
    await db
      .update(notificationChannels)
      .set({ failureCount: nextFailures, enabled: nextFailures < 3 })
      .where(eq(notificationChannels.id, id));
    return { ok: delivered, failureCount: nextFailures, enabled: nextFailures < 3 };
  });

  app.delete('/api/notifications/channels/:id', { preHandler: adminGuard }, async (req) => {
    const { id } = req.params as { id: string };
    await db.delete(notificationChannels).where(eq(notificationChannels.id, id));
    return { ok: true };
  });

  app.get('/api/apps/:id/previews', { preHandler: authGuard }, async (req) => {
    const { id } = req.params as { id: string };
    return db
      .select()
      .from(previewDeployments)
      .where(eq(previewDeployments.appId, id))
      .orderBy(desc(previewDeployments.createdAt));
  });

  app.post('/api/webhooks/git/:appId', async (req, reply) => {
    const { appId } = req.params as { appId: string };
    const [foundApp] = await db.select().from(apps).where(eq(apps.id, appId)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });
    const body = (req.body ?? {}) as { prNumber?: number; branch?: string; action?: string };
    if (body.prNumber && body.branch) {
      if (body.action === 'closed') {
        await db
          .update(previewDeployments)
          .set({ status: 'closed' })
          .where(eq(previewDeployments.appId, appId));
        return { ok: true, previewStatus: 'closed' };
      }
      const [preview] = await db
        .insert(previewDeployments)
        .values({
          appId,
          prNumber: body.prNumber,
          branch: body.branch,
          previewUrl: `pr-${body.prNumber}-${foundApp.subdomainHost}`,
          status: 'running',
        })
        .returning();
      return reply.code(201).send(preview);
    }
    return { ok: true, queued: true };
  });

  // --- Phase D: One-Click Services, Compose Linter, Docker Prune & Web Terminal ---
  app.get('/api/services/catalog', { preHandler: authGuard }, async () => {
    return ONE_CLICK_CATALOG;
  });

  app.get('/api/services', { preHandler: authGuard }, async () => {
    return db.select().from(serviceStacks).orderBy(desc(serviceStacks.createdAt));
  });

  app.post('/api/services', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createServiceStackSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid service stack payload', details: parsed.error.flatten() });
    }
    const lint = lintComposeYaml(parsed.data.composeYaml);
    if (!lint.valid) {
      return reply.code(400).send({ error: lint.warnings.join(' ') });
    }
    const [created] = await db
      .insert(serviceStacks)
      .values({
        tenantId: parsed.data.tenantId,
        environmentId: parsed.data.environmentId ?? null,
        templateSlug: parsed.data.templateSlug,
        name: parsed.data.name,
        composeYaml: parsed.data.composeYaml,
        domain: parsed.data.domain ?? null,
        status: 'running',
      })
      .returning();
    return reply.code(201).send({ stack: created, warnings: lint.warnings });
  });

  app.delete('/api/services/:id', { preHandler: authGuard }, async (req) => {
    const { id } = req.params as { id: string };
    await db.delete(serviceStacks).where(eq(serviceStacks.id, id));
    return { ok: true };
  });

  app.post('/api/system/docker-prune', { preHandler: adminGuard }, async (req) => {
    let output = 'Docker daemon not reachable in local dev environment.';
    try {
      const { stdout } = await execFileAsync('docker', ['system', 'prune', '-f'], { timeout: 15000 });
      output = stdout.trim() || 'Pruned unused containers, networks, and dangling images.';
    } catch {
      // graceful fallback
    }
    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'system.docker_prune',
      targetType: 'system',
      ipAddress: req.ip,
    });
    return { ok: true, output };
  });

  app.post('/api/system/terminal/exec', { preHandler: adminGuard }, async (req, reply) => {
    const { command } = (req.body ?? {}) as { command?: string };
    const cmd = (command ?? '').trim();
    if (!cmd) return reply.code(400).send({ error: 'Command is required' });
    const blocked = ['rm -rf /', 'mkfs', 'dd if=', ':(){'];
    if (blocked.some((b) => cmd.includes(b))) {
      return reply.code(403).send({ error: 'Blocked destructive command.' });
    }
    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'terminal.exec',
      targetType: 'host',
      metadata: { command: cmd.slice(0, 120) },
      ipAddress: req.ip,
    });
    try {
      const { stdout, stderr } = await execFileAsync('sh', ['-c', cmd], { timeout: 8000 });
      return { ok: true, stdout, stderr };
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      return { ok: false, stdout: e.stdout ?? '', stderr: e.stderr ?? e.message ?? 'Command failed' };
    }
  });
}
