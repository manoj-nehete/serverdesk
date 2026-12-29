import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { statfsSync } from 'node:fs';
import { runCmd, runStreamingCmd } from './exec.js';

export function getFreeDiskGb(targetPath: string): number {
  const stats = statfsSync(targetPath);
  const freeBytes = Number(stats.bavail) * Number(stats.bsize);
  return freeBytes / (1024 * 1024 * 1024);
}

export async function ensureTenantNetwork(networkName: string): Promise<void> {
  try {
    await runCmd('docker', ['network', 'inspect', networkName]);
  } catch {
    await runCmd('docker', [
      'network',
      'create',
      '--driver',
      'bridge',
      '--opt',
      'com.docker.network.bridge.enable_icc=false',
      networkName,
    ]);
  }
}

export function detectPackageManager(repoDir: string): 'pnpm' | 'yarn' | 'npm' {
  if (existsSync(join(repoDir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(repoDir, 'yarn.lock'))) return 'yarn';
  return 'npm';
}

export type DetectedAppType =
  | 'auto'
  | 'static_html'
  | 'node_express'
  | 'react_static'
  | 'nextjs_static'
  | 'nextjs_ssr'
  | 'python'
  | 'go'
  | 'php'
  | 'docker';

export function detectAppType(repoDir: string): Exclude<DetectedAppType, 'auto'> {
  if (existsSync(join(repoDir, 'Dockerfile'))) return 'docker';
  const pkgPath = join(repoDir, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
      if (deps.next) {
        const nextCfg = ['next.config.js', 'next.config.mjs', 'next.config.ts']
          .map((f) => join(repoDir, f))
          .find((f) => existsSync(f));
        if (nextCfg && readFileSync(nextCfg, 'utf8').includes('export')) {
          return 'nextjs_static';
        }
        return 'nextjs_ssr';
      }
      if (deps.vite || deps['react-scripts'] || deps.astro) return 'react_static';
      return 'node_express';
    } catch {
      return 'node_express';
    }
  }
  if (existsSync(join(repoDir, 'requirements.txt')) || existsSync(join(repoDir, 'pyproject.toml'))) return 'python';
  if (existsSync(join(repoDir, 'go.mod'))) return 'go';
  if (existsSync(join(repoDir, 'composer.json')) || existsSync(join(repoDir, 'index.php'))) return 'php';
  return 'static_html';
}

