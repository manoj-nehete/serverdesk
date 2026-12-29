import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import {
  createDatabaseSchema,
  decryptSecret,
  encryptSecret,
  runSqlSchema,
} from '@serverdesk/shared';
import type { ServerDeskDb } from '../db/index.js';
import { appEnvVars, apps, customerDatabases, tenants } from '../db/schema.js';
import { requireFullAuth } from '../auth.js';
import { recordAudit } from '../audit.js';
import type { ApiConfig } from '../config.js';

const { Pool } = pg;

function safeIdent(name: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return `"${name}"`;
}

async function withCustomerDb<T>(
  dbRow: { host: string; port: number; dbName: string; dbUser: string; passwordEncrypted: string },
  masterKeyHex: string,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const password = decryptSecret(dbRow.passwordEncrypted, masterKeyHex);
  const pool = new Pool({
    host: dbRow.host,
    port: dbRow.port,
    database: dbRow.dbName,
    user: dbRow.dbUser,
    password,
    max: 2,
    connectionTimeoutMillis: 5_000,
  });
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
    await pool.end();
  }
}

export function registerDatabaseRoutes(
  app: FastifyInstance,
  db: ServerDeskDb,
  adminPool: pg.Pool,
  config: ApiConfig,
): void {
  const authGuard = [requireFullAuth(db)];

  app.get('/api/databases', { preHandler: authGuard }, async (req) => {
    const rows = await db
      .select({
        id: customerDatabases.id,
        tenantId: customerDatabases.tenantId,
        tenantSlug: tenants.slug,
        ownerUserId: tenants.ownerUserId,
        dbName: customerDatabases.dbName,
        dbUser: customerDatabases.dbUser,
        host: customerDatabases.host,
        port: customerDatabases.port,
        status: customerDatabases.status,
        createdAt: customerDatabases.createdAt,
      })
      .from(customerDatabases)
      .innerJoin(tenants, eq(customerDatabases.tenantId, tenants.id))
      .orderBy(desc(customerDatabases.createdAt));

    if (req.auth!.user.role === 'customer') {
      return rows.filter((r) => r.ownerUserId === req.auth!.user.id);
    }
    return rows;
  });

  app.post('/api/databases', { preHandler: authGuard }, async (req, reply) => {
    const parsed = createDatabaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid database payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    if (['postgres', 'serverdesk', 'template0', 'template1'].includes(body.dbName)) {
      return reply.code(400).send({ error: 'Reserved database name' });
    }

    const qUser = safeIdent(body.dbUser);
    const qDb = safeIdent(body.dbName);

    const client = await adminPool.connect();
    try {
      const escapedPass = body.password.replace(/'/g, "''");
      await client.query(`CREATE USER ${qUser} WITH PASSWORD '${escapedPass}'`);
      await client.query(`CREATE DATABASE ${qDb} OWNER ${qUser}`);
    } catch (err) {
      return reply.code(500).send({
        error: err instanceof Error ? err.message : 'Failed to provision PostgreSQL database',
      });
    } finally {
      client.release();
    }

    const [created] = await db
      .insert(customerDatabases)
      .values({
        tenantId: body.tenantId,
        dbName: body.dbName,
        dbUser: body.dbUser,
        passwordEncrypted: encryptSecret(body.password, config.masterKeyHex),
      })
      .returning({
        id: customerDatabases.id,
        tenantId: customerDatabases.tenantId,
        dbName: customerDatabases.dbName,
        dbUser: customerDatabases.dbUser,
        host: customerDatabases.host,
        port: customerDatabases.port,
        status: customerDatabases.status,
      });

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'database.created',
      targetType: 'customer_database',
      targetId: created.id,
      metadata: { dbName: body.dbName, dbUser: body.dbUser },
      ipAddress: req.ip,
    });

    return reply.code(201).send({
      database: created,
      connectionString: `postgres://${body.dbUser}:${body.password}@127.0.0.1:5432/${body.dbName}`,
    });
  });

  app.post('/api/databases/:id/attach', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { appId } = (req.body ?? {}) as { appId?: string };
    if (!appId) return reply.code(400).send({ error: 'appId is required' });

    const [dbRow] = await db.select().from(customerDatabases).where(eq(customerDatabases.id, id)).limit(1);
    const [appRow] = await db.select().from(apps).where(eq(apps.id, appId)).limit(1);
    if (!dbRow || !appRow) return reply.code(404).send({ error: 'Database or app not found' });

    const password = decryptSecret(dbRow.passwordEncrypted, config.masterKeyHex);
    const connStr = `postgres://${dbRow.dbUser}:${encodeURIComponent(password)}@${dbRow.host}:${dbRow.port}/${dbRow.dbName}`;
    const encrypted = encryptSecret(connStr, config.masterKeyHex);

    await db
      .insert(appEnvVars)
      .values({ appId: appRow.id, key: 'DATABASE_URL', valueEncrypted: encrypted })
      .onConflictDoUpdate({
        target: [appEnvVars.appId, appEnvVars.key],
        set: { valueEncrypted: encrypted, updatedAt: new Date() },
      });

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'database.attached_to_app',
      targetType: 'app',
      targetId: appRow.id,
      metadata: { dbName: dbRow.dbName },
      ipAddress: req.ip,
    });

    return { ok: true, appId: appRow.id, envKey: 'DATABASE_URL' };
  });

  app.delete('/api/databases/:id', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [dbRow] = await db.select().from(customerDatabases).where(eq(customerDatabases.id, id)).limit(1);
    if (!dbRow) return reply.code(404).send({ error: 'Database not found' });

    const client = await adminPool.connect();
    try {
      await client.query(`DROP DATABASE IF EXISTS ${safeIdent(dbRow.dbName)}`);
      await client.query(`DROP USER IF EXISTS ${safeIdent(dbRow.dbUser)}`);
    } finally {
      client.release();
    }
    await db.delete(customerDatabases).where(eq(customerDatabases.id, id));
    return { ok: true };
  });

  app.get('/api/databases/:id/tables', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const [dbRow] = await db.select().from(customerDatabases).where(eq(customerDatabases.id, id)).limit(1);
    if (!dbRow) return reply.code(404).send({ error: 'Database not found' });

    return withCustomerDb(dbRow, config.masterKeyHex, async (client) => {
      const res = await client.query<{ table_name: string; approx_rows: string }>(`
        SELECT t.table_name,
               COALESCE(c.reltuples::bigint, 0)::text AS approx_rows
        FROM information_schema.tables t
        LEFT JOIN pg_class c ON c.relname = t.table_name
        WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
        ORDER BY t.table_name
      `);
      return res.rows.map((r) => ({ name: r.table_name, approxRows: Number(r.approx_rows) }));
    });
  });

  app.get('/api/databases/:id/tables/:table/rows', { preHandler: authGuard }, async (req, reply) => {
    const { id, table } = req.params as { id: string; table: string };
    const [dbRow] = await db.select().from(customerDatabases).where(eq(customerDatabases.id, id)).limit(1);
    if (!dbRow) return reply.code(404).send({ error: 'Database not found' });

    const qTable = safeIdent(table);
    return withCustomerDb(dbRow, config.masterKeyHex, async (client) => {
      const res = await client.query(`SELECT ctid::text AS _ctid, * FROM ${qTable} LIMIT 100`);
      const columns = res.fields.map((f) => f.name).filter((c) => c !== '_ctid');
      return { columns, rows: res.rows };
    });
  });

  app.put('/api/databases/:id/tables/:table/rows', { preHandler: authGuard }, async (req, reply) => {
    const { id, table } = req.params as { id: string; table: string };
    const { ctid, column, value } = (req.body ?? {}) as {
      ctid?: string;
      column?: string;
      value?: unknown;
    };
    if (!ctid || !column) return reply.code(400).send({ error: 'ctid and column are required' });

    const [dbRow] = await db.select().from(customerDatabases).where(eq(customerDatabases.id, id)).limit(1);
    if (!dbRow) return reply.code(404).send({ error: 'Database not found' });

    const qTable = safeIdent(table);
    const qCol = safeIdent(column);
    return withCustomerDb(dbRow, config.masterKeyHex, async (client) => {
      await client.query(`UPDATE ${qTable} SET ${qCol} = $1 WHERE ctid = $2::tid`, [value, ctid]);
      return { ok: true };
    });
  });

  app.post('/api/databases/:id/sql', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = runSqlSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid SQL payload' });
    }
    const [dbRow] = await db.select().from(customerDatabases).where(eq(customerDatabases.id, id)).limit(1);
    if (!dbRow) return reply.code(404).send({ error: 'Database not found' });

    const started = performance.now();
    try {
      const result = await withCustomerDb(dbRow, config.masterKeyHex, async (client) => {
        const res = await client.query(parsed.data.sql);
        const last = Array.isArray(res) ? res[res.length - 1] : res;
        return {
          columns: last.fields.map((f: pg.FieldDef) => f.name),
          rows: last.rows.slice(0, 200),
          rowCount: last.rowCount ?? last.rows.length,
        };
      });
      return {
        ...result,
        durationMs: Number((performance.now() - started).toFixed(2)),
      };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'SQL execution error',
      });
    }
  });
}
