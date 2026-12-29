import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarSeriesChart, TimeSeriesChart } from './TelemetryCharts.tsx';
import { FileManager } from './FileManager.tsx';
import { CodeEditorTab } from './CodeEditorTab.tsx';
import { TotpQrCode } from './TotpQrCode.tsx';
import { DatabaseManager } from './DatabaseManager.tsx';
import { DemoPlatformHub } from './PlatformHub.tsx';
import { DemoFileRestoration } from './FileRestoration.tsx';
import { DemoBackupHub } from './BackupHub.tsx';
import { DemoEnterpriseHub } from './EnterpriseHub.tsx';
import { DemoPackagesHub } from './PackagesHub.tsx';
import { DemoEmailSuiteHub } from './EmailSuiteHub.tsx';

type Section = 'overview' | 'projects' | 'apps' | 'services' | 'registries' | 'observability' | 'files' | 'file-restore' | 'databases' | 'storages' | 'backups' | 'backup-s3' | 'backup-audit' | 'ssl' | 'tunnels' | 'tenants' | 'pkg-add' | 'pkg-delete' | 'pkg-edit' | 'pkg-features' | 'infra' | 'mail' | 'mail-deliverability' | 'mail-routing' | 'mail-filters' | 'mail-import' | 'security' | 'enterprise-sec' | 'notifications' | 'server-info' | 'server-status' | 'terminal' | 'ops' | 'profile' | 'wizard';
type RoleView = 'owner' | 'reseller' | 'customer';
type Theme = 'light' | 'dark';

interface SearchEntry {
  id: string;
  label: string;
  detail: string;
  category: 'APP' | 'ACCOUNT' | 'SETTING' | 'MAIL' | 'INFRA' | 'OPS' | 'SECURITY';
  keywords: string;
  action: () => void;
}

const TELEMETRY_BY_ROLE: Record<
  RoleView,
  {
    cpuLabel: string;
    cpuQuota: number;
    computeSeries: { label: string; value: number; secondary: number }[];
    trafficSeries: { label: string; value: number; status?: 'ok' | 'err' }[];
    kpis: { label: string; value: string; sub: string }[];
    stats: { label: string; value: string }[];
  }
> = {
  owner: {
    cpuLabel: 'HOST_CPU_% // RAM_%',
    cpuQuota: 85,
    computeSeries: [
      { label: '00:00', value: 24, secondary: 41 },
      { label: '04:00', value: 19, secondary: 40 },
      { label: '08:00', value: 38, secondary: 46 },
      { label: '12:00', value: 54, secondary: 52 },
      { label: '16:00', value: 49, secondary: 55 },
      { label: '20:00', value: 62, secondary: 58 },
      { label: 'NOW', value: 44, secondary: 53 },
    ],
    trafficSeries: [
      { label: '00h', value: 1420, status: 'ok' },
      { label: '04h', value: 980, status: 'ok' },
      { label: '08h', value: 3110, status: 'ok' },
      { label: '12h', value: 4890, status: 'ok' },
      { label: '16h', value: 4210, status: 'err' },
      { label: '20h', value: 5340, status: 'ok' },
      { label: 'NOW', value: 3920, status: 'ok' },
    ],
    kpis: [
      { label: 'ACTIVE CONTAINERS', value: '14 / 16', sub: '2 STOPPED // 0 ORPHANS' },
      { label: 'HOST RAM USAGE', value: '8.4 / 16 GB', sub: '52.5% ALLOCATED' },
      { label: 'CADDY TLS CERTS', value: '100% VALID', sub: 'LETSENCRYPT AUTO-RENEW' },
      { label: 'VERIFIED BACKUPS', value: '2H AGO', sub: '42 MB // SHA256 OK' },
    ],
    stats: [
      { label: 'Disk Usage', value: '24.8 GB / 160 GB' },
      { label: 'Bandwidth (30d)', value: '184.2 GB / ∞' },
      { label: 'Apps', value: '4 / ∞' },
      { label: 'Custom Domains', value: '6 / ∞' },
      { label: 'Email Accounts', value: '12 / ∞' },
      { label: 'Cron Jobs', value: '3 / ∞' },
    ],
  },
  reseller: {
    cpuLabel: 'POOL_CPU_% // POOL_RAM_%',
    cpuQuota: 90,
    computeSeries: [
      { label: '00:00', value: 18, secondary: 32 },
      { label: '04:00', value: 15, secondary: 32 },
      { label: '08:00', value: 29, secondary: 37 },
      { label: '12:00', value: 46, secondary: 45 },
      { label: '16:00', value: 41, secondary: 44 },
      { label: '20:00', value: 52, secondary: 49 },
      { label: 'NOW', value: 37, secondary: 43 },
    ],
    trafficSeries: [
      { label: '00h', value: 420, status: 'ok' },
      { label: '04h', value: 310, status: 'ok' },
      { label: '08h', value: 1120, status: 'ok' },
      { label: '12h', value: 1840, status: 'ok' },
      { label: '16h', value: 1620, status: 'ok' },
      { label: '20h', value: 2050, status: 'ok' },
      { label: 'NOW', value: 1490, status: 'ok' },
    ],
    kpis: [
      { label: 'POOL TENANTS', value: '8 / 20', sub: 'VM: SD-POOL-CLOUD9' },
      { label: 'POOL RAM QUOTA', value: '3.5 / 8 GB', sub: '43.7% UTILIZED' },
      { label: 'POOL APPS', value: '11 LIVE', sub: '100% HEALTHY' },
      { label: '2FA POLICY', value: 'ENFORCED', sub: 'RESELLER + SUB-ACCOUNTS' },
    ],
    stats: [
      { label: 'Pool Disk', value: '38.4 GB / 100 GB' },
      { label: 'Pool Bandwidth', value: '62.1 GB / 2 TB' },
      { label: 'Tenants', value: '8 / 20' },
      { label: 'Apps', value: '11 / 40' },
      { label: 'Email Accounts', value: '19 / 100' },
      { label: 'Cron Jobs', value: '5 / 25' },
    ],
  },
  customer: {
    cpuLabel: 'APP_CPU_% // APP_RAM_%',
    cpuQuota: 80,
    computeSeries: [
      { label: '00:00', value: 12, secondary: 28 },
      { label: '04:00', value: 10, secondary: 27 },
      { label: '08:00', value: 22, secondary: 34 },
      { label: '12:00', value: 35, secondary: 42 },
      { label: '16:00', value: 28, secondary: 39 },
      { label: '20:00', value: 31, secondary: 41 },
      { label: 'NOW', value: 24, secondary: 36 },
    ],
    trafficSeries: [
      { label: '00h', value: 180, status: 'ok' },
      { label: '04h', value: 120, status: 'ok' },
      { label: '08h', value: 640, status: 'ok' },
      { label: '12h', value: 990, status: 'ok' },
      { label: '16h', value: 870, status: 'ok' },
      { label: '20h', value: 1150, status: 'ok' },
      { label: 'NOW', value: 780, status: 'ok' },
    ],
    kpis: [
      { label: 'MY APPS', value: '2 / 5', sub: 'STOREFRONT + API' },
      { label: 'MEMORY QUOTA', value: '360 / 1024 MB', sub: '35.1% USED' },
      { label: 'CUSTOM DOMAINS', value: '2 VERIFIED', sub: 'STORE.ACME.COM' },
      { label: 'MAILBOXES', value: '2 / 10', sub: 'ACME.COM' },
    ],
    stats: [
      { label: 'Disk Usage', value: '1.42 GB / 5 GB' },
      { label: 'Bandwidth', value: '14.6 GB / 250 GB' },
      { label: 'Apps', value: '2 / 5' },
      { label: 'Domains', value: '2 / 5' },
      { label: 'Mailboxes', value: '2 / 10' },
      { label: 'Autoresponders', value: '1 / 10' },
    ],
  },
};

const MOCK_APPS = [
  {
    id: 'app-1',
    name: 'acme-storefront',
    tenant: 'acme-corp',
    type: 'nextjs_ssr',
    node: '22',
    url: 'store.acme.com',
    branch: 'main',
    commit: 'a84f21c // checkout healthcheck',
    status: 'running',
    cpu: '140m',
    ram: '218 MB',
    logs: `[13:40:01] [git]    cloning github.com/acme/storefront (main)
[13:40:03] [git]    HEAD -> a84f21c9e312
[13:40:04] [build]  type=nextjs_ssr node=22 pm=pnpm
[13:40:31] [docker] built image serverdesk/acme-corp-store:a84f21c
[13:40:34] [run]    container 9f12c8b4e110 listening 127.0.0.1:41922
[13:40:36] [health] GET /health -> 200 OK
[13:40:36] [caddy]  route active -> https://store.acme.com`,
  },
  {
    id: 'app-2',
    name: 'acme-api',
    tenant: 'acme-corp',
    type: 'node_express',
    node: '22',
    url: 'store.acme.com/api',
    branch: 'main',
    commit: '7c19e04 // rate-limit webhooks',
    status: 'running',
    cpu: '90m',
    ram: '142 MB',
    logs: `[12:15:10] [git]    HEAD -> 7c19e04
[12:15:24] [health] GET /health -> 200 OK
[12:15:25] [caddy]  route active -> store.acme.com/api/*`,
  },
  {
    id: 'app-3',
    name: 'northstar-docs',
    tenant: 'northstar',
    type: 'react_static',
    node: '20',
    url: 'docs-northstar.apps.serverdesk.io',
    branch: 'prod',
    commit: '3b01d99 // onboarding guide',
    status: 'running',
    cpu: '12m',
    ram: '24 MB',
    logs: `[11:02:00] [build]  static SPA -> nginxinc/nginx-unprivileged
[11:02:04] [health] GET /health -> 200 OK`,
  },
  {
    id: 'app-4',
    name: 'beta-worker-ui',
    tenant: 'beta-labs',
    type: 'nextjs_static',
    node: '22',
    url: 'ui-beta-labs.apps.serverdesk.io',
    branch: 'staging',
    commit: 'f09a112 // broken env import',
    status: 'failed',
    cpu: '0m',
    ram: '0 MB',
    logs: `[10:44:12] [build]  ERR: Missing NEXT_PUBLIC_API_URL
[10:44:12] [guard]  Candidate discarded; previous release c18e44b still serving.`,
  },
];

const MOCK_TENANTS = [
  { slug: 'acme-corp', email: 'ops@acme.com', uid: 20000, network: 'sd-tenant-acme-corp', apps: 2, ramPct: 68, status: 'active', ownerType: 'direct' as 'direct' | 'reseller', resellerName: null as string | null, kvmPool: 'sd-pool-direct-01' },
  { slug: 'northstar', email: 'admin@northstar.dev', uid: 20001, network: 'sd-tenant-northstar', apps: 1, ramPct: 24, status: 'active', ownerType: 'reseller' as 'direct' | 'reseller', resellerName: 'Cloud9 Agency' as string | null, kvmPool: 'sd-pool-cloud9' },
  { slug: 'beta-labs', email: 'team@betalabs.io', uid: 20002, network: 'sd-tenant-beta-labs', apps: 1, ramPct: 40, status: 'suspended', ownerType: 'reseller' as 'direct' | 'reseller', resellerName: 'Cloud9 Agency' as string | null, kvmPool: 'sd-pool-cloud9' },
];

const MOCK_FILES: Record<string, string> = {
  'src/index.js': `import express from 'express';

const app = express();
const port = process.env.PORT || 3000;

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'acme-api' });
});

app.listen(port, '0.0.0.0', () => {
  console.log(\`Listening on \${port}\`);
});`,
  'package.json': `{
  "name": "acme-api",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node src/index.js"
  },
  "dependencies": {
    "express": "^5.0.0"
  }
}`,
  '.env.example': `PORT=3000\nNODE_ENV=production\n`,
};

