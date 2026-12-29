import { mkdirSync } from 'node:fs';
import PgBoss from 'pg-boss';
import { and, desc, eq, ne } from 'drizzle-orm';
import {
  decryptSecret,
  queryLicenseDaemon,
  type BackupJobPayload,
  type DeployAppJobPayload,
  type ProvisionVmJobPayload,
  type RestoreBackupJobPayload,
  type RollbackAppJobPayload,
} from '@serverdesk/shared';
import { createDb, createDbPool } from '@serverdesk/api/db';
import {
  appDomains,
  appEnvVars,
  apps,
  backups,
  caddyRoutes,
  kvmHosts,
  releases,
  tenants,
  vmPools,
} from '@serverdesk/api/db/schema';
import {
  cloneAndBuildImage,
  DetectedAppType,
  ensureTenantNetwork,
  fetchContainerLogs,
  getFreeDiskGb,
  pruneImages,
  startAppContainer,
  stopAndRemoveContainer,
  waitForHealthCheck,
} from './docker.js';
import { syncCaddyRoutes, type CaddyRouteEntry } from './caddy.js';
import { reconcileHost } from './reconcile.js';
import { provisionHostingVm } from './kvm.js';
import { createVerifiedBackup, verifyAndRestoreBackup } from './backups.js';

const DATABASE_URL = process.env.DATABASE_URL;
const MASTER_KEY = process.env.SERVERDESK_MASTER_KEY;
const CADDY_ADMIN_URL = process.env.CADDY_ADMIN_URL ?? 'http://127.0.0.1:2019';
const DATA_DIR = process.env.SERVERDESK_DATA_DIR ?? '/var/lib/serverdesk';
const MAX_RETAINED_RELEASES = Number(process.env.MAX_RETAINED_RELEASES ?? 5);
const MIN_FREE_DISK_GB = Number(process.env.MIN_FREE_DISK_GB ?? 2);
const DRAIN_DELAY_MS = Number(process.env.DRAIN_DELAY_MS ?? 2000);

if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
if (!MASTER_KEY) throw new Error('SERVERDESK_MASTER_KEY is required');

mkdirSync(DATA_DIR, { recursive: true });

const pool = createDbPool(DATABASE_URL);
const db = createDb(pool);
const boss = new PgBoss(DATABASE_URL);

async function syncAllCaddyRoutes(): Promise<void> {
  const rows = await db
    .select({
      appId: caddyRoutes.appId,
      host: caddyRoutes.host,
      upstream: caddyRoutes.upstream,
      suspended: caddyRoutes.suspended,
      tenantStatus: tenants.status,
    })
    .from(caddyRoutes)
    .innerJoin(apps, eq(caddyRoutes.appId, apps.id))
    .innerJoin(tenants, eq(apps.tenantId, tenants.id));

  const customDomains = await db.select().from(appDomains);
  const routeEntries: CaddyRouteEntry[] = [];

  for (const r of rows) {
    const isSuspended = r.suspended || r.tenantStatus === 'suspended';
    routeEntries.push({
      host: r.host,
      pathPrefix: '/',
      upstream: r.upstream,
      suspended: isSuspended,
    });
    for (const cd of customDomains.filter((d) => d.appId === r.appId && d.dnsVerified)) {
      routeEntries.push({
        host: cd.domain,
        pathPrefix: cd.pathPrefix,
        upstream: r.upstream,
        suspended: isSuspended,
      });
    }
  }

  await syncCaddyRoutes(CADDY_ADMIN_URL, routeEntries);
}

async function loadDecryptedEnvVars(appId: string): Promise<Record<string, string>> {
  const rows = await db.select().from(appEnvVars).where(eq(appEnvVars.appId, appId));
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[row.key] = decryptSecret(row.valueEncrypted, MASTER_KEY!);
  }
  return result;
}