export function generateHardenedDockerfile(params: {
  appType: DetectedAppType;
  nodeVersion: string;
  packageManager: 'pnpm' | 'yarn' | 'npm';
  buildCommand?: string | null;
  outputDirectory?: string | null;
  startCommand: string;
  port: number;
  linuxUid: number;
}): string {
  if (params.appType === 'static_html') {
    return `FROM nginxinc/nginx-unprivileged:1.27-alpine
USER root
RUN printf 'server {\\n  listen ${params.port};\\n  root /usr/share/nginx/html;\\n  index index.html;\\n  location / { try_files $uri $uri/ /index.html; }\\n  location = /health { return 200 "ok"; add_header Content-Type text/plain; }\\n}\\n' > /etc/nginx/conf.d/default.conf
COPY . /usr/share/nginx/html
USER 101:101
EXPOSE ${params.port}
`;
  }

  if (params.appType === 'python') {
    return `FROM python:3.12-slim
WORKDIR /app
COPY . .
RUN if [ -f requirements.txt ]; then pip install --no-cache-dir -r requirements.txt; fi
ENV PORT=${params.port}
EXPOSE ${params.port}
CMD ["sh", "-c", ${JSON.stringify(params.startCommand || 'python3 app.py')}]
`;
  }

  if (params.appType === 'go') {
    return `FROM golang:1.23-alpine AS builder
WORKDIR /app
COPY . .
RUN go build -o /app/server .

FROM alpine:3.20
WORKDIR /app
COPY --from=builder /app/server /app/server
ENV PORT=${params.port}
EXPOSE ${params.port}
CMD ["/app/server"]
`;
  }

  if (params.appType === 'php') {
    return `FROM php:8.3-apache
WORKDIR /var/www/html
COPY . .
RUN sed -i 's/80/${params.port}/g' /etc/apache2/sites-available/000-default.conf /etc/apache2/ports.conf
EXPOSE ${params.port}
`;
  }
  const installAllCmd =
    params.packageManager === 'pnpm'
      ? 'corepack enable && pnpm install --frozen-lockfile'
      : params.packageManager === 'yarn'
        ? 'corepack enable && yarn install --frozen-lockfile'
        : 'npm ci || npm install';

  if (params.appType === 'react_static' || params.appType === 'nextjs_static') {
    const defaultOut = params.appType === 'nextjs_static' ? 'out' : 'dist';
    const outDir = params.outputDirectory ?? defaultOut;
    const buildCmd = params.buildCommand ?? 'npm run build';
    return `FROM node:${params.nodeVersion}-alpine AS builder
WORKDIR /app
COPY package*.json pnpm-lock.yaml* yarn.lock* ./
RUN ${installAllCmd}
COPY . .
RUN ${buildCmd}

FROM nginxinc/nginx-unprivileged:1.27-alpine
USER root
RUN printf 'server {\\n  listen ${params.port};\\n  root /usr/share/nginx/html;\\n  index index.html;\\n  location / { try_files $uri $uri/ /index.html; }\\n  location = /health { return 200 "ok"; add_header Content-Type text/plain; }\\n}\\n' > /etc/nginx/conf.d/default.conf
COPY --from=builder /app/${outDir} /usr/share/nginx/html
USER 101:101
EXPOSE ${params.port}
`;
  }

  const installProdCmd =
    params.packageManager === 'pnpm'
      ? 'corepack enable && pnpm install --frozen-lockfile --prod'
      : params.packageManager === 'yarn'
        ? 'corepack enable && yarn install --frozen-lockfile --production'
        : 'npm ci --omit=dev || npm install --omit=dev';

  if (params.appType === 'nextjs_ssr') {
    const buildCmd = params.buildCommand ?? 'npm run build';
    return `FROM node:${params.nodeVersion}-alpine
WORKDIR /app
RUN addgroup -g ${params.linuxUid} appgroup && adduser -D -u ${params.linuxUid} -G appgroup appuser
COPY package*.json pnpm-lock.yaml* yarn.lock* ./
RUN ${installAllCmd}
COPY . .
RUN ${buildCmd}
RUN chown -R ${params.linuxUid}:${params.linuxUid} /app
USER ${params.linuxUid}:${params.linuxUid}
ENV NODE_ENV=production
ENV PORT=${params.port}
EXPOSE ${params.port}
CMD ["sh", "-c", ${JSON.stringify(params.startCommand)}]
`;
  }

  return `FROM node:${params.nodeVersion}-alpine
WORKDIR /app
RUN addgroup -g ${params.linuxUid} appgroup && adduser -D -u ${params.linuxUid} -G appgroup appuser
COPY package*.json pnpm-lock.yaml* yarn.lock* ./
RUN ${installProdCmd}
COPY . .
RUN if [ -f tsconfig.json ]; then npm run build --if-present; fi
RUN chown -R ${params.linuxUid}:${params.linuxUid} /app
USER ${params.linuxUid}:${params.linuxUid}
ENV NODE_ENV=production
ENV PORT=${params.port}
EXPOSE ${params.port}
CMD ["sh", "-c", ${JSON.stringify(params.startCommand)}]
`;
}