function checkDemoSyntax(path: string, code: string): { valid: boolean; error?: string } {
  if (path.endsWith('.json')) {
    try {
      JSON.parse(code);
      return { valid: true };
    } catch (err) {
      return { valid: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
    }
  }
  if (/\.(js|mjs|cjs)$/.test(path)) {
    try {
      // Strip ESM import/export lines for quick browser-side JS syntax check
      const stripped = code
        .split('\n')
        .map((line) => (/^\s*(import|export)\b/.test(line) ? `// ${line}` : line))
        .join('\n');
      new Function(stripped);
      return { valid: true };
    } catch (err) {
      return { valid: false, error: err instanceof Error ? err.message : 'Syntax error' };
    }
  }
  return { valid: true };
}

function generateRandomPassword(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_';
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const editorFilePath = params.get('editor') === '1' ? params.get('path') : null;
  if (editorFilePath) {
    return <CodeEditorTab filePath={editorFilePath} />;
  }
  const fmNewTabAppId = params.get('fileManager') === '1' ? params.get('appId') : null;
  if (fmNewTabAppId) {
    const savedTheme = localStorage.getItem('sd_demo_theme') === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    return (
      <div style={{ padding: 16, minHeight: '100vh', background: 'var(--bg)' }}>
        <FileManager apps={MOCK_APPS} initialAppId={fmNewTabAppId} standalone />
      </div>
    );
  }

  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('sd_demo_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [section, setSection] = useState<Section>('overview');
  const [loggedOut, setLoggedOut] = useState<'none' | 'login' | '2fa'>('none');
  const [bellOpen, setBellOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [roleView, setRoleView] = useState<RoleView>('owner');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('sd_demo_open_groups');
      if (saved) return JSON.parse(saved) as Record<string, boolean>;
    } catch {
      // ignore
    }
    return {
      apps: false,
      files: false,
      databases: false,
      backups: false,
      ssl: false,
      infraGroup: false,
      observabilityGroup: false,
      accounts: false,
      packages: false,
      email: false,
      security: false,
      system: false,
    };
  });
  useEffect(() => {
    try {
      localStorage.setItem('sd_demo_open_groups', JSON.stringify(openGroups));
    } catch {
      // ignore
    }
  }, [openGroups]);
  const [selectedApp, setSelectedApp] = useState(MOCK_APPS[0]);
  const [wizardStep, setWizardStep] = useState(1);
  const [demoApps, setDemoApps] = useState(MOCK_APPS);
  const [showDeployForm, setShowDeployForm] = useState(false);
  const [deployForm, setDeployForm] = useState({
    tenant: 'acme-corp',
    name: '',
    deploySource: 'git_public' as 'static_upload' | 'git_private' | 'git_public' | 'hello_world',
    node: '22',
    gitUrl: 'https://github.com/acme/my-app',
    gitPrivateAuth: 'token' as 'token' | 'ssh',
    gitAccessToken: '',
    gitDeployKey: '',
    uploadFileName: '',
    helloWorldTemplate: 'static' as 'static' | 'node_express',
    branch: 'main',
    startCommand: 'npm start',
    port: 3000,
  });
  const [demoRedirects, setDemoRedirects] = useState([
    { id: 'r-1', source: '/old-shop', target: 'https://store.acme.com/catalog', code: 301 },
    { id: 'r-2', source: '/docs', target: 'https://docs-northstar.apps.serverdesk.io', code: 302 },
  ]);
  const [redirectForm, setRedirectForm] = useState({ source: '', target: 'https://', code: 301 });
  const [demoCrons, setDemoCrons] = useState([
    { id: 'c-1', schedule: '0 2 * * *', command: 'npm run cleanup-sessions', status: 'OK' },
    { id: 'c-2', schedule: '*/15 * * * *', command: 'node scripts/sync-inventory.js', status: 'OK' },
  ]);
  const [cronForm, setCronForm] = useState({ schedule: '0 * * * *', command: '' });

  const [demoTenants, setDemoTenants] = useState(MOCK_TENANTS);
  const [tenantForm, setTenantForm] = useState({ slug: '', email: '', ramPct: 25, ownerReseller: 'direct' });
  const [showCreateResellerForm, setShowCreateResellerForm] = useState(false);
  const [newResellerForm, setNewResellerForm] = useState({ company: '', email: '', pool: 'sd-pool-cloud9', maxTenants: 20 });
  const [userMgmtFilter, setUserMgmtFilter] = useState<'all' | 'resellers' | 'reseller_users' | 'direct_users' | 'kvm'>('all');
  const [userMgmtSearch, setUserMgmtSearch] = useState('');
  const [selectedResellerFilter, setSelectedResellerFilter] = useState<string | null>(null);
  const [demoResellers, setDemoResellers] = useState([
    { id: 'res-1', company: 'Cloud9 Agency', email: 'ops@cloud9.agency', pool: 'sd-pool-cloud9', maxTenants: 20, status: 'active' },
    { id: 'res-2', company: 'PixelHost Studio', email: 'admin@pixelhost.io', pool: 'sd-pool-direct-01', maxTenants: 10, status: 'active' },
  ]);

  const [demoHosts, setDemoHosts] = useState([
    { id: 'h-1', name: 'fsn1-dedi-01', specs: '32C / 128G / 2TB', status: 'ONLINE' },
  ]);
  const [hostForm, setHostForm] = useState({ name: '', specs: '16C / 64G / 1TB' });
  const [demoPools, setDemoPools] = useState([
    { id: 'p-1', name: 'sd-pool-direct-01', type: 'DIRECT', owner: 'SERVERDESK', status: 'READY' },
    { id: 'p-2', name: 'sd-pool-cloud9', type: 'RESELLER', owner: 'CLOUD9 (2FA)', status: 'READY' },
  ]);
  const [poolForm, setPoolForm] = useState({ name: '', type: 'RESELLER', owner: '' });

  const [demoMailboxes, setDemoMailboxes] = useState([
    { id: 'm-1', email: 'hello@acme.com', domain: 'acme.com', quota: '2048 MB', dns: 'MX/SPF/DKIM OK', status: 'ACTIVE' },
    { id: 'm-2', email: 'support@acme.com', domain: 'acme.com', quota: '1024 MB', dns: 'MX/SPF/DKIM OK', status: 'ACTIVE' },
  ]);
  const [mailboxForm, setMailboxForm] = useState({ local: '', domain: 'acme.com', password: '', quota: '1024 MB' });
  const [pwGenModal, setPwGenModal] = useState<{ open: boolean; password: string; copied: boolean; consent: boolean }>({
    open: false,
    password: '',
    copied: false,
    consent: false,
  });
  const [demoAutoresponders, setDemoAutoresponders] = useState([
    { id: 'ar-1', mailbox: 'support@acme.com', subject: 'We received your ticket', status: 'ENABLED' },
  ]);
  const [arForm, setArForm] = useState({ mailbox: 'hello@acme.com', subject: '' });

  const [demoTokens, setDemoTokens] = useState([
    { id: 't-1', name: 'github-actions-ci', prefix: 'sd_pat_9f2a', scopes: 'deploy, read', expires: '90d' },
    { id: 't-2', name: 'backup-sync', prefix: 'sd_pat_3c11', scopes: 'read', expires: '30d' },
  ]);
  const [tokenForm, setTokenForm] = useState({ name: '', scopes: 'deploy, read', expires: '90d' });
  const [demoIpRules, setDemoIpRules] = useState([
    { id: 'ip-1', cidr: '185.220.101.0/24', action: 'DENY', note: 'Brute-force scanner' },
  ]);
  const [ipForm, setIpForm] = useState({ cidr: '', note: '' });

  const [demoBackups, setDemoBackups] = useState([
    { id: 'b-1', archive: 'serverdesk-panel-8a4f12.tar.gz', scope: 'PANEL', size: '42 MB', status: 'VERIFIED' },
    { id: 'b-2', archive: 'serverdesk-app-19b2c1.tar.gz', scope: 'APP', size: '18 MB', status: 'VERIFIED' },
  ]);
  const [dnsQuery, setDnsQuery] = useState('store.acme.com');
  const [demoToast, setDemoToast] = useState<string | null>(null);
  const [demoProfile, setDemoProfile] = useState({
    firstName: 'Alex',
    lastName: 'Mercer',
    email: 'owner@serverdesk.io',
    mobileNo: '+1 555 019 2834',
    address: '420 Market Street',
    postalCode: '94105',
    country: 'United States',
    language: 'English (US)',
  });
  const [demo2faEnabled, setDemo2faEnabled] = useState(true);
  const [demo2faCodes, setDemo2faCodes] = useState<string[] | null>(null);
  const [demoProfileMsg, setDemoProfileMsg] = useState<string | null>(null);
  const [demoSslDomains, setDemoSslDomains] = useState([
    { domain: 'store.acme.com', app: 'acme-storefront', challenge: 'HTTP-01', forceHttps: true, status: 'ACTIVE', expires: '88 days' },
    { domain: 'docs-northstar.apps.serverdesk.io', app: 'northstar-docs', challenge: 'DNS-01', forceHttps: true, status: 'ACTIVE', expires: '84 days' },
    { domain: 'staging.acme.com', app: 'acme-api', challenge: 'HTTP-01', forceHttps: false, status: 'PENDING', expires: '-' },
  ]);
  const [sslIssueDomain, setSslIssueDomain] = useState('staging.acme.com');
  const [sslChallenge, setSslChallenge] = useState<'HTTP-01' | 'DNS-01'>('HTTP-01');
  const [sslForceHttps, setSslForceHttps] = useState(true);
  const [sslMsg, setSslMsg] = useState<string | null>(null);
  const [demoFiles, setDemoFiles] = useState<Record<string, string>>(MOCK_FILES);
  const [activeFilePath, setActiveFilePath] = useState('src/index.js');
  const [fileCode, setFileCode] = useState(MOCK_FILES['src/index.js']);
  const [fileSaveMsg, setFileSaveMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchIdx, setSearchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('sd_demo_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (
        e.key === '/' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName ?? '')
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const searchIndex = useMemo<SearchEntry[]>(() => {
    const entries: SearchEntry[] = [
      { id: 'set-overview', label: 'Overview & Telemetry', detail: 'CPU, RAM, HTTP throughput, quota stats', category: 'SETTING', keywords: 'overview dashboard graphs metrics telemetry stats', action: () => setSection('overview') },
      { id: 'set-apps', label: 'Deploy Apps, Redirects & Cron', detail: 'Express, React, Next.js, SSL, 301/302, Cron', category: 'SETTING', keywords: 'apps deploy git domain ssl caddy redirects cron', action: () => setSection('apps') },
      { id: 'set-files', label: 'File Manager & Code Editor', detail: 'Real-time file editing + auto syntax check', category: 'SETTING', keywords: 'file manager code editor syntax check edit files', action: () => setSection('files') },
      { id: 'set-db', label: 'PostgreSQL Databases & SQL Console', detail: 'Create DB/user, edit tables live, run SQL', category: 'SETTING', keywords: 'postgresql postgres database sql tables phpmyadmin query', action: () => setSection('databases') },
      { id: 'set-tenants', label: 'Tenant Accounts & Quotas', detail: 'Linux UIDs, Docker networks, suspend', category: 'SETTING', keywords: 'tenants accounts users quotas suspend', action: () => setSection('tenants') },
      { id: 'set-infra', label: 'KVM Hosts & Reseller Pools', detail: 'Dedicated servers, libvirt VMs, resellers', category: 'INFRA', keywords: 'kvm libvirt vm pools resellers dedicated', action: () => setSection('infra') },
      { id: 'set-mail', label: 'Email, Roundcube & Deliverability', detail: 'Roundcube Webmail, MX/SPF/DKIM, Autoresponders', category: 'MAIL', keywords: 'email roundcube webmail mailbox dns deliverability autoresponder track delivery', action: () => setSection('mail') },
      { id: 'set-ssl', label: 'Let\'s Encrypt SSL & HTTPS', detail: 'Issue free HTTPS certs & Force HTTPS', category: 'SETTING', keywords: 'letsencrypt lets encrypt ssl tls https certificate renew', action: () => setSection('ssl') },
      { id: 'set-sec', label: 'Security: API Tokens & IP Blocker', detail: 'Personal access tokens, CIDR deny rules', category: 'SECURITY', keywords: 'security api tokens ip blocker cidr 2fa', action: () => setSection('security') },
      { id: 'set-ops', label: 'Backups, Track DNS & Audit', detail: 'Verified restore, DNS lookup, notifications, logs', category: 'OPS', keywords: 'backups restore smtp alerts audit logs track dns', action: () => setSection('ops') },
      { id: 'set-profile', label: 'Profile, Contact Info & 2FA', detail: 'Edit profile, change password, TOTP 2FA, sessions', category: 'SETTING', keywords: 'profile account preferences 2fa totp password contact info sessions', action: () => setSection('profile') },
      { id: 'set-wizard', label: 'First-Run Setup Wizard', detail: 'Bootstrap token, 2FA TOTP, HTTPS', category: 'SETTING', keywords: 'setup wizard bootstrap 2fa totp https', action: () => setSection('wizard') },
      { id: 'set-theme', label: `Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`, detail: 'Toggle color theme', category: 'SETTING', keywords: 'theme light dark mode appearance', action: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')) },
    ];

    for (const app of MOCK_APPS) {
      entries.push({
        id: app.id,
        label: app.name,
        detail: `${app.url} · ${app.type} · ${app.status}`,
        category: 'APP',
        keywords: `${app.name} ${app.tenant} ${app.url} ${app.type} ${app.branch} ${app.status}`.toLowerCase(),
        action: () => {
          setSelectedApp(app);
          setSection('apps');
        },
      });
    }

    for (const t of MOCK_TENANTS) {
      entries.push({
        id: `tenant-${t.slug}`,
        label: t.slug,
        detail: `${t.email} · UID ${t.uid} · ${t.status}`,
        category: 'ACCOUNT',
        keywords: `${t.slug} ${t.email} ${t.network} ${t.uid} ${t.status}`.toLowerCase(),
        action: () => setSection('tenants'),
      });
    }

    entries.push(
      { id: 'mb-1', label: 'hello@acme.com', detail: 'Mailbox · 2048 MB · active', category: 'MAIL', keywords: 'hello@acme.com acme mailbox email', action: () => setSection('mail') },
      { id: 'mb-2', label: 'support@acme.com', detail: 'Mailbox · 1024 MB · active', category: 'MAIL', keywords: 'support@acme.com acme mailbox email', action: () => setSection('mail') },
      { id: 'kvm-1', label: 'fsn1-dedi-01', detail: 'KVM Host · 32C / 128G', category: 'INFRA', keywords: 'fsn1-dedi-01 kvm host', action: () => setSection('infra') },
      { id: 'res-1', label: 'Cloud9 Agency', detail: 'Reseller · sd-pool-cloud9', category: 'ACCOUNT', keywords: 'cloud9 reseller pool', action: () => setSection('infra') },
    );

    return entries;
  }, [theme]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchIndex.slice(0, 8);
    const terms = q.split(/\s+/);
    return searchIndex
      .filter((item) => {
        const hay = `${item.label.toLowerCase()} ${item.detail.toLowerCase()} ${item.keywords}`;
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 10);
  }, [searchQuery, searchIndex]);

  const telemetry = TELEMETRY_BY_ROLE[roleView];

  if (loggedOut !== 'none') {
    return (
      <div className="auth-shell">
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">SERVERDESK // {loggedOut === 'login' ? 'SIGN IN' : '2FA VERIFICATION'}</h3>
            <span className="demo-tag">DEMO</span>
          </div>
          <div className="panel-body">
            {loggedOut === 'login' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setLoggedOut('2fa');
                }}
              >
                <label>Username or Email</label>
                <input required defaultValue="root" />
                <label>Password</label>
                <input type="password" required defaultValue="CorrectHorseBatteryStaple!" />
                <button type="submit" className="btn">
                  <i className="fa-solid fa-right-to-bracket fa-fw" /> CONTINUE
                </button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setLoggedOut('none');
                }}
              >
                <label>6-Digit Authenticator Code or Recovery Code</label>
                <input required defaultValue="482910" />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" className="btn">
                    <i className="fa-solid fa-shield-halved fa-fw" /> VERIFY &amp; ENTER
                  </button>
                  <button type="button" className="btn secondary" onClick={() => setLoggedOut('login')}>
                    BACK
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <button
            type="button"
            onClick={() => setSection('overview')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              width: '100%',
              background: 'transparent',
              border: 'none',
              padding: 0,
              textAlign: 'left',
              color: 'inherit',
              cursor: 'pointer',
            }}
            title="Go to Overview"
          >
            <img src="/favicon.svg" alt="ServerDesk" width={28} height={28} style={{ flexShrink: 0 }} />
            <div>
              <div className="brand-title">SERVERDESK</div>
              <div className="brand-sub">CONTROL PLANE // DEMO</div>
            </div>
          </button>
        </div>

        <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
          <button
            type="button"
            className="btn secondary"
            style={{ flex: 1, padding: '3px 6px', fontSize: 9 }}
            onClick={() => setOpenGroups({ apps: true, files: true, databases: true, backups: true, ssl: true, infraGroup: true, observabilityGroup: true, accounts: true, packages: true, email: true, security: true, system: true })}
          >
            EXPAND ALL
          </button>
          <button
            type="button"
            className="btn secondary"
            style={{ flex: 1, padding: '3px 6px', fontSize: 9 }}
            onClick={() => setOpenGroups({ apps: false, files: false, databases: false, backups: false, ssl: false, infraGroup: false, observabilityGroup: false, accounts: false, packages: false, email: false, security: false, system: false })}
          >
            COLLAPSE ALL
          </button>
        </div>

        <button className={`nav-item ${section === 'overview' ? 'active' : ''}`} onClick={() => setSection('overview')}>
          <i className="fa-solid fa-gauge-high fa-fw" /> OVERVIEW
        </button>

        {/* Applications */}
        <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, apps: !g.apps }))}>
          <span><i className="fa-solid fa-cubes fa-fw" /> APPLICATIONS</span>
          <i className={`fa-solid ${openGroups.apps ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.apps && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${section === 'projects' ? 'active' : ''}`} onClick={() => setSection('projects')}>
              <i className="fa-solid fa-diagram-project fa-fw" /> Projects &amp; Shared Env
            </button>
            <button className={`nav-sub-item ${section === 'apps' ? 'active' : ''}`} onClick={() => setSection('apps')}>
              <i className="fa-solid fa-rocket fa-fw" /> Deploy &amp; Cron
            </button>
            <button className={`nav-sub-item ${section === 'services' ? 'active' : ''}`} onClick={() => setSection('services')}>
              <i className="fa-solid fa-layer-group fa-fw" /> One-Click Services &amp; Compose
            </button>
            <button className={`nav-sub-item ${section === 'registries' ? 'active' : ''}`} onClick={() => setSection('registries')}>
              <i className="fa-solid fa-boxes-stacked fa-fw" /> Registries &amp; Build Servers
            </button>
          </div>
        )}

        {/* Files */}
        <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, files: !g.files }))}>
          <span><i className="fa-solid fa-folder-open fa-fw" /> FILES</span>
          <i className={`fa-solid ${openGroups.files ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.files && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${section === 'files' ? 'active' : ''}`} onClick={() => setSection('files')}>
              <i className="fa-solid fa-folder-tree fa-fw" /> File Manager
            </button>
            <button className={`nav-sub-item ${section === 'file-restore' ? 'active' : ''}`} onClick={() => setSection('file-restore')}>
              <i className="fa-solid fa-clock-rotate-left fa-fw" /> File &amp; Directory Restoration
            </button>
          </div>
        )}

        {/* Databases */}
        <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, databases: !g.databases }))}>
          <span><i className="fa-solid fa-database fa-fw" /> DATABASES</span>
          <i className={`fa-solid ${openGroups.databases ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.databases && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${section === 'databases' ? 'active' : ''}`} onClick={() => setSection('databases')}>
              <i className="fa-solid fa-table fa-fw" /> PostgreSQL &amp; SQL
            </button>
            <button className={`nav-sub-item ${section === 'storages' ? 'active' : ''}`} onClick={() => setSection('storages')}>
              <i className="fa-solid fa-server fa-fw" /> Multi-Engine DBs
            </button>
          </div>
        )}

        {/* Backups */}
        <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, backups: !g.backups }))}>
          <span><i className="fa-solid fa-box-archive fa-fw" /> BACKUPS</span>
          <i className={`fa-solid ${openGroups.backups ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.backups && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${section === 'backups' ? 'active' : ''}`} onClick={() => setSection('backups')}>
              <i className="fa-solid fa-clock-rotate-left fa-fw" /> Backup &amp; Restore
            </button>
            <button className={`nav-sub-item ${section === 'backup-s3' ? 'active' : ''}`} onClick={() => setSection('backup-s3')}>
              <i className="fa-solid fa-cloud-arrow-up fa-fw" /> Backup S3
            </button>
            <button className={`nav-sub-item ${section === 'backup-audit' ? 'active' : ''}`} onClick={() => setSection('backup-audit')}>
              <i className="fa-solid fa-clipboard-list fa-fw" /> Backup Audit
            </button>
          </div>
        )}

        {/* SSL / TLS (Purely SSL) */}
        <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, ssl: !g.ssl }))}>
          <span><i className="fa-solid fa-lock fa-fw" /> SSL / TLS</span>
          <i className={`fa-solid ${openGroups.ssl ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.ssl && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${section === 'ssl' ? 'active' : ''}`} onClick={() => setSection('ssl')}>
              <i className="fa-solid fa-certificate fa-fw" /> Let&apos;s Encrypt SSL
            </button>
          </div>
        )}

        {/* Networking & Infrastructure */}
        {roleView === 'owner' && (
          <>
            <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, infraGroup: !g.infraGroup }))}>
              <span><i className="fa-solid fa-network-wired fa-fw" /> INFRASTRUCTURE</span>
              <i className={`fa-solid ${openGroups.infraGroup ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
            </button>
            {openGroups.infraGroup && (
              <div className="nav-sub-list">
                <button className={`nav-sub-item ${section === 'infra' ? 'active' : ''}`} onClick={() => setSection('infra')}>
                  <i className="fa-solid fa-server fa-fw" /> KVM &amp; Reseller Pools
                </button>
                <button className={`nav-sub-item ${section === 'tunnels' ? 'active' : ''}`} onClick={() => setSection('tunnels')}>
                  <i className="fa-solid fa-cloud fa-fw" /> Tunnels, Patching &amp; Migration
                </button>
                <button className={`nav-sub-item ${section === 'ops' ? 'active' : ''}`} onClick={() => setSection('ops')}>
                  <i className="fa-solid fa-globe fa-fw" /> DNS &amp; System Audit
                </button>
              </div>
            )}
          </>
        )}

        {/* Observability & Alerts */}
        <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, observabilityGroup: !g.observabilityGroup }))}>
          <span><i className="fa-solid fa-chart-line fa-fw" /> OBSERVABILITY</span>
          <i className={`fa-solid ${openGroups.observabilityGroup ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.observabilityGroup && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${section === 'observability' ? 'active' : ''}`} onClick={() => setSection('observability')}>
              <i className="fa-solid fa-hard-drive fa-fw" /> Mounts, Drains &amp; Traffic
            </button>
            {roleView === 'owner' && (
              <button className={`nav-sub-item ${section === 'notifications' ? 'active' : ''}`} onClick={() => setSection('notifications')}>
                <i className="fa-solid fa-bell fa-fw" /> Alerts &amp; PR Previews
              </button>
            )}
          </div>
        )}

        {/* Accounts */}
        {roleView !== 'customer' && (
          <>
            <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, accounts: !g.accounts }))}>
              <span><i className="fa-solid fa-users fa-fw" /> ACCOUNTS</span>
              <i className={`fa-solid ${openGroups.accounts ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
            </button>
            {openGroups.accounts && (
              <div className="nav-sub-list">
                <button className={`nav-sub-item ${section === 'tenants' ? 'active' : ''}`} onClick={() => setSection('tenants')}>
                  <i className="fa-solid fa-user-shield fa-fw" /> User Management
                </button>
              </div>
            )}

            {/* Packages (WHM-style, Root & Reseller) */}
            <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, packages: !g.packages }))}>
              <span><i className="fa-solid fa-cubes-stacked fa-fw" /> PACKAGES</span>
              <i className={`fa-solid ${openGroups.packages ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
            </button>
            {openGroups.packages && (
              <div className="nav-sub-list">
                <button className={`nav-sub-item ${section === 'pkg-add' ? 'active' : ''}`} onClick={() => setSection('pkg-add')}>
                  <i className="fa-solid fa-plus fa-fw" /> Add a Package
                </button>
                <button className={`nav-sub-item ${section === 'pkg-delete' ? 'active' : ''}`} onClick={() => setSection('pkg-delete')}>
                  <i className="fa-solid fa-trash fa-fw" /> Delete a Package
                </button>
                <button className={`nav-sub-item ${section === 'pkg-edit' ? 'active' : ''}`} onClick={() => setSection('pkg-edit')}>
                  <i className="fa-solid fa-pen-to-square fa-fw" /> Edit a Package
                </button>
                <button className={`nav-sub-item ${section === 'pkg-features' ? 'active' : ''}`} onClick={() => setSection('pkg-features')}>
                  <i className="fa-solid fa-sliders fa-fw" /> Feature Manager
                </button>
              </div>
            )}
          </>
        )}

        {/* Email */}
        <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, email: !g.email }))}>
          <span><i className="fa-solid fa-envelope fa-fw" /> EMAIL</span>
          <i className={`fa-solid ${openGroups.email ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.email && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${section === 'mail' ? 'active' : ''}`} onClick={() => setSection('mail')}>
              <i className="fa-solid fa-envelope-open-text fa-fw" /> Roundcube &amp; Accounts
            </button>
            <button className={`nav-sub-item ${section === 'mail-deliverability' ? 'active' : ''}`} onClick={() => setSection('mail-deliverability')}>
              <i className="fa-solid fa-shield-halved fa-fw" /> Email Deliverability (DKIM/DMARC/PTR)
            </button>
            <button className={`nav-sub-item ${section === 'mail-routing' ? 'active' : ''}`} onClick={() => setSection('mail-routing')}>
              <i className="fa-solid fa-share fa-fw" /> Forwarders &amp; Routing
            </button>
            <button className={`nav-sub-item ${section === 'mail-filters' ? 'active' : ''}`} onClick={() => setSection('mail-filters')}>
              <i className="fa-solid fa-filter fa-fw" /> Spam &amp; Email Filters
            </button>
            <button className={`nav-sub-item ${section === 'mail-import' ? 'active' : ''}`} onClick={() => setSection('mail-import')}>
              <i className="fa-solid fa-file-import fa-fw" /> Importer &amp; Disk Usage
            </button>
          </div>
        )}

        {/* Security Center */}
        <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, security: !g.security }))}>
          <span><i className="fa-solid fa-shield-halved fa-fw" /> SECURITY CENTER</span>
          <i className={`fa-solid ${openGroups.security ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.security && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${section === 'security' ? 'active' : ''}`} onClick={() => setSection('security')}>
              <i className="fa-solid fa-key fa-fw" /> API Tokens &amp; IP Blocker
            </button>
            <button className={`nav-sub-item ${section === 'enterprise-sec' ? 'active' : ''}`} onClick={() => setSection('enterprise-sec')}>
              <i className="fa-solid fa-fingerprint fa-fw" /> SSO, Vaults, Trivy &amp; IaC
            </button>
            <button className={`nav-sub-item ${section === 'profile' ? 'active' : ''}`} onClick={() => setSection('profile')}>
              <i className="fa-solid fa-user-gear fa-fw" /> Profile &amp; 2FA
            </button>
          </div>
        )}

        {/* Server & System */}
        {(roleView === 'owner' || roleView === 'reseller') && (
          <>
            <button className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, system: !g.system }))}>
              <span><i className="fa-solid fa-hard-drive fa-fw" /> SERVER &amp; SYSTEM</span>
              <i className={`fa-solid ${openGroups.system ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
            </button>
            {openGroups.system && (
              <div className="nav-sub-list">
                <button className={`nav-sub-item ${section === 'server-status' ? 'active' : ''}`} onClick={() => setSection('server-status')}>
                  <i className="fa-solid fa-heart-pulse fa-fw" /> Server Status
                </button>
                {roleView === 'owner' && (
                  <>
                    <button className={`nav-sub-item ${section === 'server-info' ? 'active' : ''}`} onClick={() => setSection('server-info')}>
                      <i className="fa-solid fa-microchip fa-fw" /> Server Information
                    </button>
                    <button className={`nav-sub-item ${section === 'terminal' ? 'active' : ''}`} onClick={() => setSection('terminal')}>
                      <i className="fa-solid fa-terminal fa-fw" /> Web Terminal &amp; Prune
                    </button>
                    <button className={`nav-sub-item ${section === 'wizard' ? 'active' : ''}`} onClick={() => setSection('wizard')}>
                      <i className="fa-solid fa-wand-magic-sparkles fa-fw" /> Setup Wizard (Demo Preview)
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="global-search">
            <input
              ref={searchInputRef}
              className="global-search-input"
              placeholder="Search apps, accounts, domains, settings..."
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchIdx(0);
                setSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSearchIdx((i) => Math.min(i + 1, searchResults.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSearchIdx((i) => Math.max(i - 1, 0));
                } else if (e.key === 'Enter' && searchResults[searchIdx]) {
                  e.preventDefault();
                  searchResults[searchIdx].action();
                  setSearchOpen(false);
                  setSearchQuery('');
                  searchInputRef.current?.blur();
                } else if (e.key === 'Escape') {
                  setSearchOpen(false);
                  searchInputRef.current?.blur();
                }
              }}
            />
            <span className="global-search-kbd">⌘K</span>
            {searchOpen && (
              <div className="search-dropdown">
                {searchResults.length === 0 ? (
                  <div style={{ padding: '10px 12px', color: 'var(--muted)' }}>NO MATCHES</div>
                ) : (
                  searchResults.map((item, idx) => (
                    <button
                      key={item.id}
                      className={`search-result ${idx === searchIdx ? 'selected' : ''}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        item.action();
                        setSearchOpen(false);
                        setSearchQuery('');
                      }}
                    >
                      <div>
                        <strong>{item.label}</strong>
                        <div style={{ fontSize: 10, color: 'var(--muted)' }}>{item.detail}</div>
                      </div>
                      <span className="search-cat">{item.category}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="topbar-meta">
            <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
              HOST: cloudbase.serverdesk.io | LOAD: 0.42 0.38 0.31
            </span>
            <select
              value={roleView}
              onChange={(e) => setRoleView(e.target.value as RoleView)}
              style={{ width: 140, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
            >
              <option value="owner">OWNER / OPERATOR</option>
              <option value="reseller">RESELLER</option>
              <option value="customer">CUSTOMER</option>
            </select>

            <div className="topbar-menu-wrap">
              <button
                className="icon-btn"
                title="Notifications"
                onClick={() => {
                  setBellOpen((o) => !o);
                  setProfileMenuOpen(false);
                }}
              >
                <i className="fa-regular fa-bell" />
                <span className="icon-dot" />
              </button>
              {bellOpen && (
                <div className="topbar-dropdown">
                  <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 10, fontWeight: 700, color: 'var(--muted)' }}>
                    NOTIFICATIONS (1)
                  </div>
                  <button
                    className="context-menu-item"
                    onClick={() => {
                      setSection('apps');
                      setBellOpen(false);
                    }}
                  >
                    <i className="fa-solid fa-triangle-exclamation fa-fw" style={{ color: 'var(--warn)' }} /> beta-worker-ui build failed
                  </button>
                  <button
                    className="context-menu-item"
                    onClick={() => {
                      setSection('ops');
                      setBellOpen(false);
                    }}
                  >
                    <i className="fa-solid fa-circle-check fa-fw" style={{ color: 'var(--ok)' }} /> Backup verified (2h ago)
                  </button>
                </div>
              )}
            </div>

            <div className="topbar-menu-wrap">
              <button
                className="icon-btn"
                title="Account & Profile"
                onClick={() => {
                  setProfileMenuOpen((o) => !o);
                  setBellOpen(false);
                }}
              >
                <i className="fa-regular fa-user" />
              </button>
              {profileMenuOpen && (
                <div className="topbar-dropdown">
                  <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 10 }}>
                    <strong>{demoProfile.email}</strong>
                    <div style={{ color: 'var(--muted)' }}>{roleView.toUpperCase()}</div>
                  </div>
                  <button
                    className="context-menu-item"
                    onClick={() => {
                      setSection('profile');
                      setProfileMenuOpen(false);
                    }}
                  >
                    <i className="fa-solid fa-user-gear fa-fw" /> Profile &amp; 2FA
                  </button>
                  <button
                    className="context-menu-item"
                    onClick={() => {
                      setTheme((t) => (t === 'light' ? 'dark' : 'light'));
                      setProfileMenuOpen(false);
                    }}
                  >
                    <i className={`fa-solid ${theme === 'light' ? 'fa-moon' : 'fa-sun'} fa-fw`} />{' '}
                    {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
                  </button>
                  <div className="context-menu-sep" />
                  <button
                    className="context-menu-item danger"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setLoggedOut('login');
                    }}
                  >
                    <i className="fa-solid fa-right-from-bracket fa-fw" /> Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="content">
          {demoToast && (
            <div className="toast-bar" style={{ marginBottom: 16, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
              <span>{demoToast}</span>
              <button className="btn secondary" onClick={() => setDemoToast(null)}>DISMISS</button>
            </div>
          )}
          {section === 'overview' && (
            <>
              <div className="kpi-grid">
                {telemetry.kpis.map((k) => (
                  <div className="kpi-cell" key={k.label}>
                    <div className="kpi-label">{k.label}</div>
                    <div className="kpi-value">{k.value}</div>
                    <div className="kpi-sub">{k.sub}</div>
                  </div>
                ))}
              </div>

              <div className="charts-grid">
                <TimeSeriesChart
                  title="COMPUTE & MEMORY TELEMETRY (24H)"
                  subtitle={`${telemetry.cpuLabel} // DASHED = QUOTA`}
                  unit="%"
                  quotaLine={telemetry.cpuQuota}
                  primaryLabel="CPU"
                  secondaryLabel="RAM"
                  data={telemetry.computeSeries}
                />
                <BarSeriesChart
                  title="HTTP REQUEST THROUGHPUT (24H)"
                  subtitle="CADDY REVERSE PROXY // REQ PER 4H WINDOW"
                  unit=" req"
                  data={telemetry.trafficSeries}
                />
              </div>

              <div className="split-2-1">
                <div className="panel">
                  <div className="panel-header">
                    <h3 className="panel-title">RECENT DEPLOYMENTS</h3>
                    <button className="btn secondary" onClick={() => setSection('apps')}>VIEW ALL APPS</button>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr><th>APP</th><th>TYPE</th><th>ENDPOINT</th><th>STATUS</th></tr>
                      </thead>
                      <tbody>
                        {MOCK_APPS.map((a) => (
                          <tr key={a.id}>
                            <td><strong>{a.name}</strong> <span style={{ color: 'var(--muted)' }}>({a.tenant})</span></td>
                            <td>{a.type}</td>
                            <td>https://{a.url}</td>
                            <td><span className={`tag ${a.status === 'running' ? 'ok' : 'err'}`}>{a.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <div className="panel">
                    <div className="panel-header"><h3 className="panel-title">GENERAL INFORMATION</h3></div>
                    <table>
                      <tbody>
                        <tr><td style={{ color: 'var(--muted)' }}>CURRENT USER</td><td><strong>{roleView}</strong></td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>PRIMARY DOMAIN</td><td>store.acme.com</td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>SSL CERTIFICATE</td><td><span className="tag ok">ACTIVE</span></td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>SHARED IP</td><td>85.17.61.144</td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>LAST LOGIN IP</td><td>161.248.243.17</td></tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="panel">
                    <div className="panel-header"><h3 className="panel-title">STATISTICS</h3></div>
                    <table>
                      <tbody>
                        {telemetry.stats.map((s) => (
                          <tr key={s.label}>
                            <td style={{ color: 'var(--muted)' }}>{s.label.toUpperCase()}</td>
                            <td><strong>{s.value}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'apps' && (
            <>
              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">APPLICATIONS</h3>
                  <button className="btn" onClick={() => setShowDeployForm((s) => !s)}>
                    <i className={`fa-solid ${showDeployForm ? 'fa-xmark' : 'fa-plus'} fa-fw`} />{' '}
                    {showDeployForm ? 'CLOSE FORM' : 'DEPLOY APP'}
                  </button>
                </div>
                {showDeployForm && (
                  <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const appName = deployForm.name.trim() || (deployForm.deploySource === 'hello_world' ? 'hello-world' : 'my-app');
                        const slug = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                        const detectedType =
                          deployForm.deploySource === 'static_upload'
                            ? 'static_html (auto)'
                            : deployForm.deploySource === 'hello_world'
                              ? deployForm.helloWorldTemplate === 'node_express'
                                ? 'node_express (auto)'
                                : 'static_html (auto)'
                              : 'auto-detected (node/next/py/go)';
                        const sourceDesc =
                          deployForm.deploySource === 'static_upload'
                            ? `[upload] unpacking ${deployForm.uploadFileName || 'site-bundle.zip'}`
                            : deployForm.deploySource === 'hello_world'
                              ? `[hello-world] generating ${deployForm.helloWorldTemplate} starter`
                              : deployForm.deploySource === 'git_private'
                                ? `[git:private] syncing ${deployForm.gitUrl} (${deployForm.branch}) via ${deployForm.gitPrivateAuth}`
                                : `[git:public] cloning ${deployForm.gitUrl} (${deployForm.branch})`;
                        const created = {
                          id: `app-${Date.now()}`,
                          name: appName,
                          tenant: deployForm.tenant,
                          type: detectedType,
                          node: deployForm.node,
                          url: `${slug}-${deployForm.tenant}.apps.serverdesk.io`,
                          branch: deployForm.deploySource === 'git_public' || deployForm.deploySource === 'git_private' ? deployForm.branch : 'instant',
                          commit: deployForm.deploySource === 'hello_world' ? 'instant // hello-world' : '9d4e21a // initial deploy',
                          status: 'running',
                          cpu: '45m',
                          ram: '96 MB',
                          logs: `[NOW] ${sourceDesc}\n[NOW] [detect] runtime=${detectedType}\n[NOW] [health] GET /health -> 200 OK`,
                        };
                        setDemoApps((prev) => [created, ...prev]);
                        setSelectedApp(created);
                        setDeployForm({ ...deployForm, name: '', uploadFileName: '', gitAccessToken: '', gitDeployKey: '' });
                        setShowDeployForm(false);
                        setDemoToast(`Deployed ${created.name} -> https://${created.url}`);
                      }}
                    >
                      <div style={{ marginBottom: 12 }}>
                        <label>Deploy Source</label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {(
                            [
                              { id: 'static_upload', label: 'Static File Upload', icon: 'fa-file-arrow-up' },
                              { id: 'git_private', label: 'Sync with Git (Private Repo)', icon: 'fa-lock' },
                              { id: 'git_public', label: 'Git Link (Public Repo)', icon: 'fa-code-branch' },
                              { id: 'hello_world', label: 'Hello World (Instant Deploy)', icon: 'fa-bolt' },
                            ] as const
                          ).map((src) => (
                            <button
                              key={src.id}
                              type="button"
                              className={deployForm.deploySource === src.id ? 'btn' : 'btn secondary'}
                              onClick={() => setDeployForm({ ...deployForm, deploySource: src.id })}
                            >
                              <i className={`fa-solid ${src.icon} fa-fw`} /> {src.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid-2">
                        <div>
                          <label>Tenant</label>
                          <select value={deployForm.tenant} onChange={(e) => setDeployForm({ ...deployForm, tenant: e.target.value })}>
                            {demoTenants.map((t) => <option key={t.slug} value={t.slug}>{t.slug}</option>)}
                          </select>
                        </div>
                        <div>
                          <label>App Type (Auto-Detected)</label>
                          <input
                            readOnly
                            value={
                              deployForm.deploySource === 'static_upload'
                                ? deployForm.uploadFileName
                                  ? `Auto-detect from ${deployForm.uploadFileName}`
                                  : 'Auto-detect (Static HTML / SPA / Archive)'
                                : deployForm.deploySource === 'hello_world'
                                  ? `Instant Starter (${deployForm.helloWorldTemplate === 'node_express' ? 'Node.js / Express' : 'Static HTML'})`
                                  : 'Auto-detect on deploy (Node / Next / React / Python / Go / PHP / Docker)'
                            }
                            style={{ color: 'var(--muted)', cursor: 'default' }}
                          />
                        </div>
                        <div>
                          <label>App Name</label>
                          <input
                            required={deployForm.deploySource !== 'hello_world'}
                            placeholder={deployForm.deploySource === 'hello_world' ? 'hello-world (optional)' : 'my-app'}
                            value={deployForm.name}
                            onChange={(e) => setDeployForm({ ...deployForm, name: e.target.value })}
                          />
                        </div>

                        {deployForm.deploySource === 'static_upload' && (
                          <div>
                            <label>Static Bundle (.zip, .tar.gz, .html)</label>
                            <input
                              type="file"
                              required
                              accept=".zip,.tar.gz,.tgz,.html"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                setDeployForm({ ...deployForm, uploadFileName: f ? f.name : '' });
                              }}
                            />
                          </div>
                        )}

                        {deployForm.deploySource === 'git_public' && (
                          <>
                            <div>
                              <label>Public Git Link</label>
                              <input required placeholder="https://github.com/org/repo" value={deployForm.gitUrl} onChange={(e) => setDeployForm({ ...deployForm, gitUrl: e.target.value })} />
                            </div>
                            <div>
                              <label>Branch</label>
                              <input required value={deployForm.branch} onChange={(e) => setDeployForm({ ...deployForm, branch: e.target.value })} />
                            </div>
                          </>
                        )}

                        {deployForm.deploySource === 'git_private' && (
                          <>
                            <div>
                              <label>Private Git Repo URL</label>
                              <input required placeholder="https://github.com/org/private-repo.git" value={deployForm.gitUrl} onChange={(e) => setDeployForm({ ...deployForm, gitUrl: e.target.value })} />
                            </div>
                            <div>
                              <label>Branch</label>
                              <input required value={deployForm.branch} onChange={(e) => setDeployForm({ ...deployForm, branch: e.target.value })} />
                            </div>
                            <div>
                              <label>Private Repo Auth</label>
                              <select value={deployForm.gitPrivateAuth} onChange={(e) => setDeployForm({ ...deployForm, gitPrivateAuth: e.target.value as 'token' | 'ssh' })}>
                                <option value="token">Personal Access Token (PAT) / OAuth</option>
                                <option value="ssh">SSH Deploy Key</option>
                              </select>
                            </div>
                            {deployForm.gitPrivateAuth === 'token' ? (
                              <div>
                                <label>Git Access Token (PAT)</label>
                                <input type="password" required placeholder="ghp_xxxxxxxxxxxx" value={deployForm.gitAccessToken} onChange={(e) => setDeployForm({ ...deployForm, gitAccessToken: e.target.value })} />
                              </div>
                            ) : (
                              <div>
                                <label>SSH Private Deploy Key</label>
                                <input type="password" required placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" value={deployForm.gitDeployKey} onChange={(e) => setDeployForm({ ...deployForm, gitDeployKey: e.target.value })} />
                              </div>
                            )}
                          </>
                        )}

                        {deployForm.deploySource === 'hello_world' && (
                          <div>
                            <label>Instant Starter</label>
                            <select value={deployForm.helloWorldTemplate} onChange={(e) => setDeployForm({ ...deployForm, helloWorldTemplate: e.target.value as 'static' | 'node_express' })}>
                              <option value="static">Hello World — Static HTML</option>
                              <option value="node_express">Hello World — Node.js / Express</option>
                            </select>
                          </div>
                        )}

                        {(deployForm.deploySource === 'git_public' || deployForm.deploySource === 'git_private') && (
                          <div>
                            <label>Start Command (Optional Override)</label>
                            <input placeholder="Auto-detected if empty" value={deployForm.startCommand} onChange={(e) => setDeployForm({ ...deployForm, startCommand: e.target.value })} />
                          </div>
                        )}
                      </div>
                      <div className="form-actions">
                        <button type="submit" className="btn">
                          <i className="fa-solid fa-rocket fa-fw" />{' '}
                          {deployForm.deploySource === 'hello_world' ? 'INSTANT DEPLOY HELLO WORLD' : 'CREATE & DEPLOY'}
                        </button>
                      </div>
                    </form>
                  </div>
                )}
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>APP</th><th>RUNTIME</th><th>DOMAIN</th><th>CPU / RAM</th><th>STATUS</th><th>ACTION</th></tr>
                    </thead>
                    <tbody>
                      {demoApps.map((a) => (
                        <tr key={a.id}>
                          <td><strong>{a.name}</strong> [{a.branch}]</td>
                          <td>{a.type} (node:{a.node})</td>
                          <td>https://{a.url}</td>
                          <td>{a.cpu} / {a.ram}</td>
                          <td><span className={`tag ${a.status === 'running' ? 'ok' : 'err'}`}>{a.status}</span></td>
                          <td><button className="btn secondary" onClick={() => setSelectedApp(a)}>INSPECT</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid-2">
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">URL REDIRECTS (301/302)</h3></div>
                  <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setDemoRedirects((p) => [...p, { id: `r-${Date.now()}`, ...redirectForm }]);
                        setRedirectForm({ source: '', target: 'https://', code: 301 });
                        setDemoToast('Added URL redirect');
                      }}
                    >
                      <div className="grid-2">
                        <div><label>Source Path</label><input required placeholder="/legacy" value={redirectForm.source} onChange={(e) => setRedirectForm({ ...redirectForm, source: e.target.value })} /></div>
                        <div><label>Target URL</label><input required value={redirectForm.target} onChange={(e) => setRedirectForm({ ...redirectForm, target: e.target.value })} /></div>
                      </div>
                      <div className="form-actions"><button type="submit" className="btn secondary">+ ADD REDIRECT</button></div>
                    </form>
                  </div>
                  <table>
                    <thead><tr><th>SOURCE</th><th>TARGET</th><th>CODE</th></tr></thead>
                    <tbody>
                      {demoRedirects.map((r) => (
                        <tr key={r.id}><td>{r.source}</td><td>{r.target}</td><td>{r.code}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">SCHEDULED CRON JOBS</h3></div>
                  <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setDemoCrons((p) => [...p, { id: `c-${Date.now()}`, ...cronForm, status: 'OK' }]);
                        setCronForm({ schedule: '0 * * * *', command: '' });
                        setDemoToast('Scheduled cron job');
                      }}
                    >
                      <div className="grid-2">
                        <div><label>Schedule</label><input required value={cronForm.schedule} onChange={(e) => setCronForm({ ...cronForm, schedule: e.target.value })} /></div>
                        <div><label>Command</label><input required placeholder="node scripts/job.js" value={cronForm.command} onChange={(e) => setCronForm({ ...cronForm, command: e.target.value })} /></div>
                      </div>
                      <div className="form-actions"><button type="submit" className="btn secondary">+ ADD CRON</button></div>
                    </form>
                  </div>
                  <table>
                    <thead><tr><th>SCHEDULE</th><th>COMMAND</th><th>LAST</th></tr></thead>
                    <tbody>
                      {demoCrons.map((c) => (
                        <tr key={c.id}><td><code>{c.schedule}</code></td><td>{c.command}</td><td><span className="tag ok">{c.status}</span></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">{selectedApp.name} // LIVE STREAM &amp; ROLLBACK</h3>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn secondary" onClick={() => setDemoToast(`Rolled back ${selectedApp.name} to previous retained OCI image`)}>ROLLBACK</button>
                    <button className="btn" onClick={() => setDemoToast(`Queued redeploy for ${selectedApp.name}`)}>REDEPLOY</button>
                  </div>
                </div>
                <div className="panel-body">
                  <div className="log-box">{selectedApp.logs}</div>
                </div>
              </div>
            </>
          )}

          {section === 'files' && <FileManager apps={demoApps} />}

          {section === 'file-restore' && <DemoFileRestoration apps={demoApps} setToast={setDemoToast} />}

          {section === 'databases' && <DatabaseManager apps={MOCK_APPS.map((a) => ({ id: a.id, name: a.name }))} />}

          {section === 'tenants' && (
            <>
              {roleView === 'owner' ? (
                <>
                  <div className="kpi-grid">
                    <div className="kpi-card clickable" onClick={() => setUserMgmtFilter('resellers')}>
                      <div className="kpi-label"><span>RESELLERS</span><i className="fa-solid fa-building-shield fa-fw" /></div>
                      <div className="kpi-val">{demoResellers.length}</div>
                      <div className="kpi-sub">Active WHM Reseller Accounts</div>
                    </div>
                    <div className="kpi-card clickable" onClick={() => setUserMgmtFilter('reseller_users')}>
                      <div className="kpi-label"><span>RESELLER USERS</span><i className="fa-solid fa-users fa-fw" /></div>
                      <div className="kpi-val">{demoTenants.filter((t) => t.ownerType === 'reseller').length}</div>
                      <div className="kpi-sub">Accounts under Resellers</div>
                    </div>
                    <div className="kpi-card clickable" onClick={() => setUserMgmtFilter('direct_users')}>
                      <div className="kpi-label"><span>DIRECT ADMIN USERS</span><i className="fa-solid fa-user-check fa-fw" /></div>
                      <div className="kpi-val">{demoTenants.filter((t) => t.ownerType === 'direct').length}</div>
                      <div className="kpi-sub">Created directly by Root/Admin</div>
                    </div>
                    <div className="kpi-card clickable" onClick={() => setUserMgmtFilter('kvm')}>
                      <div className="kpi-label"><span>KVM HOSTS &amp; POOLS</span><i className="fa-solid fa-server fa-fw" /></div>
                      <div className="kpi-val">{demoHosts.length} / {demoPools.length}</div>
                      <div className="kpi-sub">Dedicated Infrastructure</div>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                      <h3 className="panel-title">USER MANAGEMENT // ADMIN HIERARCHY (CPANEL / WHM)</h3>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {(
                          [
                            { id: 'all', label: 'ALL' },
                            { id: 'resellers', label: 'RESELLERS' },
                            { id: 'reseller_users', label: 'RESELLER USERS' },
                            { id: 'direct_users', label: 'DIRECT USERS' },
                            { id: 'kvm', label: 'KVM & POOLS' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            className={userMgmtFilter === f.id ? 'btn' : 'btn secondary'}
                            onClick={() => {
                              setUserMgmtFilter(f.id);
                              if (f.id !== 'reseller_users') setSelectedResellerFilter(null);
                            }}
                          >
                            {f.label}
                          </button>
                        ))}
                        <input
                          placeholder="Filter user, email, reseller..."
                          value={userMgmtSearch}
                          onChange={(e) => setUserMgmtSearch(e.target.value)}
                          style={{ width: 200, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
                        />
                      </div>
                    </div>
                    <div className="panel-body">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const uid = 20000 + demoTenants.length;
                          const isResellerUser = tenantForm.ownerReseller !== 'direct';
                          const resObj = isResellerUser ? demoResellers.find((r) => r.company === tenantForm.ownerReseller) : null;
                          setDemoTenants((p) => [
                            {
                              slug: tenantForm.slug,
                              email: tenantForm.email,
                              uid,
                              network: `sd-tenant-${tenantForm.slug}`,
                              apps: 0,
                              ramPct: 0,
                              status: 'active',
                              ownerType: isResellerUser ? 'reseller' : 'direct',
                              resellerName: resObj ? resObj.company : null,
                              kvmPool: resObj ? resObj.pool : 'sd-pool-direct-01',
                            },
                            ...p,
                          ]);
                          setDemoToast(
                            isResellerUser
                              ? `Created reseller user "${tenantForm.slug}" under ${tenantForm.ownerReseller} (UID ${uid})`
                              : `Created direct user "${tenantForm.slug}" (UID ${uid})`,
                          );
                          setTenantForm({ slug: '', email: '', ramPct: 25, ownerReseller: tenantForm.ownerReseller });
                        }}
                      >
                        <div className="grid-2">
                          <div>
                            <label>Account Owner (Direct or Reseller)</label>
                            <select value={tenantForm.ownerReseller} onChange={(e) => setTenantForm({ ...tenantForm, ownerReseller: e.target.value })}>
                              <option value="direct">Admin (Direct User)</option>
                              {demoResellers.map((r) => (
                                <option key={r.id} value={r.company}>Reseller: {r.company}</option>
                              ))}
                            </select>
                          </div>
                          <div><label>User Slug</label><input required placeholder="studio-x" value={tenantForm.slug} onChange={(e) => setTenantForm({ ...tenantForm, slug: e.target.value })} /></div>
                          <div><label>Customer Email</label><input type="email" required placeholder="admin@studio-x.dev" value={tenantForm.email} onChange={(e) => setTenantForm({ ...tenantForm, email: e.target.value })} /></div>
                        </div>
                        <div className="form-actions">
                          <button type="submit" className="btn">
                            + CREATE {tenantForm.ownerReseller === 'direct' ? 'DIRECT USER' : 'RESELLER USER'}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>

                  {(userMgmtFilter === 'all' || userMgmtFilter === 'resellers') && (
                    <div className="panel">
                      <div className="panel-header">
                        <h3 className="panel-title">RESELLERS</h3>
                        <button className="btn" onClick={() => setShowCreateResellerForm((s) => !s)}>
                          {showCreateResellerForm ? 'CLOSE FORM' : '+ CREATE RESELLER'}
                        </button>
                      </div>
                      {showCreateResellerForm && (
                        <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              setDemoResellers((p) => [
                                {
                                  id: `res-${Date.now()}`,
                                  company: newResellerForm.company,
                                  email: newResellerForm.email,
                                  pool: newResellerForm.pool,
                                  maxTenants: newResellerForm.maxTenants,
                                  status: 'active',
                                },
                                ...p,
                              ]);
                              setDemoToast(`Created Reseller "${newResellerForm.company}"`);
                              setNewResellerForm({ company: '', email: '', pool: 'sd-pool-cloud9', maxTenants: 20 });
                              setShowCreateResellerForm(false);
                            }}
                          >
                            <div className="grid-2">
                              <div><label>Reseller Company</label><input required placeholder="Skyline Hosting" value={newResellerForm.company} onChange={(e) => setNewResellerForm({ ...newResellerForm, company: e.target.value })} /></div>
                              <div><label>Reseller Email</label><input type="email" required placeholder="owner@skyline.host" value={newResellerForm.email} onChange={(e) => setNewResellerForm({ ...newResellerForm, email: e.target.value })} /></div>
                              <div>
                                <label>Assigned KVM Pool</label>
                                <select value={newResellerForm.pool} onChange={(e) => setNewResellerForm({ ...newResellerForm, pool: e.target.value })}>
                                  {demoPools.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                                </select>
                              </div>
                              <div><label>Max Users Quota</label><input type="number" min={1} max={500} value={newResellerForm.maxTenants} onChange={(e) => setNewResellerForm({ ...newResellerForm, maxTenants: Number(e.target.value) })} /></div>
                            </div>
                            <div className="form-actions"><button type="submit" className="btn">+ CREATE RESELLER ACCOUNT</button></div>
                          </form>
                        </div>
                      )}
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>RESELLER COMPANY</th><th>EMAIL</th><th>ASSIGNED KVM POOL</th><th>USERS (USED / MAX)</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
                          <tbody>
                            {demoResellers
                              .filter((r) => !userMgmtSearch || r.company.toLowerCase().includes(userMgmtSearch.toLowerCase()) || r.email.toLowerCase().includes(userMgmtSearch.toLowerCase()))
                              .map((r) => {
                                const count = demoTenants.filter((t) => t.resellerName === r.company).length;
                                return (
                                  <tr key={r.id}>
                                    <td><strong>{r.company}</strong></td>
                                    <td>{r.email}</td>
                                    <td><code>{r.pool}</code></td>
                                    <td>{count} / {r.maxTenants}</td>
                                    <td><span className={`tag ${r.status === 'active' ? 'ok' : 'err'}`}>{r.status}</span></td>
                                    <td style={{ display: 'flex', gap: 6 }}>
                                      <button
                                        className="btn secondary"
                                        onClick={() => {
                                          setSelectedResellerFilter(r.company);
                                          setUserMgmtFilter('reseller_users');
                                        }}
                                      >
                                        VIEW USERS ({count})
                                      </button>
                                      <button
                                        className={r.status === 'active' ? 'btn danger' : 'btn secondary'}
                                        onClick={() => {
                                          const next = r.status === 'active' ? 'suspended' : 'active';
                                          setDemoResellers((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: next } : x)));
                                          setDemoToast(`Reseller ${r.company} -> ${next}`);
                                        }}
                                      >
                                        {r.status === 'active' ? 'SUSPEND' : 'RESTORE'}
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {(userMgmtFilter === 'all' || userMgmtFilter === 'reseller_users' || userMgmtFilter === 'direct_users') && (
                    <div className="panel">
                      <div className="panel-header">
                        <h3 className="panel-title">
                          {userMgmtFilter === 'direct_users'
                            ? 'DIRECT USERS (CREATED BY ADMIN)'
                            : userMgmtFilter === 'reseller_users'
                              ? `RESELLER USERS${selectedResellerFilter ? ` // ${selectedResellerFilter}` : ''}`
                              : 'ALL USER ACCOUNTS (DIRECT & RESELLER)'}
                        </h3>
                        {selectedResellerFilter && (
                          <button className="btn secondary" onClick={() => setSelectedResellerFilter(null)}>CLEAR RESELLER FILTER</button>
                        )}
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>USER SLUG</th><th>EMAIL</th><th>ACCOUNT OWNER</th><th>KVM POOL</th><th>UID</th><th>RAM QUOTA</th><th>STATUS</th><th>ACTION</th></tr></thead>
                          <tbody>
                            {demoTenants
                              .filter((t) => {
                                if (userMgmtFilter === 'direct_users' && t.ownerType !== 'direct') return false;
                                if (userMgmtFilter === 'reseller_users' && t.ownerType !== 'reseller') return false;
                                if (selectedResellerFilter && t.resellerName !== selectedResellerFilter) return false;
                                if (userMgmtSearch) {
                                  const q = userMgmtSearch.toLowerCase();
                                  return t.slug.toLowerCase().includes(q) || t.email.toLowerCase().includes(q) || (t.resellerName ?? 'admin').toLowerCase().includes(q);
                                }
                                return true;
                              })
                              .map((t) => (
                                <tr key={t.slug}>
                                  <td><strong>{t.slug}</strong></td>
                                  <td>{t.email}</td>
                                  <td>
                                    {t.ownerType === 'direct' ? (
                                      <span className="tag">ADMIN (DIRECT)</span>
                                    ) : (
                                      <span className="tag ok">RESELLER: {t.resellerName}</span>
                                    )}
                                  </td>
                                  <td><code>{t.kvmPool}</code></td>
                                  <td>{t.uid}</td>
                                  <td style={{ width: 140 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <div className="meter-track"><div style={{ width: `${t.ramPct}%`, background: 'var(--text)' }} /></div>
                                      <span>{t.ramPct}%</span>
                                    </div>
                                  </td>
                                  <td><span className={`tag ${t.status === 'active' ? 'ok' : 'err'}`}>{t.status}</span></td>
                                  <td>
                                    <button
                                      className={t.status === 'active' ? 'btn danger' : 'btn secondary'}
                                      onClick={() => {
                                        const nextStatus = t.status === 'active' ? 'suspended' : 'active';
                                        setDemoTenants((p) => p.map((x) => (x.slug === t.slug ? { ...x, status: nextStatus } : x)));
                                        setDemoToast(`User ${t.slug} -> ${nextStatus}`);
                                      }}
                                    >
                                      {t.status === 'active' ? 'SUSPEND' : 'RESTORE'}
                                    </button>
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {(userMgmtFilter === 'all' || userMgmtFilter === 'kvm') && (
                    <div className="panel">
                      <div className="panel-header"><h3 className="panel-title">KVM HOSTS &amp; VM POOLS</h3></div>
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>RESOURCE</th><th>TYPE</th><th>OWNER / CAPACITY</th><th>STATUS</th></tr></thead>
                          <tbody>
                            {demoHosts.map((h) => <tr key={h.id}><td><strong>{h.name}</strong></td><td>KVM HOST</td><td>{h.specs}</td><td><span className="tag ok">{h.status}</span></td></tr>)}
                            {demoPools.map((p) => <tr key={p.id}><td><strong>{p.name}</strong></td><td>VM POOL ({p.type})</td><td>{p.owner}</td><td><span className="tag ok">{p.status}</span></td></tr>)}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="kpi-grid">
                    <div className="kpi-card">
                      <div className="kpi-label">RESELLER ACCOUNT</div>
                      <div className="kpi-val" style={{ fontSize: 18 }}>Cloud9 Agency</div>
                      <div className="kpi-sub">Status: ACTIVE // 2FA Enforced</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">MY USERS QUOTA</div>
                      <div className="kpi-val">{demoTenants.filter((t) => t.resellerName === 'Cloud9 Agency').length} / 20</div>
                      <div className="kpi-sub">Accounts under your Reseller pool</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">ASSIGNED KVM POOL</div>
                      <div className="kpi-val" style={{ fontSize: 18 }}>sd-pool-cloud9</div>
                      <div className="kpi-sub">Isolated Reseller VM Pool</div>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-header"><h3 className="panel-title">CREATE USER ACCOUNT (RESELLER)</h3></div>
                    <div className="panel-body">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const uid = 20000 + demoTenants.length;
                          setDemoTenants((p) => [
                            {
                              slug: tenantForm.slug,
                              email: tenantForm.email,
                              uid,
                              network: `sd-tenant-${tenantForm.slug}`,
                              apps: 0,
                              ramPct: 0,
                              status: 'active',
                              ownerType: 'reseller',
                              resellerName: 'Cloud9 Agency',
                              kvmPool: 'sd-pool-cloud9',
                            },
                            ...p,
                          ]);
                          setDemoToast(`Created user "${tenantForm.slug}" under Cloud9 Agency`);
                          setTenantForm({ slug: '', email: '', ramPct: 25, ownerReseller: 'direct' });
                        }}
                      >
                        <div className="grid-2">
                          <div><label>User Slug</label><input required placeholder="client-site" value={tenantForm.slug} onChange={(e) => setTenantForm({ ...tenantForm, slug: e.target.value })} /></div>
                          <div><label>Customer Email</label><input type="email" required placeholder="client@example.com" value={tenantForm.email} onChange={(e) => setTenantForm({ ...tenantForm, email: e.target.value })} /></div>
                        </div>
                        <div className="form-actions"><button type="submit" className="btn">+ CREATE USER</button></div>
                      </form>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-header"><h3 className="panel-title">MY USERS (CLOUD9 AGENCY)</h3></div>
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>USER SLUG</th><th>EMAIL</th><th>UID</th><th>DOCKER NET</th><th>RAM QUOTA</th><th>STATUS</th><th>ACTION</th></tr></thead>
                        <tbody>
                          {demoTenants
                            .filter((t) => t.resellerName === 'Cloud9 Agency')
                            .map((t) => (
                              <tr key={t.slug}>
                                <td><strong>{t.slug}</strong></td>
                                <td>{t.email}</td>
                                <td>{t.uid}</td>
                                <td>{t.network}</td>
                                <td style={{ width: 160 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <div className="meter-track"><div style={{ width: `${t.ramPct}%`, background: 'var(--text)' }} /></div>
                                    <span>{t.ramPct}%</span>
                                  </div>
                                </td>
                                <td><span className={`tag ${t.status === 'active' ? 'ok' : 'err'}`}>{t.status}</span></td>
                                <td>
                                  <button
                                    className={t.status === 'active' ? 'btn danger' : 'btn secondary'}
                                    onClick={() => {
                                      const nextStatus = t.status === 'active' ? 'suspended' : 'active';
                                      setDemoTenants((p) => p.map((x) => (x.slug === t.slug ? { ...x, status: nextStatus } : x)));
                                      setDemoToast(`User ${t.slug} -> ${nextStatus}`);
                                    }}
                                  >
                                    {t.status === 'active' ? 'SUSPEND' : 'RESTORE'}
                                  </button>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {section === 'infra' && (
            <div className="grid-2">
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">KVM DEDICATED HOSTS</h3></div>
                <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setDemoHosts((p) => [...p, { id: `h-${Date.now()}`, name: hostForm.name, specs: hostForm.specs, status: 'ONLINE' }]);
                      setHostForm({ name: '', specs: '16C / 64G / 1TB' });
                      setDemoToast('Registered KVM host');
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Host Name</label><input required placeholder="hel1-dedi-02" value={hostForm.name} onChange={(e) => setHostForm({ ...hostForm, name: e.target.value })} /></div>
                      <div><label>Specs</label><input required value={hostForm.specs} onChange={(e) => setHostForm({ ...hostForm, specs: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit" className="btn secondary">+ REGISTER HOST</button></div>
                  </form>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>HOST</th><th>CAPACITY</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {demoHosts.map((h) => (
                        <tr key={h.id}><td>{h.name}</td><td>{h.specs}</td><td><span className="tag ok">{h.status}</span></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">VM POOLS &amp; RESELLERS</h3></div>
                <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setDemoPools((p) => [...p, { id: `p-${Date.now()}`, name: poolForm.name, type: poolForm.type, owner: poolForm.owner || 'SERVERDESK', status: 'READY' }]);
                      setPoolForm({ name: '', type: 'RESELLER', owner: '' });
                      setDemoToast('Provisioned VM pool');
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Pool Name</label><input required placeholder="sd-pool-agency" value={poolForm.name} onChange={(e) => setPoolForm({ ...poolForm, name: e.target.value })} /></div>
                      <div><label>Assigned Reseller</label><input placeholder="Agency Name" value={poolForm.owner} onChange={(e) => setPoolForm({ ...poolForm, owner: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit" className="btn secondary">+ PROVISION POOL</button></div>
                  </form>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>POOL</th><th>TYPE</th><th>OWNER</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {demoPools.map((p) => (
                        <tr key={p.id}><td>{p.name}</td><td>{p.type}</td><td>{p.owner}</td><td><span className="tag ok">{p.status}</span></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {(section === 'mail-deliverability' || section === 'mail-routing' || section === 'mail-filters' || section === 'mail-import') && (
            <DemoEmailSuiteHub section={section} mailboxes={demoMailboxes} setToast={setDemoToast} />
          )}

          {section === 'mail' && (
            <>
              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">ROUNDCUBE WEBMAIL &amp; MAILBOXES</h3>
                  <button className="btn" onClick={() => setDemoToast('Roundcube Webmail opens at https://webmail.example.com')}>OPEN ROUNDCUBE</button>
                </div>
                <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const email = `${mailboxForm.local}@${mailboxForm.domain}`;
                      setDemoMailboxes((p) => [...p, { id: `m-${Date.now()}`, email, domain: mailboxForm.domain, quota: mailboxForm.quota, dns: 'MX/SPF/DKIM OK', status: 'ACTIVE' }]);
                      setMailboxForm({ ...mailboxForm, local: '', password: '' });
                      setDemoToast(`Created mailbox ${email}`);
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Local Part</label><input required placeholder="billing" value={mailboxForm.local} onChange={(e) => setMailboxForm({ ...mailboxForm, local: e.target.value })} /></div>
                      <div><label>Domain</label><input required value={mailboxForm.domain} onChange={(e) => setMailboxForm({ ...mailboxForm, domain: e.target.value })} /></div>
                      <div>
                        <label>Mailbox Password (min 10 chars)</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input type="password" required minLength={10} placeholder="••••••••••••" value={mailboxForm.password} onChange={(e) => setMailboxForm({ ...mailboxForm, password: e.target.value })} />
                          <button
                            type="button"
                            className="btn secondary"
                            title="Copy password"
                            style={{ marginBottom: 10, padding: '6px 10px' }}
                            disabled={!mailboxForm.password}
                            onClick={() => {
                              void navigator.clipboard?.writeText(mailboxForm.password);
                              setDemoToast('Password copied to clipboard');
                            }}
                          >
                            <i className="fa-regular fa-copy fa-fw" />
                          </button>
                          <button
                            type="button"
                            className="btn secondary"
                            style={{ marginBottom: 10, whiteSpace: 'nowrap' }}
                            onClick={() => {
                              setPwGenModal({ open: true, password: generateRandomPassword(), copied: false, consent: false });
                            }}
                          >
                            GENERATE
                          </button>
                        </div>
                      </div>
                      <div>
                        <label>Mailbox Quota</label>
                        <select value={mailboxForm.quota} onChange={(e) => setMailboxForm({ ...mailboxForm, quota: e.target.value })}>
                          <option value="512 MB">512 MB</option>
                          <option value="1024 MB">1024 MB (1 GB)</option>
                          <option value="2048 MB">2048 MB (2 GB)</option>
                          <option value="5120 MB">5120 MB (5 GB)</option>
                        </select>
                      </div>
                    </div>
                    <div className="form-actions"><button type="submit" className="btn secondary">+ CREATE MAILBOX</button></div>
                  </form>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>MAILBOX</th><th>DOMAIN</th><th>QUOTA</th><th>DELIVERABILITY (MX/SPF/DKIM/DMARC)</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {demoMailboxes.map((m) => (
                        <tr key={m.id}>
                          <td>{m.email}</td><td>{m.domain}</td><td>{m.quota}</td>
                          <td><span className="tag ok">{m.dns}</span></td>
                          <td><span className="tag ok">{m.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid-2">
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">AUTORESPONDERS</h3></div>
                  <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setDemoAutoresponders((p) => [...p, { id: `ar-${Date.now()}`, mailbox: arForm.mailbox, subject: arForm.subject, status: 'ENABLED' }]);
                        setArForm({ ...arForm, subject: '' });
                        setDemoToast('Saved autoresponder');
                      }}
                    >
                      <div className="grid-2">
                        <div><label>Mailbox</label><input required value={arForm.mailbox} onChange={(e) => setArForm({ ...arForm, mailbox: e.target.value })} /></div>
                        <div><label>Subject</label><input required placeholder="Out of office" value={arForm.subject} onChange={(e) => setArForm({ ...arForm, subject: e.target.value })} /></div>
                      </div>
                      <div className="form-actions"><button type="submit" className="btn secondary">+ ADD AUTORESPONDER</button></div>
                    </form>
                  </div>
                  <table>
                    <thead><tr><th>MAILBOX</th><th>SUBJECT</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {demoAutoresponders.map((a) => (
                        <tr key={a.id}><td>{a.mailbox}</td><td>{a.subject}</td><td><span className="tag ok">{a.status}</span></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">TRACK DELIVERY (SMTP LOGS)</h3></div>
                  <table>
                    <thead><tr><th>TIME</th><th>RECIPIENT</th><th>RESULT</th></tr></thead>
                    <tbody>
                      <tr><td>14:02</td><td>buyer@gmail.com</td><td><span className="tag ok">250 SENT</span></td></tr>
                      <tr><td>13:51</td><td>invalid@bad-domain.tld</td><td><span className="tag err">550 BOUNCE</span></td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {section === 'ssl' && (
            <div className="panel">
              <div className="panel-header">
                <h3 className="panel-title"><i className="fa-solid fa-lock fa-fw" /> LET&apos;S ENCRYPT SSL &amp; HTTPS</h3>
                <span className="tag ok">CADDY ACME AUTO-RENEW</span>
              </div>
              <div className="panel-body">
                {sslMsg && (
                  <div className="toast-bar" style={{ marginBottom: 12, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
                    <span>{sslMsg}</span>
                    <button className="btn secondary" onClick={() => setSslMsg(null)}>DISMISS</button>
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setDemoSslDomains((prev) => {
                      const exists = prev.some((d) => d.domain === sslIssueDomain);
                      const updated = prev.map((d) =>
                        d.domain === sslIssueDomain
                          ? { ...d, challenge: sslChallenge, forceHttps: sslForceHttps, status: 'ACTIVE', expires: '90 days' }
                          : d,
                      );
                      return exists
                        ? updated
                        : [...updated, { domain: sslIssueDomain, app: 'custom', challenge: sslChallenge, forceHttps: sslForceHttps, status: 'ACTIVE', expires: '90 days' }];
                    });
                    setSslMsg(`Issued Let's Encrypt SSL (${sslChallenge}) & enabled HTTPS for ${sslIssueDomain}`);
                  }}
                  style={{ marginBottom: 16 }}
                >
                  <div className="grid-2">
                    <div>
                      <label>Hosted Domain</label>
                      <input required value={sslIssueDomain} onChange={(e) => setSslIssueDomain(e.target.value)} />
                    </div>
                    <div>
                      <label>ACME Challenge</label>
                      <select value={sslChallenge} onChange={(e) => setSslChallenge(e.target.value as 'HTTP-01' | 'DNS-01')}>
                        <option value="HTTP-01">HTTP-01 (Automatic)</option>
                        <option value="DNS-01">DNS-01 (Wildcard / Proxied)</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 0 }}>
                      <input
                        type="checkbox"
                        checked={sslForceHttps}
                        onChange={(e) => setSslForceHttps(e.target.checked)}
                        style={{ width: 'auto', margin: 0 }}
                      />
                      FORCE HTTPS REDIRECT (HTTP → HTTPS)
                    </label>
                    <button type="submit" className="btn">
                      <i className="fa-solid fa-certificate fa-fw" /> ISSUE LET&apos;S ENCRYPT SSL
                    </button>
                  </div>
                </form>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>DOMAIN</th><th>APP</th><th>CHALLENGE</th><th>FORCE HTTPS</th><th>STATUS</th><th>EXPIRY</th><th>ACTION</th></tr>
                    </thead>
                    <tbody>
                      {demoSslDomains.map((d) => (
                        <tr key={d.domain}>
                          <td><strong>{d.domain}</strong></td>
                          <td>{d.app}</td>
                          <td>{d.challenge}</td>
                          <td>{d.forceHttps ? 'ON' : 'OFF'}</td>
                          <td><span className={`tag ${d.status === 'ACTIVE' ? 'ok' : 'warn'}`}>{d.status}</span></td>
                          <td>{d.expires}</td>
                          <td>
                            <button
                              className="btn secondary"
                              onClick={() => {
                                setDemoSslDomains((prev) =>
                                  prev.map((x) => (x.domain === d.domain ? { ...x, status: 'ACTIVE', forceHttps: true, expires: '90 days' } : x)),
                                );
                                setSslMsg(`Renewed Let's Encrypt certificate for ${d.domain}`);
                              }}
                            >
                              {d.status === 'ACTIVE' ? 'RENEW' : 'ENABLE HTTPS'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {section === 'security' && (
            <div className="grid-2">
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">SCOPED API TOKENS</h3></div>
                <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const prefix = `sd_pat_${Math.random().toString(16).slice(2, 6)}`;
                      setDemoTokens((p) => [{ id: `t-${Date.now()}`, name: tokenForm.name, prefix, scopes: tokenForm.scopes, expires: tokenForm.expires }, ...p]);
                      setTokenForm({ ...tokenForm, name: '' });
                      setDemoToast(`Generated API token ${prefix}••••`);
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Token Name</label><input required placeholder="vercel-ci" value={tokenForm.name} onChange={(e) => setTokenForm({ ...tokenForm, name: e.target.value })} /></div>
                      <div><label>Scopes</label><input required value={tokenForm.scopes} onChange={(e) => setTokenForm({ ...tokenForm, scopes: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit" className="btn secondary">+ NEW TOKEN</button></div>
                  </form>
                </div>
                <table>
                  <thead><tr><th>NAME</th><th>PREFIX</th><th>SCOPES</th><th>EXPIRES</th></tr></thead>
                  <tbody>
                    {demoTokens.map((t) => (
                      <tr key={t.id}><td>{t.name}</td><td><code>{t.prefix}</code></td><td>{t.scopes}</td><td>{t.expires}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">IP BLOCKER</h3></div>
                <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setDemoIpRules((p) => [{ id: `ip-${Date.now()}`, cidr: ipForm.cidr, action: 'DENY', note: ipForm.note || 'Blocked' }, ...p]);
                      setIpForm({ cidr: '', note: '' });
                      setDemoToast('Added IP Blocker rule');
                    }}
                  >
                    <div className="grid-2">
                      <div><label>IP / CIDR</label><input required placeholder="203.0.113.0/24" value={ipForm.cidr} onChange={(e) => setIpForm({ ...ipForm, cidr: e.target.value })} /></div>
                      <div><label>Note</label><input placeholder="Scanner" value={ipForm.note} onChange={(e) => setIpForm({ ...ipForm, note: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit" className="btn secondary">+ BLOCK IP</button></div>
                  </form>
                </div>
                <table>
                  <thead><tr><th>CIDR</th><th>ACTION</th><th>NOTE</th></tr></thead>
                  <tbody>
                    {demoIpRules.map((r) => (
                      <tr key={r.id}><td><code>{r.cidr}</code></td><td><span className="tag err">{r.action}</span></td><td>{r.note}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'server-status' && (roleView === 'owner' || roleView === 'reseller') && (
            <>
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">SERVER UPTIME</div>
                  <div className="kpi-val" style={{ fontSize: 18 }}>14d 06h 22m 19s</div>
                  <div className="kpi-sub">Booted: 2026-12-14 09:42 UTC</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">CPU LOAD (1M / 5M / 15M)</div>
                  <div className="kpi-val" style={{ fontSize: 18 }}>0.42 / 0.38 / 0.31</div>
                  <div className="kpi-sub">8 vCPU Cores // 5% Utilization</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">MEMORY USAGE</div>
                  <div className="kpi-val" style={{ fontSize: 18 }}>6.4 / 32.0 GB</div>
                  <div className="kpi-sub">20% Used // 25.6 GB Available</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">ROOT DISK USAGE</div>
                  <div className="kpi-val" style={{ fontSize: 18 }}>74.2 / 400 GB</div>
                  <div className="kpi-sub">19% Used // 325.8 GB Free</div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">SERVICE HEALTH &amp; UPTIME</h3>
                  <button className="btn secondary" onClick={() => setDemoToast('Refreshed live server status')}>
                    <i className="fa-solid fa-rotate fa-fw" /> REFRESH
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>SERVICE</th><th>SYSTEMD UNIT</th><th>UPTIME</th><th>STATUS</th></tr></thead>
                    <tbody>
                      <tr><td>Control Plane API</td><td><code>serverdesk-api</code></td><td>14d 06h 21m</td><td><span className="tag ok">RUNNING</span></td></tr>
                      <tr><td>PostgreSQL Database</td><td><code>postgresql</code></td><td>14d 06h 22m</td><td><span className="tag ok">RUNNING</span></td></tr>
                      <tr><td>Deployment Worker</td><td><code>serverdesk-worker</code></td><td>14d 06h 21m</td><td><span className="tag ok">RUNNING</span></td></tr>
                      <tr><td>Docker Engine</td><td><code>docker</code></td><td>14d 06h 22m</td><td><span className="tag ok">RUNNING</span></td></tr>
                      <tr><td>Caddy TLS / Reverse Proxy</td><td><code>caddy</code></td><td>14d 06h 22m</td><td><span className="tag ok">RUNNING</span></td></tr>
                      <tr><td>Redis Queue / Cache</td><td><code>redis-server</code></td><td>14d 06h 22m</td><td><span className="tag ok">RUNNING</span></td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {section === 'server-info' && roleView === 'owner' && (
            <>
              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">SERVER HARDWARE &amp; OS INFORMATION (DIRECT)</h3>
                  <button className="btn secondary" onClick={() => setDemoToast('Polled hardware & OS telemetry from server')}>
                    <i className="fa-solid fa-rotate fa-fw" /> REFRESH HARDWARE
                  </button>
                </div>
                <div className="grid-2" style={{ padding: 16 }}>
                  <table>
                    <tbody>
                      <tr><td style={{ color: 'var(--muted)', width: 170 }}>HOSTNAME</td><td><strong>panel.serverdesk.io</strong></td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>OS DISTRO</td><td>Ubuntu 24.04.2 LTS (Noble Numbat)</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>KERNEL</td><td>6.8.0-51-generic (x86_64)</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>VIRTUALIZATION</td><td>KVM / Bare-Metal Hypervisor</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>UPTIME</td><td>14d 06h 22m 19s</td></tr>
                    </tbody>
                  </table>
                  <table>
                    <tbody>
                      <tr><td style={{ color: 'var(--muted)', width: 170 }}>CPU MODEL</td><td><strong>AMD EPYC 7543P (8 vCPU)</strong></td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>CPU CLOCK</td><td>2800 MHz // Load: 0.42 0.38 0.31</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>RAM (PHYSICAL)</td><td>32,768 MB (Used: 6,554 MB / Avail: 26,214 MB)</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>SWAP</td><td>4,096 MB (Used: 0 MB)</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>GPU / GRAPHICS</td><td>NVIDIA L4 (24,576 MiB VRAM // Driver 550.90)</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid-2">
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">PHYSICAL STORAGE (SSD / NVMe / HDD)</h3></div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>DEVICE</th><th>TYPE</th><th>MODEL</th><th>SIZE</th><th>TRANSPORT</th></tr></thead>
                      <tbody>
                        <tr><td><code>/dev/nvme0n1</code></td><td><span className="tag ok">NVMe SSD</span></td><td>Samsung PM9A3 960GB</td><td>400G</td><td>NVME</td></tr>
                        <tr><td><code>/dev/sda</code></td><td><span className="tag">HDD</span></td><td>HGST Ultrastar 4TB</td><td>2.0T</td><td>SATA</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">FILESYSTEM MOUNTS &amp; DISK USAGE</h3></div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>MOUNT</th><th>FILESYSTEM</th><th>USED / TOTAL</th><th>AVAIL</th><th>USE %</th></tr></thead>
                      <tbody>
                        <tr><td><code>/</code></td><td><code>/dev/nvme0n1p2</code></td><td>74.2 / 400.0 GB</td><td>325.8 GB</td><td>19%</td></tr>
                        <tr><td><code>/var/lib/serverdesk/backups</code></td><td><code>/dev/sda1</code></td><td>310.0 / 2000.0 GB</td><td>1690.0 GB</td><td>16%</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">NETWORK INTERFACES</h3></div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>INTERFACE</th><th>FAMILY</th><th>ADDRESS</th><th>MAC</th></tr></thead>
                    <tbody>
                      <tr><td><code>eth0</code></td><td>IPv4</td><td><code>85.17.61.144</code></td><td><code>52:54:00:8a:1c:40</code></td></tr>
                      <tr><td><code>eth0</code></td><td>IPv6</td><td><code>2a01:4f8:1c17:4102::1</code></td><td><code>52:54:00:8a:1c:40</code></td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {(section === 'projects' || section === 'services' || section === 'storages' || section === 'notifications' || section === 'terminal') && (
            <DemoPlatformHub section={section} setToast={setDemoToast} />
          )}

          {(section === 'pkg-add' || section === 'pkg-delete' || section === 'pkg-edit' || section === 'pkg-features') && roleView !== 'customer' && (
            <DemoPackagesHub
              section={section}
              roleView={roleView}
              resellers={demoResellers}
              users={demoTenants}
              setToast={setDemoToast}
            />
          )}

          {(section === 'registries' || section === 'tunnels' || section === 'observability' || section === 'enterprise-sec') && (
            <DemoEnterpriseHub section={section} apps={demoApps} setToast={setDemoToast} />
          )}

          {(section === 'backups' || section === 'backup-s3' || section === 'backup-audit') && (
            <DemoBackupHub
              section={section}
              resellers={demoResellers}
              users={demoTenants}
              apps={demoApps}
              setToast={setDemoToast}
            />
          )}

          {section === 'ops' && (
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">TRACK DNS &amp; SYSTEM AUDIT LOG</h3></div>
              <div className="panel-body">
                <div className="grid-2" style={{ marginBottom: 8 }}>
                  <div><label>Domain to Track</label><input value={dnsQuery} onChange={(e) => setDnsQuery(e.target.value)} /></div>
                </div>
                <div className="log-box" style={{ marginBottom: 12 }}>
                  TRACK DNS // {dnsQuery || 'store.acme.com'}{'\n'}A: 85.17.61.144 | MX: 10 mail.serverdesk.io | SPF: v=spf1 mx -all
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>TIME</th><th>ACTION</th><th>TARGET</th></tr></thead>
                  <tbody>
                    <tr><td>13:40</td><td>app.deploy_queued</td><td>acme-storefront</td></tr>
                    <tr><td>12:15</td><td>security.ip_rule_added</td><td>185.220.101.0/24</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'profile' && (
            <>
              {demoProfileMsg && (
                <div className="toast-bar" style={{ marginBottom: 16, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
                  <span>{demoProfileMsg}</span>
                  <button className="btn secondary" onClick={() => setDemoProfileMsg(null)}>DISMISS</button>
                </div>
              )}
              <div className="grid-2">
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">CONTACT INFORMATION</h3></div>
                  <div className="panel-body">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setDemoProfileMsg('Saved contact information');
                      }}
                    >
                      <div className="grid-2">
                        <div><label>First Name</label><input required value={demoProfile.firstName} onChange={(e) => setDemoProfile({ ...demoProfile, firstName: e.target.value })} /></div>
                        <div><label>Last Name</label><input required value={demoProfile.lastName} onChange={(e) => setDemoProfile({ ...demoProfile, lastName: e.target.value })} /></div>
                        <div><label>Email</label><input readOnly value={demoProfile.email} /></div>
                        <div><label>Mobile No</label><input value={demoProfile.mobileNo} onChange={(e) => setDemoProfile({ ...demoProfile, mobileNo: e.target.value })} /></div>
                        <div><label>Address</label><input value={demoProfile.address} onChange={(e) => setDemoProfile({ ...demoProfile, address: e.target.value })} /></div>
                        <div><label>Postal Code</label><input value={demoProfile.postalCode} onChange={(e) => setDemoProfile({ ...demoProfile, postalCode: e.target.value })} /></div>
                        <div><label>Country</label><input value={demoProfile.country} onChange={(e) => setDemoProfile({ ...demoProfile, country: e.target.value })} /></div>
                        <div><label>Language</label><input value={demoProfile.language} onChange={(e) => setDemoProfile({ ...demoProfile, language: e.target.value })} /></div>
                      </div>
                      <div className="form-actions"><button type="submit" className="btn"><i className="fa-solid fa-floppy-disk fa-fw" /> SAVE PROFILE</button></div>
                    </form>
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header">
                    <h3 className="panel-title">TWO-FACTOR AUTHENTICATION (2FA)</h3>
                    <span className={`tag ${demo2faEnabled ? 'ok' : 'warn'}`}>
                      {demo2faEnabled ? 'ENABLED' : 'DISABLED'}
                    </span>
                  </div>
                  <div className="panel-body">
                    <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 0 }}>
                      TOTP authenticator protection is {roleView === 'customer' ? 'optional for customer accounts' : `mandatory for ${roleView} accounts`}.
                    </p>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
                      <TotpQrCode
                        otpauthUri={`otpauth://totp/ServerDesk:${encodeURIComponent(demoProfile.email)}?secret=JBSWY3DPEHPK3PXP&issuer=ServerDesk`}
                        size={140}
                      />
                      <div className="log-box" style={{ flex: 1, minWidth: 220 }}>
                        SETUP KEY: JBSW Y3DP EHPK 3PXP{'\n'}ISSUER: ServerDesk ({demoProfile.email})
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button
                        className="btn"
                        onClick={() => {
                          setDemo2faCodes(['K9M2-P4X7-Q8W1', 'B3N6-R5T2-V7Y4', 'D8F1-H9J3-L6Z5', 'C2V4-M7N9-P1Q3']);
                          setDemoProfileMsg('Generated fresh single-use recovery codes');
                        }}
                      >
                        <i className="fa-solid fa-key fa-fw" /> REGENERATE RECOVERY CODES
                      </button>
                      {roleView === 'customer' && (
                        <button
                          className="btn secondary"
                          onClick={() => {
                            setDemo2faEnabled((v) => !v);
                            setDemoProfileMsg(demo2faEnabled ? '2FA disabled' : '2FA enabled');
                          }}
                        >
                          {demo2faEnabled ? 'DISABLE 2FA' : 'ENABLE 2FA'}
                        </button>
                      )}
                    </div>
                    {demo2faCodes && (
                      <div className="log-box" style={{ marginTop: 12 }}>
                        {demo2faCodes.join('\n')}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid-2">
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">CHANGE PASSWORD</h3></div>
                  <div className="panel-body">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setDemoProfileMsg('Password updated');
                      }}
                    >
                      <label>Current Password</label><input type="password" required placeholder="••••••••••••" />
                      <label>New Password (min 12 chars)</label><input type="password" required minLength={12} placeholder="••••••••••••" />
                      <button type="submit" className="btn"><i className="fa-solid fa-lock fa-fw" /> UPDATE PASSWORD</button>
                    </form>
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">ACTIVE SESSIONS</h3></div>
                  <table>
                    <thead><tr><th>IP ADDRESS</th><th>CLIENT</th><th>STATUS</th></tr></thead>
                    <tbody>
                      <tr><td>161.248.243.17</td><td>Chrome / macOS</td><td><span className="tag ok">CURRENT</span></td></tr>
                      <tr><td>192.168.1.44</td><td>Firefox / Ubuntu</td><td><button className="btn danger" onClick={() => setDemoProfileMsg('Session revoked')}>REVOKE</button></td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {section === 'wizard' && (
            <div className="panel" style={{ maxWidth: 680 }}>
              <div className="panel-header">
                <h3 className="panel-title">SETUP WIZARD // STEP {wizardStep} OF 3</h3>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn secondary" onClick={() => setWizardStep(1)}>OWNER</button>
                  <button className="btn secondary" onClick={() => setWizardStep(2)}>2FA</button>
                  <button className="btn secondary" onClick={() => setWizardStep(3)}>HTTPS</button>
                </div>
              </div>
              <div className="panel-body">
                {wizardStep === 1 && (
                  <div className="grid-2">
                    <div><label>NAME</label><input readOnly value="Alex Mercer" /></div>
                    <div><label>EMAIL (FORGOT PASSWORD)</label><input readOnly value="owner@serverdesk.io" /></div>
                    <div><label>USERNAME (FIXED)</label><input readOnly value="root" style={{ opacity: 0.75, cursor: 'not-allowed' }} /></div>
                    <div><label>ROOT PASSWORD</label><input readOnly type="password" value="••••••••••••" /></div>
                    <div><label>CANONICAL HOSTNAME</label><input readOnly value="panel.serverdesk.io" /></div>
                    <div><label>APPS BASE DOMAIN</label><input readOnly value="apps.serverdesk.io" /></div>
                  </div>
                )}
                {wizardStep === 2 && (
                  <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                    <TotpQrCode
                      otpauthUri="otpauth://totp/ServerDesk:owner%40serverdesk.io?secret=JBSWY3DPEHPK3PXP&issuer=ServerDesk"
                      size={140}
                    />
                    <div className="log-box" style={{ flex: 1, minWidth: 220 }}>
                      TOTP SECRET: JBSW Y3DP EHPK 3PXP{'\n'}RECOVERY: ABCD-EFGH-IJKL // MNOP-QRST-UVWX
                    </div>
                  </div>
                )}
                {wizardStep === 3 && (
                  <div className="log-box">
                    [OK] LETSENCRYPT TLS VERIFIED FOR HTTPS://PANEL.SERVERDESK.IO{'\n'}[OK] SETUP LISTENER REMOVED
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
        {pwGenModal.open && (
          <div className="modal-backdrop" onClick={() => setPwGenModal((m) => ({ ...m, open: false }))}>
            <div className="panel modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
              <div className="panel-header">
                <h3 className="panel-title">CONFIRM GENERATED PASSWORD</h3>
                <button className="btn secondary" onClick={() => setPwGenModal((m) => ({ ...m, open: false }))}>CLOSE</button>
              </div>
              <div className="panel-body">
                <p style={{ color: 'var(--muted)', marginBottom: 10 }}>
                  Copy this generated password to a safe place before using it.
                </p>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
                  <input readOnly value={pwGenModal.password} style={{ marginBottom: 0, fontFamily: 'monospace', fontWeight: 600 }} />
                  <button
                    type="button"
                    className="btn secondary"
                    style={{ whiteSpace: 'nowrap' }}
                    onClick={() => {
                      void navigator.clipboard?.writeText(pwGenModal.password);
                      setPwGenModal((m) => ({ ...m, copied: true }));
                    }}
                  >
                    <i className="fa-regular fa-copy fa-fw" /> {pwGenModal.copied ? 'COPIED' : 'COPY PASSWORD'}
                  </button>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, cursor: 'pointer', textTransform: 'none', letterSpacing: 0, fontSize: 12, color: 'var(--text)' }}>
                  <input
                    type="checkbox"
                    style={{ width: 'auto', margin: 0 }}
                    checked={pwGenModal.consent}
                    onChange={(e) => setPwGenModal((m) => ({ ...m, consent: e.target.checked }))}
                  />
                  I have copied this password in a safe place.
                </label>
                <div className="form-actions">
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      setPwGenModal({ open: true, password: generateRandomPassword(), copied: false, consent: false });
                    }}
                  >
                    REGENERATE
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={!pwGenModal.consent}
                    onClick={() => {
                      setMailboxForm((f) => ({ ...f, password: pwGenModal.password }));
                      setPwGenModal({ open: false, password: '', copied: false, consent: false });
                    }}
                  >
                    USE PASSWORD
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        <footer className="panel-footer">
          <span>SERVERDESK CONTROL PANEL // v0.1.0 (DEMO)</span>
          <span>&copy; 2026 SERVERDESK. ALL RIGHTS RESERVED.</span>
        </footer>
      </div>
    </div>
  );
}