async function handleDeploy(payload: DeployAppJobPayload): Promise<void> {
  const { appId, releaseId, tenantId } = payload;

  const [app] = await db.select().from(apps).where(eq(apps.id, appId)).limit(1);
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!app || !tenant) throw new Error('App or tenant not found');

  let logBuffer = '';
  const appendLog = async (line: string) => {
    logBuffer += `${new Date().toISOString()} ${line}\n`;
    await db.update(releases).set({ buildLog: logBuffer }).where(eq(releases.id, releaseId));
  };

  let candidateContainerId: string | null = null;

  try {
    const freeGb = getFreeDiskGb(DATA_DIR);
    if (freeGb < MIN_FREE_DISK_GB) {
      throw new Error(`Insufficient free disk space (${freeGb.toFixed(2)} GB < ${MIN_FREE_DISK_GB} GB)`);
    }

    await db
      .update(releases)
      .set({ status: 'building', startedAt: new Date() })
      .where(eq(releases.id, releaseId));

    await ensureTenantNetwork(tenant.dockerNetwork);

    const imageTag = `serverdesk/${tenant.slug}-${app.slug}:${releaseId.slice(0, 8)}`;
    const gitDeployKey = app.gitDeployKeyEncrypted
      ? decryptSecret(app.gitDeployKeyEncrypted, MASTER_KEY!)
      : null;

    const { commitSha, commitMessage } = await cloneAndBuildImage({
      workRoot: DATA_DIR,
      releaseId,
      appType: (app.appType as DetectedAppType) ?? 'auto',
      nodeVersion: app.nodeVersion ?? '22',
      gitUrl: app.gitUrl,
      gitDeployKey,
      branch: app.branch,
      rootDirectory: app.rootDirectory ?? '.',
      buildCommand: app.buildCommand,
      outputDirectory: app.outputDirectory,
      startCommand: app.startCommand,
      port: app.port,
      linuxUid: tenant.linuxUid,
      imageTag,
      onLog: (line) => {
        void appendLog(line);
      },
    });

    await db
      .update(releases)
      .set({ status: 'starting', commitSha, commitMessage, imageTag })
      .where(eq(releases.id, releaseId));

    const envVars = await loadDecryptedEnvVars(app.id);
    const started = await startAppContainer({
      containerName: `sd-${app.slug}-${releaseId.slice(0, 8)}`,
      imageTag,
      dockerNetwork: tenant.dockerNetwork,
      linuxUid: tenant.linuxUid,
      cpuLimitMillicores: tenant.cpuLimitMillicores,
      memoryLimitMb: tenant.memoryLimitMb,
      appPort: app.port,
      envVars,
    });
    candidateContainerId = started.containerId;

    await appendLog(`[runtime] Started candidate container ${started.containerId.slice(0, 12)} on 127.0.0.1:${started.hostPort}`);
    await waitForHealthCheck(started.hostPort, app.healthCheckPath);
    await appendLog(`[health] Passed ${app.healthCheckPath}`);

    const runtimeLog = await fetchContainerLogs(started.containerId);

    // Cutover Caddy route
    await db
      .insert(caddyRoutes)
      .values({
        appId: app.id,
        host: app.subdomainHost,
        upstream: `127.0.0.1:${started.hostPort}`,
        suspended: false,
      })
      .onConflictDoUpdate({
        target: caddyRoutes.appId,
        set: {
          host: app.subdomainHost,
          upstream: `127.0.0.1:${started.hostPort}`,
          suspended: false,
          updatedAt: new Date(),
        },
      });

    await syncAllCaddyRoutes();

    const previousReleaseId = app.activeReleaseId;

    await db
      .update(releases)
      .set({
        status: 'active',
        containerId: started.containerId,
        hostPort: started.hostPort,
        runtimeLog,
        finishedAt: new Date(),
      })
      .where(eq(releases.id, releaseId));

    await db
      .update(apps)
      .set({ activeReleaseId: releaseId, status: 'running', updatedAt: new Date() })
      .where(eq(apps.id, app.id));

    // Gracefully drain and remove previous release container
    if (previousReleaseId && previousReleaseId !== releaseId) {
      const [prevRel] = await db
        .select()
        .from(releases)
        .where(eq(releases.id, previousReleaseId))
        .limit(1);
      if (prevRel?.containerId) {
        await stopAndRemoveContainer(prevRel.containerId, DRAIN_DELAY_MS);
      }
      await db
        .update(releases)
        .set({ status: 'superseded' })
        .where(eq(releases.id, previousReleaseId));
    }

    // Prune older release images beyond retention count
    const oldReleases = await db
      .select()
      .from(releases)
      .where(and(eq(releases.appId, app.id), ne(releases.id, releaseId)))
      .orderBy(desc(releases.createdAt));

    const toPrune = oldReleases
      .slice(MAX_RETAINED_RELEASES - 1)
      .map((r) => r.imageTag)
      .filter((t): t is string => Boolean(t));
    await pruneImages(toPrune);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await appendLog(`[error] ${message}`);
    let runtimeLog = '';
    if (candidateContainerId) {
      runtimeLog = await fetchContainerLogs(candidateContainerId);
      await stopAndRemoveContainer(candidateContainerId, 0);
    }
    await db
      .update(releases)
      .set({
        status: 'failed',
        errorMessage: message,
        runtimeLog,
        finishedAt: new Date(),
      })
      .where(eq(releases.id, releaseId));
  }
}

