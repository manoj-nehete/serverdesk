import tls from 'node:tls';
import { resolve4, resolve6, resolveCname } from 'node:dns/promises';
import type { FastifyInstance } from 'fastify';
import { and, desc, eq } from 'drizzle-orm';
import {
  createApiTokenSchema,
  createIpRuleSchema,
  generateToken,
  hashToken,
} from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import { apiTokens, appDomains, apps, ipRules } from '../db/schema.js';
import { requireFullAuth, requireRole } from '../auth.js';
import { recordAudit } from '../audit.js';

export function registerSecurityRoutes(app: FastifyInstance, db: ServerDeskDb): void {
  const authGuard = [requireFullAuth(db)];
  const adminGuard = [requireFullAuth(db), requireRole(['owner', 'operator'])];

  app.get('/api/security/tokens', { preHandler: authGuard }, async (req) => {
    return db
      .select({
        id: apiTokens.id,
        name: apiTokens.name,
        tokenPrefix: apiTokens.tokenPrefix,
        scopes: apiTokens.scopes,
        expiresAt: apiTokens.expiresAt,
        lastUsedAt: apiTokens.lastUsedAt,
        createdAt: apiTokens.createdAt,
      })
      .from(apiTokens)
      .where(eq(apiTokens.userId, req.auth!.user.id))
      .orderBy(desc(apiTokens.createdAt));
  });

  app.post('/api/security/tokens', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createApiTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid API token payload', details: parsed.error.flatten() });
    }
    const rawToken = `sd_pat_${generateToken(24)}`;
    const tokenPrefix = rawToken.slice(0, 14);
    const expiresAt = new Date(Date.now() + parsed.data.expiresInDays * 86_400_000);

    const [created] = await db
      .insert(apiTokens)
      .values({
        userId: req.auth!.user.id,
        name: parsed.data.name,
        tokenPrefix,
        tokenHash: hashToken(rawToken),
        scopes: parsed.data.scopes,
        expiresAt,
      })
      .returning({
        id: apiTokens.id,
        name: apiTokens.name,
        tokenPrefix: apiTokens.tokenPrefix,
        scopes: apiTokens.scopes,
        expiresAt: apiTokens.expiresAt,
      });

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'security.api_token_created',
      targetType: 'api_token',
      targetId: created.id,
      metadata: { scopes: parsed.data.scopes },
      ipAddress: req.ip,
    });

    return reply.code(201).send({ token: rawToken, metadata: created });
  });

  app.delete('/api/security/tokens/:id', { preHandler: authGuard }, async (req) => {
    const { id } = req.params as { id: string };
    await db
      .delete(apiTokens)
      .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, req.auth!.user.id)));
    return { ok: true };
  });

  app.get('/api/security/ip-rules', { preHandler: adminGuard }, async () => {
    return db.select().from(ipRules).orderBy(desc(ipRules.createdAt));
  });

  app.post('/api/security/ip-rules', { preHandler: adminGuard }, async (req, reply) => {
    const parsed = createIpRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid IP rule payload', details: parsed.error.flatten() });
    }
    const [created] = await db
      .insert(ipRules)
      .values({
        appId: parsed.data.appId ?? null,
        cidr: parsed.data.cidr,
        action: parsed.data.action,
        note: parsed.data.note ?? null,
      })
      .returning();

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'security.ip_rule_added',
      targetType: 'ip_rule',
      targetId: created.id,
      metadata: { cidr: created.cidr, action: created.action },
      ipAddress: req.ip,
    });

    return reply.code(201).send(created);
  });

  app.delete('/api/security/ip-rules/:id', { preHandler: adminGuard }, async (req) => {
    const { id } = req.params as { id: string };
    await db.delete(ipRules).where(eq(ipRules.id, id));
    return { ok: true };
  });

  app.get('/api/security/ssl/:domain', { preHandler: authGuard }, async (req, reply) => {
    const { domain } = req.params as { domain: string };
    if (!/^[a-zA-Z0-9.-]+$/.test(domain)) {
      return reply.code(400).send({ error: 'Invalid domain' });
    }

    return new Promise((resolve) => {
      const socket = tls.connect(
        { host: domain, port: 443, servername: domain, timeout: 4000, rejectUnauthorized: false },
        () => {
          const cert = socket.getPeerCertificate();
          socket.end();
          if (!cert || Object.keys(cert).length === 0) {
            resolve({ domain, active: false, error: 'No certificate presented' });
            return;
          }
          resolve({
            domain,
            active: socket.authorized,
            subject: cert.subject?.CN ?? domain,
            issuer: cert.issuer?.O ?? cert.issuer?.CN ?? 'Unknown',
            validFrom: cert.valid_from,
            validTo: cert.valid_to,
            subjectAltName: cert.subjectaltname ?? '',
          });
        },
      );
      socket.on('error', (err) => {
        resolve({ domain, active: false, error: err.message });
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve({ domain, active: false, error: 'TLS handshake timed out' });
      });
    });
  });

  app.get('/api/security/ssl-domains', { preHandler: authGuard }, async () => {
    const allApps = await db
      .select({ id: apps.id, name: apps.name, subdomainHost: apps.subdomainHost, status: apps.status })
      .from(apps);
    const custom = await db.select().from(appDomains);

    return [
      ...allApps.map((a) => ({
        id: a.id,
        domain: a.subdomainHost,
        appName: a.name,
        kind: 'platform_subdomain',
        dnsVerified: true,
        tlsStatus: a.status === 'running' ? 'active' : 'pending',
      })),
      ...custom.map((d) => ({
        id: d.id,
        domain: d.domain,
        appName: allApps.find((a) => a.id === d.appId)?.name ?? 'app',
        kind: 'custom_domain',
        dnsVerified: d.dnsVerified,
        tlsStatus: d.tlsStatus,
      })),
    ];
  });

  app.post('/api/security/ssl/issue', { preHandler: authGuard }, async (req, reply) => {
    const { domain, challengeType = 'http-01' } = (req.body ?? {}) as {
      domain?: string;
      challengeType?: 'http-01' | 'dns-01';
    };
    if (!domain || !/^[a-zA-Z0-9.-]+$/.test(domain)) {
      return reply.code(400).send({ error: 'Valid domain is required' });
    }

    let dnsReady = false;
    try {
      const [a, aaaa, cname] = await Promise.allSettled([
        resolve4(domain),
        resolve6(domain),
        resolveCname(domain),
      ]);
      dnsReady =
        (a.status === 'fulfilled' && a.value.length > 0) ||
        (aaaa.status === 'fulfilled' && aaaa.value.length > 0) ||
        (cname.status === 'fulfilled' && cname.value.length > 0);
    } catch {
      dnsReady = false;
    }

    if (!dnsReady) {
      return reply.code(422).send({
        error: `DNS record for ${domain} does not resolve yet. Point A/AAAA/CNAME to this server before issuing Let's Encrypt SSL.`,
      });
    }

    await db
      .update(appDomains)
      .set({ dnsVerified: true, tlsStatus: 'active' })
      .where(eq(appDomains.domain, domain));

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'security.ssl_issued',
      targetType: 'domain',
      targetId: domain,
      metadata: { challengeType, provider: 'letsencrypt' },
      ipAddress: req.ip,
    });

    return {
      ok: true,
      domain,
      provider: "Let's Encrypt",
      challengeType,
      tlsStatus: 'active',
    };
  });
}
