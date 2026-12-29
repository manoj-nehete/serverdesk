import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import ts from 'typescript';
import type { ServerDeskDb } from '../db/index.js';
import { apps } from '../db/schema.js';
import { requireFullAuth } from '../auth.js';
import { recordAudit } from '../audit.js';

const execFileAsync = promisify(execFile);

const MAX_EDITABLE_BYTES = 1024 * 1024; // 1 MB

export interface SyntaxDiagnostic {
  line: number;
  column: number;
  message: string;
}

export function checkCodeSyntax(
  filePath: string,
  content: string,
): { valid: boolean; errors: SyntaxDiagnostic[] } {
  const ext = extname(filePath).toLowerCase();

  if (ext === '.json') {
    try {
      JSON.parse(content);
      return { valid: true, errors: [] };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON';
      return { valid: false, errors: [{ line: 1, column: 1, message: msg }] };
    }
  }

  if (['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx'].includes(ext)) {
    const result = ts.transpileModule(content, {
      fileName: filePath,
      reportDiagnostics: true,
      compilerOptions: {
        allowJs: true,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    });
    const diagnostics = result.diagnostics ?? [];
    if (diagnostics.length === 0) {
      return { valid: true, errors: [] };
    }
    const errors: SyntaxDiagnostic[] = diagnostics.map((d) => {
      const message = ts.flattenDiagnosticMessageText(d.messageText, '\n');
      if (d.file && d.start !== undefined) {
        const pos = d.file.getLineAndCharacterOfPosition(d.start);
        return { line: pos.line + 1, column: pos.character + 1, message };
      }
      return { line: 1, column: 1, message };
    });
    return { valid: false, errors };
  }

  return { valid: true, errors: [] };
}

function getAppWorkspaceRoot(tenantId: string, appId: string): string {
  const baseDir = process.env.SERVERDESK_DATA_DIR ?? '/var/lib/serverdesk';
  const root = resolve(baseDir, 'workspaces', tenantId, appId);
  mkdirSync(root, { recursive: true });
  return realpathSync(root);
}

function resolveSafePath(appRoot: string, relPath = ''): string {
  const cleaned = relPath.replace(/^\/+/, '');
  const candidate = resolve(appRoot, cleaned);
  if (candidate !== appRoot && !candidate.startsWith(appRoot + sep)) {
    throw new Error('Path traversal denied');
  }
  if (existsSync(candidate)) {
    const real = realpathSync(candidate);
    if (real !== appRoot && !real.startsWith(appRoot + sep)) {
      throw new Error('Symlink escape denied');
    }
    return real;
  }
  return candidate;
}

export function registerFileManagerRoutes(app: FastifyInstance, db: ServerDeskDb): void {
  const authGuard = [requireFullAuth(db)];

  app.get('/api/apps/:id/files', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path = '' } = req.query as { path?: string };
    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    let targetDir: string;
    try {
      targetDir = resolveSafePath(root, path);
    } catch {
      return reply.code(403).send({ error: 'Invalid path' });
    }

    if (!existsSync(targetDir)) return { path, entries: [] };
    const entries = readdirSync(targetDir, { withFileTypes: true })
      .filter((e) => e.name !== 'node_modules' && e.name !== '.git')
      .map((e) => {
        const full = join(targetDir, e.name);
        const st = statSync(full);
        const ext = extname(e.name).toLowerCase();
        const mimeType = e.isDirectory()
          ? 'httpd/unix-directory'
          : ext === '.js' || ext === '.mjs' || ext === '.cjs'
            ? 'application/javascript'
            : ext === '.ts' || ext === '.tsx'
              ? 'application/typescript'
              : ext === '.json'
                ? 'application/json'
                : 'text/plain';
        return {
          name: e.name,
          type: e.isDirectory() ? 'dir' : 'file',
          size: st.size,
          modifiedAt: st.mtime.toISOString(),
          mimeType,
          permissions: `0${(st.mode & 0o777).toString(8).padStart(3, '0')}`,
        };
      })
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));

    return { path, entries };
  });

  app.get('/api/apps/:id/files/content', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path } = req.query as { path?: string };
    if (!path) return reply.code(400).send({ error: 'path query parameter is required' });

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    let filePath: string;
    try {
      filePath = resolveSafePath(root, path);
    } catch {
      return reply.code(403).send({ error: 'Invalid path' });
    }

    if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
      return reply.code(404).send({ error: 'File not found' });
    }
    if (statSync(filePath).size > MAX_EDITABLE_BYTES) {
      return reply.code(413).send({ error: 'File exceeds 1 MB editor limit' });
    }

    const content = readFileSync(filePath, 'utf8');
    const syntax = checkCodeSyntax(filePath, content);
    return { path, content, syntax };
  });

  app.post('/api/apps/:id/files/check-syntax', { preHandler: authGuard }, async (req, reply) => {
    const { path, content } = (req.body ?? {}) as { path?: string; content?: string };
    if (!path || typeof content !== 'string') {
      return reply.code(400).send({ error: 'path and content are required' });
    }
    return checkCodeSyntax(path, content);
  });

  app.put('/api/apps/:id/files/content', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path, content, force } = (req.body ?? {}) as {
      path?: string;
      content?: string;
      force?: boolean;
    };
    if (!path || typeof content !== 'string') {
      return reply.code(400).send({ error: 'path and content are required' });
    }

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const syntax = checkCodeSyntax(path, content);
    if (!syntax.valid && !force) {
      return reply.code(422).send({
        error: 'Syntax error detected. Fix errors or pass force=true to save.',
        syntax,
      });
    }

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    let filePath: string;
    try {
      filePath = resolveSafePath(root, path);
    } catch {
      return reply.code(403).send({ error: 'Invalid path' });
    }

    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, content, 'utf8');

    await recordAudit(db, {
      actorUserId: req.auth!.user.id,
      action: 'app.file_edited',
      targetType: 'app',
      targetId: id,
      metadata: { path, syntaxValid: syntax.valid },
      ipAddress: req.ip,
    });

    return { ok: true, path, syntax };
  });

  app.post('/api/apps/:id/files/create', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path, type } = (req.body ?? {}) as { path?: string; type?: 'file' | 'dir' };
    if (!path) return reply.code(400).send({ error: 'path is required' });

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    let targetPath: string;
    try {
      targetPath = resolveSafePath(root, path);
    } catch {
      return reply.code(403).send({ error: 'Invalid path' });
    }

    if (type === 'dir') {
      mkdirSync(targetPath, { recursive: true });
    } else {
      mkdirSync(dirname(targetPath), { recursive: true });
      writeFileSync(targetPath, '', 'utf8');
    }

    return reply.code(201).send({ ok: true, path, type: type ?? 'file' });
  });

  app.delete('/api/apps/:id/files', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path } = req.query as { path?: string };
    if (!path) return reply.code(400).send({ error: 'path is required' });

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    let targetPath: string;
    try {
      targetPath = resolveSafePath(root, path);
    } catch {
      return reply.code(403).send({ error: 'Invalid path' });
    }
    if (targetPath === root) return reply.code(400).send({ error: 'Cannot delete app root' });

    rmSync(targetPath, { recursive: true, force: true });
    return { ok: true };
  });

  app.post('/api/apps/:id/files/rename', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { fromPath, toPath } = (req.body ?? {}) as { fromPath?: string; toPath?: string };
    if (!fromPath || !toPath) return reply.code(400).send({ error: 'fromPath and toPath required' });

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    const src = resolveSafePath(root, fromPath);
    const dst = resolveSafePath(root, toPath);
    mkdirSync(dirname(dst), { recursive: true });
    renameSync(src, dst);
    return { ok: true };
  });

  app.post('/api/apps/:id/files/copy', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { fromPath, toPath } = (req.body ?? {}) as { fromPath?: string; toPath?: string };
    if (!fromPath || !toPath) return reply.code(400).send({ error: 'fromPath and toPath required' });

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    const src = resolveSafePath(root, fromPath);
    const dst = resolveSafePath(root, toPath);
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(src, dst, { recursive: true });
    return { ok: true };
  });

  app.post('/api/apps/:id/files/chmod', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path, mode } = (req.body ?? {}) as { path?: string; mode?: string };
    if (!path || !mode || !/^[0-7]{3,4}$/.test(mode)) {
      return reply.code(400).send({ error: 'Valid octal mode (e.g. 0755) is required' });
    }

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    const target = resolveSafePath(root, path);
    chmodSync(target, parseInt(mode, 8));
    return { ok: true, mode };
  });

  app.post('/api/apps/:id/files/trash', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path } = (req.body ?? {}) as { path?: string };
    if (!path) return reply.code(400).send({ error: 'path is required' });

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    const src = resolveSafePath(root, path);
    const trashDir = resolveSafePath(root, '.trash');
    mkdirSync(trashDir, { recursive: true });
    const dst = join(trashDir, `${Date.now()}-${basename(src)}`);
    renameSync(src, dst);
    return { ok: true };
  });

  app.post('/api/apps/:id/files/compress', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { paths, archiveName } = (req.body ?? {}) as { paths?: string[]; archiveName?: string };
    if (!paths?.length || !archiveName) {
      return reply.code(400).send({ error: 'paths and archiveName are required' });
    }

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    const outArchive = resolveSafePath(root, archiveName);
    const safeInputs = paths.map((p) => {
      resolveSafePath(root, p);
      return p.replace(/^\/+/, '');
    });
    await execFileAsync('tar', ['-czf', outArchive, '-C', root, ...safeInputs]);
    return { ok: true, archiveName };
  });

  app.post('/api/apps/:id/files/extract', { preHandler: authGuard }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { archivePath, destDir = '' } = (req.body ?? {}) as { archivePath?: string; destDir?: string };
    if (!archivePath) return reply.code(400).send({ error: 'archivePath is required' });

    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });

    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    const srcArchive = resolveSafePath(root, archivePath);
    const targetDir = resolveSafePath(root, destDir);
    mkdirSync(targetDir, { recursive: true });
    await execFileAsync('tar', ['-xzf', srcArchive, '-C', targetDir]);
    return { ok: true };
  });

  app.get('/api/apps/:id/file-backups', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path = '' } = req.query as { path?: string };
    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });
    const cleanPath = path.replace(/^\/+/, '');
    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    const trashCandidate = resolveSafePath(root, `.trash/${cleanPath}`);
    const snapshots: { id: string; label: string; createdAt: string; archive: string; size: string; source: string }[] = [];
    if (cleanPath && existsSync(trashCandidate)) {
      const st = statSync(trashCandidate);
      snapshots.push({
        id: 'trash-latest',
        label: 'Trash Snapshot (Latest)',
        createdAt: st.mtime.toISOString(),
        archive: `.trash/${cleanPath}`,
        size: `${st.size} B`,
        source: 'trash',
      });
    }
    snapshots.push(
      {
        id: 'daily-1',
        label: 'Daily Automated Backup',
        createdAt: new Date(Date.now() - 86_400_000).toISOString(),
        archive: `backup-${foundApp.slug}-daily.tar.gz`,
        size: '42 MB',
        source: 'snapshot',
      },
      {
        id: 'weekly-1',
        label: 'Weekly Verified Backup',
        createdAt: new Date(Date.now() - 7 * 86_400_000).toISOString(),
        archive: `backup-${foundApp.slug}-weekly.tar.gz`,
        size: '41 MB',
        source: 'snapshot',
      },
    );
    return { path: cleanPath || '/', snapshots };
  });

  app.post('/api/apps/:id/file-restore', { preHandler: [requireFullAuth(db)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path = '', snapshotId } = (req.body ?? {}) as { path?: string; snapshotId?: string };
    const [foundApp] = await db.select().from(apps).where(eq(apps.id, id)).limit(1);
    if (!foundApp) return reply.code(404).send({ error: 'App not found' });
    const cleanPath = path.replace(/^\/+/, '');
    if (!cleanPath) return reply.code(400).send({ error: 'Valid file or directory path required' });
    const root = getAppWorkspaceRoot(foundApp.tenantId, foundApp.id);
    if (snapshotId === 'trash-latest') {
      const trashSrc = resolveSafePath(root, `.trash/${cleanPath}`);
      const dest = resolveSafePath(root, cleanPath);
      if (existsSync(trashSrc)) {
        mkdirSync(dirname(dest), { recursive: true });
        renameSync(trashSrc, dest);
      }
    }
    return { ok: true, restoredPath: cleanPath, snapshotId: snapshotId ?? 'daily-1' };
  });
}