async function handleRollback(payload: RollbackAppJobPayload): Promise<void> {
  const { appId, targetReleaseId, tenantId } = payload;
  const [app] = await db.select().from(apps).where(eq(apps.id, appId)).limit(1);
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const [target] = await db.select().from(releases).where(eq(releases.id, targetReleaseId)).limit(1);
  if (!app || !tenant || !target?.imageTag) {
    throw new Error('Cannot rollback: target release image missing');
  }

  const envVars = await loadDecryptedEnvVars(app.id);
  const started = await startAppContainer({
    containerName: `sd-${app.slug}-rb-${Date.now()}`,
    imageTag: target.imageTag,
    dockerNetwork: tenant.dockerNetwork,
    linuxUid: tenant.linuxUid,
    cpuLimitMillicores: tenant.cpuLimitMillicores,
    memoryLimitMb: tenant.memoryLimitMb,
    appPort: app.port,
    envVars,
  });

  await waitForHealthCheck(started.hostPort, app.healthCheckPath);

  await db
    .insert(caddyRoutes)
    .values({
      appId: app.id,
      host: app.subdomainHost,
      upstream: `127.0.0.1:${started.hostPort}`,
      suspended: false,
    })
    .onConflictDoUpdate({
      target: caddyRoutes.appId,
      set: { upstream: `127.0.0.1:${started.hostPort}`, suspended: false, updatedAt: new Date() },
    });

  await syncAllCaddyRoutes();

  const previousReleaseId = app.activeReleaseId;
  await db
    .update(releases)
    .set({ status: 'active', containerId: started.containerId, hostPort: started.hostPort })
    .where(eq(releases.id, target.id));

  await db
    .update(apps)
    .set({ activeReleaseId: target.id, status: 'running', updatedAt: new Date() })
    .where(eq(apps.id, app.id));

  if (previousReleaseId && previousReleaseId !== target.id) {
    const [prev] = await db
      .select()
      .from(releases)
      .where(eq(releases.id, previousReleaseId))
      .limit(1);
    if (prev?.containerId) {
      await stopAndRemoveContainer(prev.containerId, DRAIN_DELAY_MS);
    }
    await db
      .update(releases)
      .set({ status: 'rolled_back' })
      .where(eq(releases.id, previousReleaseId));
  }
}