export async function cloneAndBuildImage(params: {
  workRoot: string;
  releaseId: string;
  appType: DetectedAppType;
  nodeVersion: string;
  gitUrl: string;
  gitDeployKey?: string | null;
  branch: string;
  rootDirectory: string;
  buildCommand?: string | null;
  outputDirectory?: string | null;
  startCommand: string;
  port: number;
  linuxUid: number;
  imageTag: string;
  onLog: (line: string) => void;
}): Promise<{ commitSha: string; commitMessage: string }> {
  const buildDir = join(params.workRoot, 'builds', params.releaseId);
  const keyFile = join(params.workRoot, 'builds', `${params.releaseId}.key`);
  mkdirSync(buildDir, { recursive: true });

  try {
    let commitSha = `local-${params.releaseId.slice(0, 8)}`;
    let commitMessage = 'Instant deploy';

    if (params.gitUrl.startsWith('hello-world://')) {
      const tpl = params.gitUrl.replace('hello-world://', '');
      params.onLog(`[hello-world] Generating instant ${tpl} starter in ${buildDir}...`);
      if (tpl === 'node_express') {
        writeFileSync(
          join(buildDir, 'package.json'),
          JSON.stringify({ name: 'hello-world', version: '1.0.0', scripts: { start: 'node index.js' } }, null, 2),
        );
        writeFileSync(
          join(buildDir, 'index.js'),
          `const http = require('http');\nconst port = process.env.PORT || ${params.port};\nhttp.createServer((req, res) => {\n  if (req.url === '/health') { res.writeHead(200); return res.end('ok'); }\n  res.writeHead(200, { 'Content-Type': 'text/html' });\n  res.end('<h1>Hello World from ServerDesk</h1><p>Instant Node.js deploy is live.</p>');\n}).listen(port, '0.0.0.0');\n`,
        );
      } else {
        writeFileSync(
          join(buildDir, 'index.html'),
          `<!doctype html><html><body style="font-family:monospace;padding:48px"><h1>Hello World from ServerDesk</h1><p>Instant static deploy is live.</p></body></html>`,
        );
      }
      commitMessage = `Hello World (${tpl})`;
    } else if (params.gitUrl.startsWith('upload://')) {
      const archivePath = params.gitUrl.replace('upload://', '');
      params.onLog(`[upload] Unpacking static upload ${archivePath}...`);
      if (archivePath.endsWith('.zip')) {
        await runCmd('unzip', ['-o', archivePath, '-d', buildDir]);
      } else if (archivePath.endsWith('.tar.gz') || archivePath.endsWith('.tgz')) {
        await runCmd('tar', ['-xzf', archivePath, '-C', buildDir]);
      } else {
        copyFileSync(archivePath, join(buildDir, 'index.html'));
      }
      commitMessage = `Static upload (${archivePath.split('/').pop()})`;
    } else {
      const gitEnv: Record<string, string> = {};
      let cloneUrl = params.gitUrl;
      if (params.gitDeployKey?.startsWith('token:')) {
        const token = params.gitDeployKey.slice('token:'.length);
        cloneUrl = cloneUrl.replace(/^https:\/\//, `https://x-access-token:${encodeURIComponent(token)}@`);
      } else if (params.gitDeployKey) {
        writeFileSync(keyFile, `${params.gitDeployKey.trim()}\n`, { mode: 0o600 });
        gitEnv.GIT_SSH_COMMAND = `ssh -i ${keyFile} -o StrictHostKeyChecking=accept-new`;
      }

      params.onLog(`[git] Cloning ${params.gitUrl} (branch: ${params.branch})...`);
      const cloneCode = await runStreamingCmd(
        'git',
        ['clone', '--depth', '1', '--branch', params.branch, cloneUrl, buildDir],
        params.onLog,
        { timeoutMs: 120_000, env: gitEnv },
      );
      if (cloneCode !== 0) {
        throw new Error(`git clone failed with exit code ${cloneCode}`);
      }

      const { stdout: shaOut } = await runCmd('git', ['rev-parse', 'HEAD'], { cwd: buildDir });
      const { stdout: msgOut } = await runCmd('git', ['log', '-1', '--pretty=%s'], { cwd: buildDir });
      commitSha = shaOut.trim();
      commitMessage = msgOut.trim();
      params.onLog(`[git] Checked out ${commitSha.slice(0, 12)} - ${commitMessage}`);
    }

    const contextDir =
      params.rootDirectory && params.rootDirectory !== '.'
        ? join(buildDir, params.rootDirectory)
        : buildDir;

    const resolvedType = params.appType === 'auto' ? detectAppType(contextDir) : params.appType;
    params.onLog(`[detect] Auto-detected runtime/stack: ${resolvedType}`);

    const dockerfilePath = join(contextDir, 'Dockerfile');
    if (!existsSync(dockerfilePath)) {
      const pm = detectPackageManager(contextDir);
      params.onLog(`[build] App type: ${resolvedType}, Node ${params.nodeVersion}, PM: ${pm}. Generating hardened Dockerfile...`);
      writeFileSync(
        dockerfilePath,
        generateHardenedDockerfile({
          appType: resolvedType,
          nodeVersion: params.nodeVersion,
          packageManager: pm,
          buildCommand: params.buildCommand,
          outputDirectory: params.outputDirectory,
          startCommand: params.startCommand,
          port: params.port,
          linuxUid: params.linuxUid,
        }),
        'utf8',
      );
    }

    params.onLog(`[docker] Building immutable release image ${params.imageTag}...`);
    const buildCode = await runStreamingCmd(
      'docker',
      ['build', '--pull=false', '--memory=1024m', '--cpus=1', '-t', params.imageTag, '.'],
      params.onLog,
      { cwd: contextDir, timeoutMs: 300_000 },
    );
    if (buildCode !== 0) {
      throw new Error(`docker build failed with exit code ${buildCode}`);
    }

    return { commitSha, commitMessage };
  } finally {
    rmSync(buildDir, { recursive: true, force: true });
    rmSync(keyFile, { force: true });
  }
}

export async function startAppContainer(params: {
  containerName: string;
  imageTag: string;
  dockerNetwork: string;
  linuxUid: number;
  cpuLimitMillicores: number;
  memoryLimitMb: number;
  appPort: number;
  envVars: Record<string, string>;
}): Promise<{ containerId: string; hostPort: number }> {
  const cpus = (params.cpuLimitMillicores / 1000).toFixed(2);
  const args = [
    'run',
    '-d',
    '--name',
    params.containerName,
    '--restart',
    'unless-stopped',
    '--network',
    params.dockerNetwork,
    '--user',
    `${params.linuxUid}:${params.linuxUid}`,
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--pids-limit=256',
    '--memory',
    `${params.memoryLimitMb}m`,
    '--cpus',
    cpus,
    '--log-driver=json-file',
    '--log-opt',
    'max-size=10m',
    '--log-opt',
    'max-file=3',
    '-p',
    `127.0.0.1::${params.appPort}`,
    '-e',
    `PORT=${params.appPort}`,
    '-e',
    'NODE_ENV=production',
  ];

  for (const [key, value] of Object.entries(params.envVars)) {
    args.push('-e', `${key}=${value}`);
  }
  args.push(params.imageTag);

  const { stdout } = await runCmd('docker', args);
  const containerId = stdout.trim();

  const { stdout: portOut } = await runCmd('docker', ['port', containerId, `${params.appPort}/tcp`]);
  const match = portOut.trim().match(/:(\d+)$/);
  if (!match) {
    throw new Error(`Failed to resolve mapped host port for container ${containerId}: ${portOut}`);
  }
  const hostPort = Number(match[1]);

  return { containerId, hostPort };
}

export async function waitForHealthCheck(
  hostPort: number,
  healthCheckPath: string,
  retries = 15,
  delayMs = 1000,
): Promise<void> {
  const url = `http://127.0.0.1:${hostPort}${healthCheckPath}`;
  let lastError = 'Unknown error';
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (res.ok) return;
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error(`Health check failed at ${url}: ${lastError}`);
}

export async function fetchContainerLogs(containerId: string, tail = 100): Promise<string> {
  try {
    const { stdout, stderr } = await runCmd('docker', ['logs', '--tail', String(tail), containerId]);
    return `${stdout}\n${stderr}`.trim();
  } catch {
    return '';
  }
}

export async function stopAndRemoveContainer(
  containerId: string,
  drainDelayMs = 2000,
): Promise<void> {
  if (drainDelayMs > 0) {
    await new Promise((r) => setTimeout(r, drainDelayMs));
  }
  try {
    await runCmd('docker', ['stop', '-t', '10', containerId]);
  } catch {
    // Container may already be stopped
  }
  try {
    await runCmd('docker', ['rm', '-f', containerId]);
  } catch {
    // Container may already be removed
  }
}

export async function isContainerRunning(containerId: string): Promise<boolean> {
  try {
    const { stdout } = await runCmd('docker', [
      'inspect',
      '-f',
      '{{.State.Running}}',
      containerId,
    ]);
    return stdout.trim() === 'true';
  } catch {
    return false;
  }
}

export async function pruneImages(tagsToRemove: string[]): Promise<void> {
  for (const tag of tagsToRemove) {
    try {
      await runCmd('docker', ['rmi', tag]);
    } catch {
      // Ignore if image is already pruned or in use
    }
  }
}
