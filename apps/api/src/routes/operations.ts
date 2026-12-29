import { arch, cpus, freemem, hostname, loadavg, networkInterfaces, platform, release, totalmem, type, uptime } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve4, resolve6, resolveCname, resolveMx, resolveTxt } from 'node:dns/promises';
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { desc, eq, like, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type PgBoss from 'pg-boss';
import {
  createCronJobSchema,
  createRedirectSchema,
  encryptSecret,
  importRestoreBackupSchema,
  notificationSettingsSchema,
  triggerBackupSchema,
  type BackupJobPayload,
  type RestoreBackupJobPayload,
} from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import {
  appRedirects,
  auditEvents,
  backups,
  cronJobs,
  notificationSettings,
} from '../db/schema.js';
import { requireFullAuth, requireRole } from '../auth.js';
import { recordAudit } from '../audit.js';
import type { ApiConfig } from '../config.js';

export function registerOperationsRoutes(
  app: FastifyInstance,
  db: ServerDeskDb,
  boss: PgBoss,
  config: ApiConfig,
): void {
  const execFileAsync = promisify(execFile);

  async function safeCmd(cmd: string, args: string[]): Promise<string> {
    try {
      const { stdout } = await execFileAsync(cmd, args, { timeout: 3000 });
      return stdout.trim();
    } catch {
      return '';
    }
  }

  function formatUptime(secs: number): string {
    const d = Math.floor(secs / 86400);
    const h = Math.floor((secs % 86400) / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }

  const adminGuard = [requireFullAuth(db), requireRole(['owner', 'operator'])];
  const adminOrResellerGuard = [requireFullAuth(db), requireRole(['owner', 'operator', 'reseller'])];

  app.get('/api/system/status', { preHandler: adminOrResellerGuard }, async () => {
    const upSec = Math.round(uptime());
    const bootedAt = new Date(Date.now() - upSec * 1000).toISOString();
    const totalMemMb = Math.round(totalmem() / 1024 / 1024);
    const freeMemMb = Math.round(freemem() / 1024 / 1024);
    const usedMemMb = Math.max(0, totalMemMb - freeMemMb);
    const memUsagePct = totalMemMb > 0 ? Math.round((usedMemMb / totalMemMb) * 100) : 0;

    let diskTotalGb = 0;
    let diskFreeGb = 0;
    let diskUsedGb = 0;
    let diskUsagePct = 0;
    try {
      const stats = statfsSync('/');
      const totalBytes = Number(stats.blocks) * Number(stats.bsize);
      const availBytes = Number(stats.bavail) * Number(stats.bsize);
      const usedBytes = Math.max(0, totalBytes - availBytes);
      diskTotalGb = Number((totalBytes / 1024 ** 3).toFixed(2));
      diskFreeGb = Number((availBytes / 1024 ** 3).toFixed(2));
      diskUsedGb = Number((usedBytes / 1024 ** 3).toFixed(2));
      diskUsagePct = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;
    } catch {
      // ignore
    }

    const loads = loadavg();
    const coreCount = cpus().length || 1;
    const cpuUsagePct = Math.min(100, Math.round((loads[0] / coreCount) * 100));

    let pgOk = false;
    try {
      await db.execute(sql`SELECT 1`);
      pgOk = true;
    } catch {
      pgOk = false;
    }

    const checkSystemd = async (unit: string): Promise<'RUNNING' | 'STOPPED' | 'N/A'> => {
      const out = await safeCmd('systemctl', ['is-active', unit]);
      if (out === 'active') return 'RUNNING';
      if (out === 'inactive' || out === 'failed') return 'STOPPED';
      return 'N/A';
    };

    const [workerSt, dockerSt, caddySt, redisSt] = await Promise.all([
      checkSystemd('serverdesk-worker'),
      checkSystemd('docker'),
      checkSystemd('caddy'),
      checkSystemd('redis-server'),
    ]);

    return {
      uptimeSeconds: upSec,
      uptimeFormatted: formatUptime(upSec),
      bootedAt,
      loadAvg: loads,
      cpuCores: coreCount,
      cpuUsagePct,
      totalMemMb,
      usedMemMb,
      freeMemMb,
      memUsagePct,
      diskTotalGb,
      diskUsedGb,
      diskFreeGb,
      diskUsagePct,
      services: [
        { name: 'Control Plane API', unit: 'serverdesk-api', status: 'RUNNING' },
        { name: 'PostgreSQL Database', unit: 'postgresql', status: pgOk ? 'RUNNING' : 'STOPPED' },
        { name: 'Deployment Worker', unit: 'serverdesk-worker', status: workerSt },
        { name: 'Docker Engine', unit: 'docker', status: dockerSt },
        { name: 'Caddy TLS / Reverse Proxy', unit: 'caddy', status: caddySt },
        { name: 'Redis Queue / Cache', unit: 'redis-server', status: redisSt },
      ],
    };
  });

  app.get('/api/system/info', { preHandler: adminGuard }, async () => {
    const cpuList = cpus();
    const firstCpu = cpuList[0];
    const upSec = Math.round(uptime());

    let osPretty = `${type()} ${release()}`;
    if (existsSync('/etc/os-release')) {
      const osRel = readFileSync('/etc/os-release', 'utf8');
      const m = osRel.match(/^PRETTY_NAME="?(.*?)"?$/m);
      if (m?.[1]) osPretty = m[1];
    }

    const virt = (await safeCmd('systemd-detect-virt', [])) || (platform() === 'darwin' ? 'bare-metal / macOS' : 'unknown');

    // Parse /proc/meminfo for accurate Linux RAM & Swap when available
    const totalMemMb = Math.round(totalmem() / 1024 / 1024);
    let availableMemMb = Math.round(freemem() / 1024 / 1024);
    let swapTotalMb = 0;
    let swapUsedMb = 0;
    if (existsSync('/proc/meminfo')) {
      const meminfo = readFileSync('/proc/meminfo', 'utf8');
      const getKb = (k: string) => {
        const m = meminfo.match(new RegExp(`^${k}:\\s+(\\d+)\\s+kB`, 'm'));
        return m ? Number(m[1]) : 0;
      };
      const availKb = getKb('MemAvailable');
      if (availKb > 0) availableMemMb = Math.round(availKb / 1024);
      const swTotalKb = getKb('SwapTotal');
      const swFreeKb = getKb('SwapFree');
      swapTotalMb = Math.round(swTotalKb / 1024);
      swapUsedMb = Math.round(Math.max(0, swTotalKb - swFreeKb) / 1024);
    }

    // Physical disks (SSD / NVMe / HDD) via lsblk
    const blockDevices: { name: string; mediaType: string; size: string; model: string; transport: string }[] = [];
    const lsblkRaw = await safeCmd('lsblk', ['-J', '-d', '-o', 'NAME,SIZE,ROTA,TRAN,MODEL']);
    if (lsblkRaw) {
      try {
        const parsed = JSON.parse(lsblkRaw) as {
          blockdevices?: { name: string; size: string; rota: boolean | string | number; tran?: string; model?: string }[];
        };
        for (const d of parsed.blockdevices ?? []) {
          if (d.name.startsWith('loop') || d.name.startsWith('ram')) continue;
          const isRota = d.rota === true || d.rota === '1' || d.rota === 1;
          const mediaType = d.name.startsWith('nvme') || d.tran === 'nvme' ? 'NVMe SSD' : isRota ? 'HDD' : 'SSD';
          blockDevices.push({
            name: `/dev/${d.name}`,
            mediaType,
            size: d.size || '-',
            model: (d.model || 'Virtual / Generic Disk').trim(),
            transport: (d.tran || 'virtio').toUpperCase(),
          });
        }
      } catch {
        // ignore parse errors
      }
    }

    // Filesystem mounts via df -kP
    const filesystems: { filesystem: string; mount: string; totalGb: number; usedGb: number; availGb: number; usePct: string }[] = [];
    const dfRaw = await safeCmd('df', ['-kP']);
    if (dfRaw) {
      for (const line of dfRaw.split('\n').slice(1)) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 6 && (parts[0].startsWith('/dev/') || parts[5] === '/')) {
          const totalKb = Number(parts[1]) || 0;
          const usedKb = Number(parts[2]) || 0;
          const availKb = Number(parts[3]) || 0;
          filesystems.push({
            filesystem: parts[0],
            mount: parts[5],
            totalGb: Number((totalKb / 1024 / 1024).toFixed(2)),
            usedGb: Number((usedKb / 1024 / 1024).toFixed(2)),
            availGb: Number((availKb / 1024 / 1024).toFixed(2)),
            usePct: parts[4],
          });
        }
      }
    }

    // GPU detection via nvidia-smi + lspci
    const gpus: { vendor: string; model: string; vram: string; driver: string }[] = [];
    const nvRaw = await safeCmd('nvidia-smi', ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader']);
    if (nvRaw) {
      for (const line of nvRaw.split('\n')) {
        const [model, vram, driver] = line.split(',').map((s) => s.trim());
        if (model) gpus.push({ vendor: 'NVIDIA', model, vram: vram || '-', driver: driver || '-' });
      }
    } else {
      const lspciRaw = await safeCmd('lspci', []);
      if (lspciRaw) {
        for (const line of lspciRaw.split('\n')) {
          if (/VGA compatible controller|3D controller|Display controller/i.test(line)) {
            gpus.push({ vendor: 'PCI', model: line.replace(/^[^:]+:\s*/, '').trim(), vram: 'Shared / N/A', driver: 'Kernel' });
          }
        }
      }
    }

    // Network interfaces
    const nets: { iface: string; family: string; address: string; mac: string }[] = [];
    const ni = networkInterfaces();
    for (const [iface, addrs] of Object.entries(ni)) {
      if (!addrs || iface === 'lo' || iface === 'lo0') continue;
      for (const a of addrs) {
        if (!a.internal) {
          nets.push({ iface, family: a.family, address: a.address, mac: a.mac });
        }
      }
    }

    return {
      hostname: hostname(),
      os: osPretty,
      kernel: release(),
      arch: arch(),
      virtualization: virt,
      uptimeSeconds: upSec,
      uptimeFormatted: formatUptime(upSec),
      nodeVersion: process.version,
      cpu: {
        model: firstCpu?.model?.trim() || 'Unknown CPU',
        cores: cpuList.length,
        speedMhz: firstCpu?.speed || 0,
        loadAvg: loadavg(),
      },
      memory: {
        totalMb: totalMemMb,
        usedMb: Math.max(0, totalMemMb - availableMemMb),
        availableMb: availableMemMb,
        swapTotalMb,
        swapUsedMb,
      },
      disks: blockDevices,
      filesystems,
      gpus,
      networkInterfaces: nets,
    };
  });

  app.get('/api/system/health', { preHandler: adminGuard }, async () => {
    const totalMemMb = Math.round(totalmem() / 1024 / 1024);
    const freeMemMb = Math.round(freemem() / 1024 / 1024);
    let freeDiskGb = 0;
    try {
      const stats = statfsSync('/');
      freeDiskGb = Number(((Number(stats.bavail) * Number(stats.bsize)) / 1024 ** 3).toFixed(2));
    } catch {
      freeDiskGb = 0;
    }

    return {
      hostname: hostname(),
      os: `${type()} ${release()}`,
      panelVersion: '0.1.0',
      loadAvg: loadavg(),
      totalMemMb,
      freeMemMb,
      freeDiskGb,
      uptimeSeconds: Math.round(uptime()),
      nodeVersion: process.version,
    };
  });

  app.get('/api/system/dns-lookup', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const { domain } = req.query as { domain?: string };
    if (!domain || !/^[a-zA-Z0-9.-]+$/.test(domain)) {
      return reply.code(400).send({ error: 'Valid domain query parameter required' });
    }
    const [a, aaaa, cname, mx, txt] = await Promise.allSettled([
      resolve4(domain),
      resolve6(domain),
      resolveCname(domain),
      resolveMx(domain),
      resolveTxt(domain),
    ]);
    return {
      domain,
      a: a.status === 'fulfilled' ? a.value : [],
      aaaa: aaaa.status === 'fulfilled' ? aaaa.value : [],
      cname: cname.status === 'fulfilled' ? cname.value : [],
      mx: mx.status === 'fulfilled' ? mx.value : [],
      txt: txt.status === 'fulfilled' ? txt.value.map((r) => r.join('')) : [],
    };
  });

  app.get('/api/cron-jobs', { preHandler: [requireFullAuth(db)] }, async () => {
    return db.select().from(cronJobs).orderBy(desc(cronJobs.createdAt));
  });

  app.post('/api/cron-jobs', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const parsed = createCronJobSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid cron job payload', details: parsed.error.flatten() });
    }
    const [created] = await db.insert(cronJobs).values(parsed.data).returning();
    return reply.code(201).send(created);
  });

  app.delete('/api/cron-jobs/:id', { preHandler: [requireFullAuth(db)] }, async (req) => {
    const { id } = req.params as { id: string };
    await db.delete(cronJobs).where(eq(cronJobs.id, id));
    return { ok: true };
  });

  app.get('/api/apps/:id/redirects', { preHandler: [requireFullAuth(db)] }, async (req) => {
    const { id } = req.params as { id: string };
    return db.select().from(appRedirects).where(eq(appRedirects.appId, id));
  });

  app.post('/api/apps/:id/redirects', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = createRedirectSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid redirect payload', details: parsed.error.flatten() });
    }
    const [created] = await db
      .insert(appRedirects)
      .values({ appId: id, ...parsed.data })
      .returning();
    return reply.code(201).send(created);
  });

  app.delete('/api/apps/:id/redirects/:redirectId', { preHandler: [requireFullAuth(db)] }, async (req) => {
    const { redirectId } = req.params as { redirectId: string };
    await db.delete(appRedirects).where(eq(appRedirects.id, redirectId));
    return { ok: true };
  });

  app.get('/api/audit', { preHandler: adminGuard }, async () => {
    return db
      .select()
      .from(auditEvents)
      .orderBy(desc(auditEvents.createdAt))
      .limit(100);
  });

  app.get('/api/notifications/settings', { preHandler: adminGuard }, async () => {
    const [row] = await db
      .select()
      .from(notificationSettings)
      .where(eq(notificationSettings.id, 1))
      .limit(1);
    if (!row) return { configured: false };
    return {
      configured: true,
      smtpHost: row.smtpHost,
      smtpPort: row.smtpPort,
      smtpUser: row.smtpUser,
      fromEmail: row.fromEmail,
      alertEmail: row.alertEmail,
      enabled: row.enabled,
    };
  });

  app.post('/api/notifications/settings', { preHandler: adminGuard }, async (req, reply) => {
    const parsed = notificationSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid notification settings', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    const encryptedPass = encryptSecret(body.smtpPassword, config.masterKeyHex);

    await db
      .insert(notificationSettings)
      .values({
        id: 1,
        smtpHost: body.smtpHost,
        smtpPort: body.smtpPort,
        smtpUser: body.smtpUser,
        smtpPasswordEncrypted: encryptedPass,
        fromEmail: body.fromEmail,
        alertEmail: body.alertEmail,
        enabled: body.enabled,
      })
      .onConflictDoUpdate({
        target: notificationSettings.id,
        set: {
          smtpHost: body.smtpHost,
          smtpPort: body.smtpPort,
          smtpUser: body.smtpUser,
          smtpPasswordEncrypted: encryptedPass,
          fromEmail: body.fromEmail,
          alertEmail: body.alertEmail,
          enabled: body.enabled,
          updatedAt: new Date(),
        },
      });

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'notifications.updated',
      targetType: 'notification_settings',
      targetId: '1',
      ipAddress: req.ip,
    });

    return { ok: true };
  });

  app.get('/api/backups', { preHandler: adminGuard }, async () => {
    return db.select().from(backups).orderBy(desc(backups.createdAt)).limit(50);
  });

  app.post('/api/backups', { preHandler: adminGuard }, async (req, reply) => {
    const parsed = triggerBackupSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid backup payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    const [backup] = await db
      .insert(backups)
      .values({
        scope: body.scope,
        appId: body.scope === 'app' ? (body.appId ?? body.targetId ?? null) : null,
        status: 'queued',
      })
      .returning();

    const payload: BackupJobPayload = {
      type: 'run_backup',
      backupId: backup.id,
      scope: body.scope === 'app' ? 'app' : 'panel',
      appId: body.appId ?? body.targetId,
    };
    await boss.send('run_backup', payload);

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'backup.queued',
      targetType: 'backup',
      targetId: backup.id,
      metadata: { scope: body.scope, targetId: body.targetId ?? null, storageId: body.storageId ?? 'local' },
      ipAddress: req.ip,
    });

    return reply.code(202).send(backup);
  });

  app.get('/api/backups/audit', { preHandler: adminGuard }, async () => {
    return db
      .select()
      .from(auditEvents)
      .where(like(auditEvents.action, 'backup.%'))
      .orderBy(desc(auditEvents.createdAt))
      .limit(100);
  });

  app.post('/api/backups/import-restore', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const parsed = importRestoreBackupSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid import restore payload', details: parsed.error.flatten() });
    }
    const { targetType, targetId, fileName, archiveBase64 } = parsed.data;
    const safeName = basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const dataDir = process.env.SERVERDESK_DATA_DIR || '/var/lib/serverdesk';
    const restoreDir = join(dataDir, 'restores', targetId);
    mkdirSync(restoreDir, { recursive: true });
    const archivePath = join(restoreDir, safeName);
    writeFileSync(archivePath, Buffer.from(archiveBase64, 'base64'));

    if (targetType === 'app') {
      const workspaceDir = join(dataDir, 'workspaces', targetId);
      mkdirSync(workspaceDir, { recursive: true });
      if (safeName.endsWith('.tar.gz') || safeName.endsWith('.tgz')) {
        await safeCmd('tar', ['-xzf', archivePath, '-C', workspaceDir]);
      } else if (safeName.endsWith('.zip')) {
        await safeCmd('unzip', ['-o', archivePath, '-d', workspaceDir]);
      }
    }

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'backup.import_restored',
      targetType,
      targetId,
      metadata: { fileName: safeName },
      ipAddress: req.ip,
    });

    return { ok: true, targetType, targetId, fileName: safeName };
  });

  app.post('/api/backups/:id/restore', { preHandler: adminGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [existing] = await db.select().from(backups).where(eq(backups.id, id)).limit(1);
    if (!existing || !existing.verified) {
      return reply.code(404).send({ error: 'Verified backup not found' });
    }

    const payload: RestoreBackupJobPayload = {
      type: 'restore_backup',
      backupId: id,
    };
    await boss.send('restore_backup', payload);

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'backup.restore_queued',
      targetType: 'backup',
      targetId: id,
      ipAddress: req.ip,
    });

    return reply.code(202).send({ ok: true, backupId: id });
  });
}