async function handleProvisionVm(payload: ProvisionVmJobPayload): Promise<void> {
  const licenseState = await queryLicenseDaemon();
  if (!licenseState.entitlements.kvm) {
    await db.update(vmPools).set({ status: 'failed' }).where(eq(vmPools.id, payload.vmPoolId));
    throw new Error('KVM provisioning requires an active ServerDesk Enterprise entitlement');
  }

  const [poolRow] = await db.select().from(vmPools).where(eq(vmPools.id, payload.vmPoolId)).limit(1);
  const [host] = await db.select().from(kvmHosts).where(eq(kvmHosts.id, payload.hostId)).limit(1);
  if (!poolRow || !host) throw new Error('VM pool or KVM host not found');

  try {
    const sshKey = decryptSecret(host.sshKeyEncrypted, MASTER_KEY!);
    const { ipAddress } = await provisionHostingVm({
      workRoot: DATA_DIR,
      hostname: host.hostname,
      sshUser: host.sshUser,
      sshPrivateKey: sshKey,
      vmName: payload.vmName,
      vcpuCount: poolRow.vcpuCount,
      ramMb: poolRow.ramMb,
      diskGb: poolRow.diskGb,
    });
    await db
      .update(vmPools)
      .set({ status: 'ready', ipAddress })
      .where(eq(vmPools.id, poolRow.id));
  } catch (err) {
    await db.update(vmPools).set({ status: 'failed' }).where(eq(vmPools.id, poolRow.id));
    throw err;
  }
}

async function handleRunBackup(payload: BackupJobPayload): Promise<void> {
  await db.update(backups).set({ status: 'running' }).where(eq(backups.id, payload.backupId));
  try {
    const { archivePath, sizeBytes } = await createVerifiedBackup({
      workRoot: DATA_DIR,
      backupId: payload.backupId,
      databaseUrl: DATABASE_URL!,
      scope: payload.scope,
      appId: payload.appId,
    });
    await db
      .update(backups)
      .set({
        status: 'completed',
        archivePath,
        sizeBytes,
        verified: true,
        finishedAt: new Date(),
      })
      .where(eq(backups.id, payload.backupId));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .update(backups)
      .set({ status: 'failed', errorMessage: message, finishedAt: new Date() })
      .where(eq(backups.id, payload.backupId));
  }
}

async function handleRestoreBackup(payload: RestoreBackupJobPayload): Promise<void> {
  const [b] = await db.select().from(backups).where(eq(backups.id, payload.backupId)).limit(1);
  if (!b?.archivePath) throw new Error('Backup archive not found');
  await verifyAndRestoreBackup(b.archivePath);
  await db.update(backups).set({ status: 'restored' }).where(eq(backups.id, b.id));
}

async function main(): Promise<void> {
  await reconcileHost(db, CADDY_ADMIN_URL);
  await boss.start();
  await boss.createQueue('deploy_app');
  await boss.createQueue('rollback_app');
  await boss.createQueue('provision_vm');
  await boss.createQueue('run_backup');
  await boss.createQueue('restore_backup');

  await boss.work<DeployAppJobPayload>('deploy_app', async ([job]) => {
    await handleDeploy(job.data);
  });

  await boss.work<RollbackAppJobPayload>('rollback_app', async ([job]) => {
    await handleRollback(job.data);
  });

  await boss.work<ProvisionVmJobPayload>('provision_vm', async ([job]) => {
    await handleProvisionVm(job.data);
  });

  await boss.work<BackupJobPayload>('run_backup', async ([job]) => {
    await handleRunBackup(job.data);
  });

  await boss.work<RestoreBackupJobPayload>('restore_backup', async ([job]) => {
    await handleRestoreBackup(job.data);
  });

  console.log('serverdesk-worker started and reconciled.');

  const shutdown = async () => {
    console.log('Shutting down serverdesk-worker...');
    await boss.stop();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('Worker failed to start:', err);
  process.exit(1);
});
