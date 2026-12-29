import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import PgBoss from 'pg-boss';
import { loadApiConfig } from './config.js';
import { createDb, createDbPool } from './db/index.js';
import { registerSetupRoutes } from './routes/setup.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerTenantRoutes } from './routes/tenants.js';
import { registerAppRoutes } from './routes/apps.js';
import { registerInfrastructureRoutes } from './routes/infrastructure.js';
import { registerMailRoutes } from './routes/mail.js';
import { registerOperationsRoutes } from './routes/operations.js';
import { registerSecurityRoutes } from './routes/security.js';
import { registerFileManagerRoutes } from './routes/files.js';
import { registerDatabaseRoutes } from './routes/databases.js';
import { registerPlatformRoutes } from './routes/platform.js';
import { registerEnterpriseRoutes } from './routes/enterprise.js';
import { registerPackageRoutes } from './routes/packages.js';

export async function startApiServer(): Promise<void> {
  const config = loadApiConfig();
  const pool = createDbPool(config.databaseUrl);
  const db = createDb(pool);

  const boss = new PgBoss(config.databaseUrl);
  await boss.start();
  await boss.createQueue('deploy_app');
  await boss.createQueue('rollback_app');
  await boss.createQueue('provision_vm');
  await boss.createQueue('run_backup');
  await boss.createQueue('restore_backup');

  const app = Fastify({
    logger: true,
    trustProxy: true,
  });

  await app.register(cookie, { secret: config.sessionSecret });
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || config.nodeEnv === 'development') {
        cb(null, true);
        return;
      }
      try {
        const reqUrl = new URL(origin);
        const canonical = new URL(config.panelCanonicalUrl);
        const allowedPorts = new Set(['', '80', '443', '2083', '2087']);
        if (reqUrl.hostname === canonical.hostname && allowedPorts.has(reqUrl.port)) {
          cb(null, true);
          return;
        }
      } catch {
        // Invalid origin URL; fall through
      }
      cb(null, origin === config.panelCanonicalUrl);
    },
    credentials: true,
  });
  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
  });

  app.get('/api/health', async () => ({ ok: true, service: 'serverdesk-api' }));

  registerSetupRoutes(app, db, config);
  registerAuthRoutes(app, db, config);
  registerTenantRoutes(app, db);
  registerAppRoutes(app, db, boss, config);
  registerInfrastructureRoutes(app, db, boss, config);
  registerMailRoutes(app, db, config);
  registerOperationsRoutes(app, db, boss, config);
  registerSecurityRoutes(app, db);
  registerFileManagerRoutes(app, db);
  registerDatabaseRoutes(app, db, pool, config);
  registerPlatformRoutes(app, db, config);
  registerEnterpriseRoutes(app, db, config);
  registerPackageRoutes(app, db);

  const shutdown = async () => {
    app.log.info('Shutting down serverdesk-api...');
    await app.close();
    await boss.stop();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ port: config.port, host: config.host });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startApiServer().catch((err) => {
    console.error('Failed to start serverdesk-api:', err);
    process.exit(1);
  });
}
