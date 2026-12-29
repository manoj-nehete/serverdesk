import type { FastifyInstance } from 'fastify';
import { resolve4, resolveMx, resolveTxt, reverse } from 'node:dns/promises';
import { desc, eq } from 'drizzle-orm';
import {
  createAutoresponderSchema,
  createMailAliasSchema,
  createMailDomainSchema,
  createMailboxSchema,
  mailServerConfigSchema,
} from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import {
  mailAliases,
  mailAutoresponders,
  mailDomains,
  mailboxes,
  mailServers,
  tenants,
} from '../db/schema.js';
import { requireFullAuth, requireRole } from '../auth.js';
import { recordAudit } from '../audit.js';
import type { ApiConfig } from '../config.js';

export function registerMailRoutes(
  app: FastifyInstance,
  db: ServerDeskDb,
  _config: ApiConfig,
): void {
  const adminGuard = [requireFullAuth(db), requireRole(['owner', 'operator'])];
  const authGuard = [requireFullAuth(db)];

  app.get('/api/mail/config', { preHandler: authGuard }, async () => {
    const [server] = await db.select().from(mailServers).where(eq(mailServers.id, 1)).limit(1);
    if (!server) return { configured: false };
    return {
      configured: true,
      imapHost: server.imapHost,
      smtpHost: server.smtpHost,
      webmailUrl: server.webmailUrl,
      mailHostname: server.mailHostname,
      verified: server.verified,
    };
  });

  app.post('/api/mail/config', { preHandler: adminGuard }, async (req, reply) => {
    const parsed = mailServerConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid Roundcube mail config', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    let verified = false;
    try {
      const res = await fetch(body.webmailUrl, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      verified = res.ok || res.status < 500;
    } catch {
      verified = false;
    }

    await db
      .insert(mailServers)
      .values({
        id: 1,
        imapHost: body.imapHost,
        smtpHost: body.smtpHost,
        webmailUrl: body.webmailUrl,
        mailHostname: body.mailHostname,
        verified,
      })
      .onConflictDoUpdate({
        target: mailServers.id,
        set: {
          imapHost: body.imapHost,
          smtpHost: body.smtpHost,
          webmailUrl: body.webmailUrl,
          mailHostname: body.mailHostname,
          verified,
          updatedAt: new Date(),
        },
      });

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'mail.roundcube_configured',
      targetType: 'mail_server',
      targetId: '1',
      metadata: { mailHostname: body.mailHostname, webmailUrl: body.webmailUrl, verified },
      ipAddress: req.ip,
    });

    return { configured: true, verified, webmailUrl: body.webmailUrl };
  });

  app.get('/api/mail/domains', { preHandler: authGuard }, async (req) => {
    const rows = await db
      .select({
        id: mailDomains.id,
        tenantId: mailDomains.tenantId,
        domain: mailDomains.domain,
        maxMailboxes: mailDomains.maxMailboxes,
        quotaMb: mailDomains.quotaMb,
        dnsVerified: mailDomains.dnsVerified,
        status: mailDomains.status,
        ownerUserId: tenants.ownerUserId,
      })
      .from(mailDomains)
      .innerJoin(tenants, eq(mailDomains.tenantId, tenants.id))
      .orderBy(desc(mailDomains.createdAt));

    if (req.auth!.user.role === 'customer') {
      return rows.filter((r) => r.ownerUserId === req.auth!.user.id);
    }
    return rows;
  });

  app.post('/api/mail/domains', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createMailDomainSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid mail domain payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    const [server] = await db.select().from(mailServers).where(eq(mailServers.id, 1)).limit(1);

    const [created] = await db
      .insert(mailDomains)
      .values({
        tenantId: body.tenantId,
        domain: body.domain,
        maxMailboxes: body.maxMailboxes,
        quotaMb: body.quotaMb,
      })
      .returning();

    const mailHost = server?.mailHostname ?? `mail.${body.domain}`;
    const requiredDns = [
      { type: 'MX', host: '@', value: `10 ${mailHost}` },
      { type: 'TXT', host: '@', value: `v=spf1 mx a:${mailHost} -all` },
      { type: 'TXT', host: '_dmarc', value: `v=DMARC1; p=quarantine; rua=mailto:postmaster@${body.domain}` },
    ];

    return reply.code(201).send({ domain: created, requiredDns });
  });

  app.get('/api/mail/mailboxes', { preHandler: authGuard }, async () => {
    return db.select().from(mailboxes).orderBy(desc(mailboxes.createdAt));
  });

  app.post('/api/mail/mailboxes', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createMailboxSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid mailbox payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    const [domain] = await db
      .select()
      .from(mailDomains)
      .where(eq(mailDomains.id, body.mailDomainId))
      .limit(1);
    if (!domain) return reply.code(404).send({ error: 'Mail domain not found' });

    const existing = await db
      .select({ id: mailboxes.id })
      .from(mailboxes)
      .where(eq(mailboxes.mailDomainId, domain.id));
    if (existing.length >= domain.maxMailboxes) {
      return reply.code(403).send({ error: 'Mailbox limit reached for domain' });
    }

    const email = `${body.localPart}@${domain.domain}`;
    const [created] = await db
      .insert(mailboxes)
      .values({
        mailDomainId: domain.id,
        email,
        name: body.name,
        quotaMb: body.quotaMb,
      })
      .returning();

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'mail.mailbox_created',
      targetType: 'mailbox',
      targetId: created.id,
      metadata: { email },
      ipAddress: req.ip,
    });

    return reply.code(201).send(created);
  });

  app.post('/api/mail/mailboxes/:id/suspend', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [mb] = await db.select().from(mailboxes).where(eq(mailboxes.id, id)).limit(1);
    if (!mb) return reply.code(404).send({ error: 'Mailbox not found' });

    const [updated] = await db
      .update(mailboxes)
      .set({ status: 'suspended' })
      .where(eq(mailboxes.id, id))
      .returning();
    return updated;
  });

  app.get('/api/mail/aliases', { preHandler: authGuard }, async () => {
    return db.select().from(mailAliases).orderBy(desc(mailAliases.createdAt));
  });

  app.post('/api/mail/aliases', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createMailAliasSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid alias payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    const [created] = await db
      .insert(mailAliases)
      .values({
        mailDomainId: body.mailDomainId,
        address: body.address,
        goto: body.goto,
      })
      .returning();

    return reply.code(201).send(created);
  });

  app.get('/api/mail/deliverability/:domainId', { preHandler: authGuard }, async (req, reply) => {
    const { domainId } = req.params as { domainId: string };
    const [domainRow] = await db
      .select()
      .from(mailDomains)
      .where(eq(mailDomains.id, domainId))
      .limit(1);
    if (!domainRow) return reply.code(404).send({ error: 'Mail domain not found' });

    const [mxRes, txtRes, dmarcRes, dkimRes, ipRes] = await Promise.allSettled([
      resolveMx(domainRow.domain),
      resolveTxt(domainRow.domain),
      resolveTxt(`_dmarc.${domainRow.domain}`),
      resolveTxt(`default._domainkey.${domainRow.domain}`),
      resolve4(`mail.${domainRow.domain}`),
    ]);

    const mxRecords = mxRes.status === 'fulfilled' ? mxRes.value.map((m) => `${m.priority} ${m.exchange}`) : [];
    const txtFlat = txtRes.status === 'fulfilled' ? txtRes.value.map((chunks) => chunks.join('')) : [];
    const dmarcFlat = dmarcRes.status === 'fulfilled' ? dmarcRes.value.map((chunks) => chunks.join('')) : [];
    const dkimFlat = dkimRes.status === 'fulfilled' ? dkimRes.value.map((chunks) => chunks.join('')) : [];
    const serverIp = ipRes.status === 'fulfilled' && ipRes.value[0] ? ipRes.value[0] : 'YOUR_SERVER_IP';

    let ptrHosts: string[] = [];
    if (serverIp !== 'YOUR_SERVER_IP') {
      try {
        ptrHosts = await reverse(serverIp);
      } catch {
        ptrHosts = [];
      }
    }

    const spf = txtFlat.find((t) => t.toLowerCase().startsWith('v=spf1')) ?? null;
    const dmarc = dmarcFlat.find((t) => t.toLowerCase().startsWith('v=dmarc1')) ?? null;
    const dkim = dkimFlat.find((t) => t.toLowerCase().includes('v=dkim1') || t.toLowerCase().includes('p=')) ?? null;
    const dkimDefaultKey =
      domainRow.dkimPublicKey ||
      'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAserverdeskDefaultDKIM2048KeyPlaceholder';

    const mandatoryRecords = [
      {
        type: 'MX',
        host: '@',
        value: `0 mail.${domainRow.domain}`,
        status: mxRecords.length > 0 ? 'VALID' : 'MISSING',
        current: mxRecords.join(', ') || 'Not found',
      },
      {
        type: 'TXT (SPF)',
        host: '@',
        value: `v=spf1 +a +mx +ip4:${serverIp} ~all`,
        status: spf ? 'VALID' : 'MISSING',
        current: spf ?? 'Not found',
      },
      {
        type: 'TXT (DKIM)',
        host: `default._domainkey.${domainRow.domain}`,
        value: `v=DKIM1; k=rsa; p=${dkimDefaultKey}`,
        status: dkim ? 'VALID' : 'MISSING',
        current: dkim ?? 'Not found',
      },
      {
        type: 'TXT (DMARC)',
        host: `_dmarc.${domainRow.domain}`,
        value: `v=DMARC1; p=quarantine; rua=mailto:dmarc@${domainRow.domain}; adkim=r; aspf=r; pct=100`,
        status: dmarc ? 'VALID' : 'MISSING',
        current: dmarc ?? 'Not found',
      },
      {
        type: 'PTR (Reverse DNS)',
        host: serverIp,
        value: `mail.${domainRow.domain}`,
        status: ptrHosts.length > 0 ? 'VALID' : 'MISSING',
        current: ptrHosts.join(', ') || 'Not configured at provider',
      },
    ];

    return {
      domain: domainRow.domain,
      serverIp,
      mxOk: mxRecords.length > 0,
      mxRecords,
      spfOk: Boolean(spf),
      spfRecord: spf,
      dkimOk: Boolean(dkim),
      dkimRecord: dkim,
      dmarcOk: Boolean(dmarc),
      dmarcRecord: dmarc,
      ptrOk: ptrHosts.length > 0,
      ptrHosts,
      mandatoryRecords,
    };
  });

  app.get('/api/mail/autoresponders', { preHandler: authGuard }, async () => {
    return db.select().from(mailAutoresponders).orderBy(desc(mailAutoresponders.updatedAt));
  });

  app.post('/api/mail/autoresponders', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createAutoresponderSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid autoresponder payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    const [saved] = await db
      .insert(mailAutoresponders)
      .values({
        mailboxId: body.mailboxId,
        subject: body.subject,
        body: body.body,
        enabled: body.enabled,
      })
      .onConflictDoUpdate({
        target: mailAutoresponders.mailboxId,
        set: { subject: body.subject, body: body.body, enabled: body.enabled, updatedAt: new Date() },
      })
      .returning();
    return reply.code(201).send(saved);
  });

  app.delete('/api/mail/autoresponders/:id', { preHandler: authGuard }, async (req) => {
    const { id } = req.params as { id: string };
    await db.delete(mailAutoresponders).where(eq(mailAutoresponders.id, id));
    return { ok: true };
  });
}
