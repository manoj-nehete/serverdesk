export interface CaddyRouteEntry {
  host: string;
  pathPrefix?: string;
  upstream: string;
  suspended: boolean;
}

/**
 * Push desired app routes (including custom domains and path prefixes like `/api/*`)
 * to Caddy's Admin API so Caddy and PostgreSQL stay in sync.
 * More specific path prefixes (longer paths) are ordered before `/`.
 */
export async function syncCaddyRoutes(
  caddyAdminUrl: string,
  routes: CaddyRouteEntry[],
): Promise<void> {
  const sorted = [...routes].sort((a, b) => (b.pathPrefix?.length ?? 1) - (a.pathPrefix?.length ?? 1));

  const caddyRoutes = sorted.map((route) => {
    const match: Record<string, unknown> = { host: [route.host] };
    if (route.pathPrefix && route.pathPrefix !== '/') {
      const normalized = route.pathPrefix.replace(/\/$/, '');
      match.path = [`${normalized}`, `${normalized}/*`];
    }

    if (route.suspended) {
      return {
        match: [match],
        handle: [
          {
            handler: 'static_response',
            status_code: '503',
            headers: { 'Content-Type': ['text/html; charset=utf-8'] },
            body: '<h1>503 Service Suspended</h1><p>This application is currently suspended.</p>',
          },
        ],
        terminal: true,
      };
    }

    return {
      match: [match],
      handle: [
        {
          handler: 'reverse_proxy',
          upstreams: [{ dial: route.upstream }],
        },
      ],
      terminal: true,
    };
  });

  const res = await fetch(
    `${caddyAdminUrl.replace(/\/$/, '')}/config/apps/http/servers/serverdesk/routes`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(caddyRoutes),
      signal: AbortSignal.timeout(5000),
    },
  );

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Caddy Admin API returned ${res.status}: ${text}`);
  }
}
