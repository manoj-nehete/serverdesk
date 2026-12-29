export interface ApiConfig {
  nodeEnv: string;
  port: number;
  host: string;
  databaseUrl: string;
  masterKeyHex: string;
  sessionSecret: string;
  panelCanonicalUrl: string;
  appsBaseDomain: string;
}

export function loadApiConfig(): ApiConfig {
  const databaseUrl = process.env.DATABASE_URL;
  const masterKeyHex = process.env.SERVERDESK_MASTER_KEY;
  const sessionSecret = process.env.SERVERDESK_SESSION_SECRET;

  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  if (!masterKeyHex) throw new Error('SERVERDESK_MASTER_KEY is required');
  if (!sessionSecret) throw new Error('SERVERDESK_SESSION_SECRET is required');

  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? 3100),
    host: process.env.HOST ?? '127.0.0.1',
    databaseUrl,
    masterKeyHex,
    sessionSecret,
    panelCanonicalUrl: process.env.PANEL_CANONICAL_URL ?? 'http://127.0.0.1:3100',
    appsBaseDomain: process.env.APPS_BASE_DOMAIN ?? 'apps.localhost',
  };
}
