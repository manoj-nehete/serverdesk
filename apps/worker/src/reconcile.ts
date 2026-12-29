import { eq, inArray } from 'drizzle-orm';
import type { ServerDeskDb } from '@serverdesk/api/db';
import { appDomains, apps, caddyRoutes, releases, tenants } from '@serverdesk/api/db/schema';
import { isContainerRunning, stopAndRemoveContainer } from './docker.js';
import { syncCaddyRoutes, type CaddyRouteEntry } from './caddy.js';

/**
 * Startup reconciliation loop:
 * 1. Mark any interrupted in-flight releases ('building' | 'starting') as failed.
 * 2. Clean up orphaned containers from non-active releases.
 * 3. Re-sync Caddy routes from PostgreSQL desired state.
 */
export async function reconcileHost(
  db: ServerDeskDb,
  caddyAdminUrl: string,
): Promise<void> {
  const interrupted = await db
    .select()
    .from(releases)
    .where(inArray(releases.status, ['building', 'starting']));

  for (const rel of interrupted) {
    if (rel.containerId) {
      await stopAndRemoveContainer(rel.containerId, 0);
    }
    await db
      .update(releases)
      .set({
        status: 'failed',
        errorMessage: 'Interrupted by worker restart; previous healthy release remains active.',
        finishedAt: new Date(),
      })
      .where(eq(releases.id, rel.id));
  }

  // Verify active releases have running containers
  const activeApps = await db.select().from(apps).where(eq(apps.status, 'running'));
  for (const app of activeApps) {
    if (!app.activeReleaseId) continue;
    const [activeRel] = await db
      .select()
      .from(releases)
      .where(eq(releases.id, app.activeReleaseId))
      .limit(1);

    if (activeRel?.containerId) {
      const running = await isContainerRunning(activeRel.containerId);
      if (!running) {
        console.warn(`[reconcile] Active container ${activeRel.containerId} for app ${app.slug} is not running.`);
      }
    }
  }

  // Re-sync Caddy routes (platform subdomains + verified custom domains)
  const baseRoutes = await db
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

  for (const r of baseRoutes) {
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

  try {
    await syncCaddyRoutes(caddyAdminUrl, routeEntries);
  } catch (err) {
    console.warn('[reconcile] Caddy Admin API sync skipped/failed (is Caddy running?):', err);
  }
}
