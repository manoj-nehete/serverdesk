import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarSeriesChart, TimeSeriesChart } from './TelemetryCharts.tsx';
import { FileManager } from './FileManager.tsx';
import { CodeEditorTab } from './CodeEditorTab.tsx';
import { TotpQrCode } from './TotpQrCode.tsx';
import { DatabaseManager } from './DatabaseManager.tsx';
import { PlatformHub } from './PlatformHub.tsx';
import { FileRestoration } from './FileRestoration.tsx';
import { BackupHub } from './BackupHub.tsx';
import { EnterpriseHub } from './EnterpriseHub.tsx';
import { PackagesHub } from './PackagesHub.tsx';
import { EmailSuiteHub } from './EmailSuiteHub.tsx';

interface SetupStatus {
  setupCompleted: boolean;
  ownerCreated: boolean;
  panelAddress: string | null;
  appsBaseDomain: string;
}

interface AuthUser {
  id: string;
  email: string;
  role: string;
  firstName: string;
  lastName: string;
  totpEnabled: boolean;
  mustEnroll2fa: boolean;
}

interface Tenant {
  id: string;
  name: string;
  slug: string;
  resellerId?: string | null;
  vmPoolId?: string | null;
  ownerEmail?: string;
  linuxUid: number;
  dockerNetwork: string;
  cpuLimitMillicores: number;
  memoryLimitMb: number;
  status: string;
}

interface AppItem {
  id: string;
  tenantId: string;
  tenantSlug: string;
  name: string;
  slug: string;
  appType: string;
  nodeVersion: string;
  gitUrl: string;
  branch: string;
  startCommand: string;
  port: number;
  subdomainHost: string;
  activeReleaseId: string | null;
  status: string;
}

interface AppDomain {
  id: string;
  domain: string;
  pathPrefix: string;
  dnsVerified: boolean;
  tlsStatus: string;
}

interface Release {
  id: string;
  commitSha: string | null;
  commitMessage: string | null;
  status: string;
  buildLog: string;
  runtimeLog: string;
  errorMessage: string | null;
  createdAt: string;
}

interface KvmHost {
  id: string;
  name: string;
  hostname: string;
  totalCpuCores: number;
  totalRamMb: number;
  totalDiskGb: number;
  status: string;
}

interface VmPool {
  id: string;
  name: string;
  poolType: string;
  vcpuCount: number;
  ramMb: number;
  diskGb: number;
  vmName: string | null;
  status: string;
}

interface Reseller {
  id: string;
  companyName: string;
  email: string;
  maxTenants: number;
  status: string;
}

interface MailConfig {
  configured: boolean;
  imapHost?: string;
  smtpHost?: string;
  webmailUrl?: string;
  mailHostname?: string;
  verified?: boolean;
}

interface MailDomain {
  id: string;
  domain: string;
  maxMailboxes: number;
  status: string;
}

interface Mailbox {
  id: string;
  email: string;
  name: string;
  quotaMb: number;
  status: string;
}

interface BackupItem {
  id: string;
  scope: string;
  archivePath: string | null;
  sizeBytes: number | null;
  verified: boolean;
  status: string;
  createdAt: string;
}

interface SystemHealth {
  hostname?: string;
  os?: string;
  panelVersion?: string;
  loadAvg: number[];
  totalMemMb: number;
  freeMemMb: number;
  freeDiskGb: number;
  uptimeSeconds: number;
  nodeVersion: string;
}

interface ApiTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  expiresAt: string;
}

interface IpRuleItem {
  id: string;
  cidr: string;
  action: string;
  note: string | null;
}

interface CronJobItem {
  id: string;
  appId: string;
  schedule: string;
  command: string;
  enabled: boolean;
}

interface RedirectItem {
  id: string;
  sourcePath: string;
  targetUrl: string;
  statusCode: number;
}

interface AuditEvent {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  createdAt: string;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

type DashboardTab = 'overview' | 'projects' | 'apps' | 'services' | 'registries' | 'observability' | 'files' | 'file-restore' | 'databases' | 'storages' | 'backups' | 'backup-s3' | 'backup-audit' | 'ssl' | 'tunnels' | 'tenants' | 'pkg-add' | 'pkg-delete' | 'pkg-edit' | 'pkg-features' | 'infra' | 'mail' | 'mail-deliverability' | 'mail-routing' | 'mail-filters' | 'mail-import' | 'security' | 'enterprise-sec' | 'notifications' | 'server-info' | 'server-status' | 'terminal' | 'ops' | 'profile';
type Theme = 'light' | 'dark';

interface SearchEntry {
  id: string;
  label: string;
  detail: string;
  category: 'APP' | 'ACCOUNT' | 'SETTING' | 'MAIL' | 'INFRA' | 'OPS';
  keywords: string;
  action: () => void;
}

function generateRandomPassword(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_';
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const editorAppId = params.get('editor') === '1' ? params.get('appId') : null;
  const editorPath = params.get('editor') === '1' ? params.get('path') : null;
  if (editorAppId && editorPath) {
    return <CodeEditorTab appId={editorAppId} filePath={editorPath} />;
  }
  const fmNewTabAppId = params.get('fileManager') === '1' ? params.get('appId') : null;
  if (fmNewTabAppId) {
    const savedTheme = localStorage.getItem('sd_theme') === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    return (
      <div style={{ padding: 16, minHeight: '100vh', background: 'var(--bg)' }}>
        <FileManager apps={[]} initialAppId={fmNewTabAppId} standalone />
      </div>
    );
  }

  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('sd_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchIdx, setSearchIdx] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('sd_open_groups');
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
      localStorage.setItem('sd_open_groups', JSON.stringify(openGroups));
    } catch {
      // ignore
    }
  }, [openGroups]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [lastLoginIp, setLastLoginIp] = useState<string>('-');
  const [twoFactorVerified, setTwoFactorVerified] = useState(false);

  const [setupForm, setSetupForm] = useState({
    setupToken: '',
    name: '',
    email: '',
    username: 'root',
    password: '',
    panelAddress: 'panel.example.com',
    panelAddressType: 'hostname' as 'hostname' | 'ip',
    appsBaseDomain: 'apps.example.com',
  });
  const [enrollData, setEnrollData] = useState<{ manualKey: string; otpauthUri: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [loginForm, setLoginForm] = useState({ identifier: 'root', password: '' });

  const [tab, setTab] = useState<DashboardTab>('overview');
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [apps, setApps] = useState<AppItem[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [releases, setReleases] = useState<Release[]>([]);
  const [appDomains, setAppDomains] = useState<AppDomain[]>([]);
  const [liveLog, setLiveLog] = useState('');

  const [hosts, setHosts] = useState<KvmHost[]>([]);
  const [pools, setPools] = useState<VmPool[]>([]);
  const [resellers, setResellers] = useState<Reseller[]>([]);
  const [myReseller, setMyReseller] = useState<{
    id: string;
    companyName: string;
    vmPoolId: string;
    maxTenants: number;
    status: string;
    poolName: string | null;
  } | null>(null);
  const [userMgmtFilter, setUserMgmtFilter] = useState<'all' | 'resellers' | 'reseller_users' | 'direct_users' | 'kvm'>('all');
  const [userMgmtSearch, setUserMgmtSearch] = useState('');
  const [selectedResellerId, setSelectedResellerId] = useState<string | null>(null);
  const [mailConfig, setMailConfig] = useState<MailConfig>({ configured: false });
  const [mailDomains, setMailDomains] = useState<MailDomain[]>([]);
  const [mailboxes, setMailboxes] = useState<Mailbox[]>([]);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [serverStatus, setServerStatus] = useState<{
    uptimeSeconds: number;
    uptimeFormatted: string;
    bootedAt: string;
    loadAvg: number[];
    cpuCores: number;
    cpuUsagePct: number;
    totalMemMb: number;
    usedMemMb: number;
    freeMemMb: number;
    memUsagePct: number;
    diskTotalGb: number;
    diskUsedGb: number;
    diskFreeGb: number;
    diskUsagePct: number;
    services: { name: string; unit: string; status: string }[];
  } | null>(null);
  const [serverInfo, setServerInfo] = useState<{
    hostname: string;
    os: string;
    kernel: string;
    arch: string;
    virtualization: string;
    uptimeSeconds: number;
    uptimeFormatted: string;
    nodeVersion: string;
    cpu: { model: string; cores: number; speedMhz: number; loadAvg: number[] };
    memory: { totalMb: number; usedMb: number; availableMb: number; swapTotalMb: number; swapUsedMb: number };
    disks: { name: string; mediaType: string; size: string; model: string; transport: string }[];
    filesystems: { filesystem: string; mount: string; totalGb: number; usedGb: number; availGb: number; usePct: string }[];
    gpus: { vendor: string; model: string; vram: string; driver: string }[];
    networkInterfaces: { iface: string; family: string; address: string; mac: string }[];
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditEvent[]>([]);
  const [apiTokens, setApiTokens] = useState<ApiTokenItem[]>([]);
  const [createdRawToken, setCreatedRawToken] = useState<string | null>(null);
  const [ipRules, setIpRules] = useState<IpRuleItem[]>([]);
  const [cronJobs, setCronJobs] = useState<CronJobItem[]>([]);
  const [redirects, setRedirects] = useState<RedirectItem[]>([]);
  const [deliverability, setDeliverability] = useState<string>('');
  const [sslInfo, setSslInfo] = useState<string>('');
  const [dnsLookupResult, setDnsLookupResult] = useState<string>('');
  const [tokenForm, setTokenForm] = useState({ name: '', expiresInDays: 90 });
  const [ipRuleForm, setIpRuleForm] = useState({ cidr: '', action: 'deny', note: '' });
  const [cronForm, setCronForm] = useState({ appId: '', schedule: '0 2 * * *', command: '' });
  const [redirectForm, setRedirectForm] = useState({ sourcePath: '/old', targetUrl: 'https://example.com', statusCode: 301 });
  const [dnsQuery, setDnsQuery] = useState('');
  const [sslDomainQuery, setSslDomainQuery] = useState('');
  const [sslDomainsList, setSslDomainsList] = useState<{ id: string; domain: string; appName: string; kind: string; dnsVerified: boolean; tlsStatus: string }[]>([]);
  const [sslIssueForm, setSslIssueForm] = useState({ domain: '', challengeType: 'http-01' as 'http-01' | 'dns-01' });
  const [sslIssueMsg, setSslIssueMsg] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    mobileNo: '',
    address: '',
    postalCode: '',
    country: '',
    totpEnabled: false,
  });
  const [activeSessions, setActiveSessions] = useState<{ id: string; ipAddress: string | null; userAgent: string | null; isCurrent: boolean }[]>([]);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [profileEnrollData, setProfileEnrollData] = useState<{ manualKey: string; otpauthUri: string } | null>(null);
  const [profile2faCode, setProfile2faCode] = useState('');
  const [profileRecoveryCodes, setProfileRecoveryCodes] = useState<string[] | null>(null);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [fmAppId, setFmAppId] = useState('');
  const [fmPath, setFmPath] = useState('');
  const [fmEntries, setFmEntries] = useState<{ name: string; type: 'dir' | 'file'; size: number }[]>([]);
  const [fmOpenFile, setFmOpenFile] = useState<string | null>(null);
  const [fmCode, setFmCode] = useState('');
  const [fmSyntax, setFmSyntax] = useState<{ valid: boolean; errors: { line: number; column: number; message: string }[] }>({ valid: true, errors: [] });
  const [fmStatus, setFmStatus] = useState<string | null>(null);

  const [tenantForm, setTenantForm] = useState({
    name: '',
    slug: '',
    email: '',
    password: '',
    memoryLimitMb: 512,
    cpuLimitMillicores: 1000,
    resellerId: '',
  });
  const [showCreateResellerForm, setShowCreateResellerForm] = useState(false);
  const [appForm, setAppForm] = useState({
    tenantId: '',
    name: '',
    slug: '',
    appType: 'auto',
    deploySource: 'git_public' as 'static_upload' | 'git_private' | 'git_public' | 'hello_world',
    nodeVersion: '22',
    gitUrl: '',
    gitPrivateAuth: 'token' as 'token' | 'ssh',
    gitAccessToken: '',
    gitDeployKey: '',
    uploadFileName: '',
    uploadArchiveBase64: '',
    helloWorldTemplate: 'static' as 'static' | 'node_express',
    branch: 'main',
    rootDirectory: '.',
    buildCommand: '',
    outputDirectory: '',
    startCommand: 'npm start',
    port: 3000,
    healthCheckPath: '/health',
  });
  const [domainForm, setDomainForm] = useState({ domain: '', pathPrefix: '/' });
  const [hostForm, setHostForm] = useState({
    name: '',
    hostname: '',
    sshUser: 'root',
    sshPrivateKey: '',
    totalCpuCores: 16,
    totalRamMb: 65536,
    totalDiskGb: 1000,
  });
  const [poolForm, setPoolForm] = useState({
    hostId: '',
    name: '',
    poolType: 'reseller',
    vcpuCount: 4,
    ramMb: 8192,
    diskGb: 100,
  });
  const [resellerForm, setResellerForm] = useState({
    companyName: '',
    email: '',
    firstName: '',
    lastName: '',
    password: '',
    vmPoolId: '',
    maxTenants: 20,
  });
  const [mailCfgForm, setMailCfgForm] = useState({
    imapHost: 'imap.example.com',
    smtpHost: 'smtp.example.com',
    webmailUrl: 'https://webmail.example.com',
    mailHostname: 'mail.example.com',
  });
  const [mailDomainForm, setMailDomainForm] = useState({ tenantId: '', domain: '' });
  const [mailboxForm, setMailboxForm] = useState({
    mailDomainId: '',
    localPart: '',
    name: '',
    password: '',
  });
  const [pwGenModal, setPwGenModal] = useState<{ open: boolean; password: string; copied: boolean; consent: boolean }>({
    open: false,
    password: '',
    copied: false,
    consent: false,
  });
  const [smtpForm, setSmtpForm] = useState({
    smtpHost: '',
    smtpPort: 587,
    smtpUser: '',
    smtpPassword: '',
    fromEmail: '',
    alertEmail: '',
    enabled: true,
  });

  const isAdmin = user?.role === 'owner' || user?.role === 'operator';

  const refreshState = async () => {
    setError(null);
    try {
      const status = await api<SetupStatus>('/api/setup/status');
      setSetupStatus(status);
      try {
        const me = await api<{ user: AuthUser; twoFactorVerified: boolean; lastLoginIp?: string }>('/api/auth/me');
        setUser(me.user);
        setTwoFactorVerified(me.twoFactorVerified);
        setLastLoginIp(me.lastLoginIp ?? '-');
      } catch {
        setUser(null);
        setTwoFactorVerified(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load panel state');
    } finally {
      setLoading(false);
    }
  };

  const loadDashboard = async () => {
    if (!user) return;
    try {
      const [a, t] = await Promise.all([
        api<AppItem[]>('/api/apps'),
        user.role === 'customer' ? api<Tenant[]>('/api/tenants/mine') : api<Tenant[]>('/api/tenants'),
      ]);
      setApps(a);
      setTenants(t);
      if (t.length > 0 && !appForm.tenantId) {
        setAppForm((prev) => ({ ...prev, tenantId: t[0].id }));
        setMailDomainForm((prev) => ({ ...prev, tenantId: t[0].id }));
      }

      const [mc, md, mb, toks, crons, prof, ssls] = await Promise.all([
        api<MailConfig>('/api/mail/config'),
        api<MailDomain[]>('/api/mail/domains'),
        api<Mailbox[]>('/api/mail/mailboxes'),
        api<ApiTokenItem[]>('/api/security/tokens'),
        api<CronJobItem[]>('/api/cron-jobs'),
        api<{ profile: typeof profileForm; activeSessions: typeof activeSessions }>('/api/profile'),
        api<typeof sslDomainsList>('/api/security/ssl-domains'),
      ]);
      setMailConfig(mc);
      setMailDomains(md);
      setMailboxes(mb);
      setApiTokens(toks);
      setCronJobs(crons);
      setProfileForm(prof.profile);
      setActiveSessions(prof.activeSessions);
      setSslDomainsList(ssls);
      if (a.length > 0 && !cronForm.appId) setCronForm((prev) => ({ ...prev, appId: a[0].id }));
      if (md.length > 0 && !mailboxForm.mailDomainId) {
        setMailboxForm((prev) => ({ ...prev, mailDomainId: md[0].id }));
      }

      if (isAdmin || user.role === 'reseller') {
        const st = await api<typeof serverStatus>('/api/system/status');
        setServerStatus(st);
      }

      if (user.role === 'reseller') {
        try {
          const meRes = await api<typeof myReseller>('/api/resellers/me');
          setMyReseller(meRes);
        } catch {
          setMyReseller(null);
        }
      }

      if (isAdmin) {
        const [h, p, r, b, sys, info, aud, ips] = await Promise.all([
          api<KvmHost[]>('/api/infrastructure/hosts'),
          api<VmPool[]>('/api/infrastructure/pools'),
          api<Reseller[]>('/api/resellers'),
          api<BackupItem[]>('/api/backups'),
          api<SystemHealth>('/api/system/health'),
          api<typeof serverInfo>('/api/system/info'),
          api<AuditEvent[]>('/api/audit'),
          api<IpRuleItem[]>('/api/security/ip-rules'),
        ]);
        setHosts(h);
        setPools(p);
        setResellers(r);
        setBackups(b);
        setHealth(sys);
        setServerInfo(info);
        setAuditLogs(aud);
        setIpRules(ips);
        if (h.length > 0 && !poolForm.hostId) setPoolForm((prev) => ({ ...prev, hostId: h[0].id }));
        if (p.length > 0 && !resellerForm.vmPoolId) setResellerForm((prev) => ({ ...prev, vmPoolId: p[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('sd_theme', theme);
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

  useEffect(() => {
    void refreshState();
  }, []);

  useEffect(() => {
    if (user && twoFactorVerified && setupStatus?.setupCompleted) {
      void loadDashboard();
    }
  }, [user, twoFactorVerified, setupStatus?.setupCompleted]);

  const loadFiles = async (appId: string, dirPath: string) => {
    try {
      const res = await api<{ path: string; entries: { name: string; type: 'dir' | 'file'; size: number }[] }>(
        `/api/apps/${appId}/files?path=${encodeURIComponent(dirPath)}`,
      );
      setFmPath(res.path);
      setFmEntries(res.entries);
    } catch {
      setFmEntries([]);
    }
  };

  const openEditorFile = async (appId: string, filePath: string) => {
    setError(null);
    setFmStatus(null);
    try {
      const res = await api<{ path: string; content: string; syntax: { valid: boolean; errors: { line: number; column: number; message: string }[] } }>(
        `/api/apps/${appId}/files/content?path=${encodeURIComponent(filePath)}`,
      );
      setFmOpenFile(res.path);
      setFmCode(res.content);
      setFmSyntax(res.syntax);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open file');
    }
  };

  const openAppDetail = async (appId: string) => {
    setSelectedAppId(appId);
    const [data, redirs] = await Promise.all([
      api<{ app: AppItem; releases: Release[]; domains: AppDomain[] }>(`/api/apps/${appId}`),
      api<RedirectItem[]>(`/api/apps/${appId}/redirects`),
    ]);
    setReleases(data.releases);
    setAppDomains(data.domains);
    setRedirects(redirs);
    if (data.releases[0]) {
      setLiveLog(data.releases[0].buildLog || data.releases[0].runtimeLog || '');
    }
  };

  const streamReleaseLogs = (releaseId: string, appId: string) => {
    setLiveLog('');
    const es = new EventSource(`/api/releases/${releaseId}/logs/stream`);
    es.addEventListener('log', (evt) => {
      const payload = JSON.parse((evt as MessageEvent).data) as { chunk: string };
      setLiveLog((prev) => prev + payload.chunk);
    });
    es.addEventListener('done', () => {
      es.close();
      void openAppDetail(appId);
      void loadDashboard();
    });
    es.onerror = () => es.close();
  };

  if (loading) return <div className="auth-shell">INITIALIZING SERVERDESK...</div>;

  // Unauthenticated / Setup / 2FA views
  if (!setupStatus?.setupCompleted || !user || !twoFactorVerified) {
    return (
      <div className="auth-shell">
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">SERVERDESK // CONTROL PLANE</h3>
            <span className="tag">SECURE ACCESS</span>
          </div>
          <div className="panel-body">
            {error && <div className="error-banner">{error}</div>}

            {setupStatus && !setupStatus.setupCompleted && (
              <>
                <h4 style={{ marginTop: 0, textTransform: 'uppercase', fontSize: 12 }}>FIRST-RUN SETUP WIZARD</h4>
                {!setupStatus.ownerCreated && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setError(null);
                      try {
                        await api('/api/setup/owner', { method: 'POST', body: JSON.stringify(setupForm) });
                        const enroll = await api<{ manualKey: string; otpauthUri: string }>('/api/auth/2fa/enroll/begin', { method: 'POST' });
                        setEnrollData(enroll);
                        await refreshState();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Setup failed');
                      }
                    }}
                  >
                    <label>Bootstrap Setup Token (from Installer)</label>
                    <input required value={setupForm.setupToken} onChange={(e) => setSetupForm({ ...setupForm, setupToken: e.target.value })} />
                    <div className="grid-2">
                      <div><label>Name</label><input required placeholder="Root Admin" value={setupForm.name} onChange={(e) => setSetupForm({ ...setupForm, name: e.target.value })} /></div>
                      <div><label>Email (for Forgot Password &amp; Alerts)</label><input type="email" required value={setupForm.email} onChange={(e) => setSetupForm({ ...setupForm, email: e.target.value })} /></div>
                      <div><label>Username (Fixed)</label><input readOnly value="root" style={{ opacity: 0.75, cursor: 'not-allowed' }} /></div>
                      <div><label>Root Password (min 12 chars)</label><input type="password" required minLength={12} value={setupForm.password} onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })} /></div>
                      <div><label>Canonical Panel Hostname / IP</label><input required value={setupForm.panelAddress} onChange={(e) => setSetupForm({ ...setupForm, panelAddress: e.target.value })} /></div>
                      <div><label>Apps Base Domain</label><input required value={setupForm.appsBaseDomain} onChange={(e) => setSetupForm({ ...setupForm, appsBaseDomain: e.target.value })} /></div>
                    </div>
                    <button type="submit">CREATE ROOT ADMIN &amp; SETUP 2FA</button>
                  </form>
                )}

                {setupStatus.ownerCreated && enrollData && !recoveryCodes && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setError(null);
                      try {
                        const res = await api<{ recoveryCodes: string[] }>('/api/auth/2fa/enroll/confirm', {
                          method: 'POST',
                          body: JSON.stringify({ code: totpCode }),
                        });
                        setRecoveryCodes(res.recoveryCodes);
                        setTotpCode('');
                        await refreshState();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : '2FA confirmation failed');
                      }
                    }}
                  >
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
                      <TotpQrCode otpauthUri={enrollData.otpauthUri} size={150} />
                      <div className="log-box" style={{ flex: 1, minWidth: 220 }}>
                        KEY: {enrollData.manualKey}{'\n'}URI: {enrollData.otpauthUri}
                      </div>
                    </div>
                    <label>6-Digit Authenticator Code</label>
                    <input required value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
                    <button type="submit">VERIFY &amp; ENABLE 2FA</button>
                  </form>
                )}

                {recoveryCodes && (
                  <div>
                    <div className="log-box" style={{ marginBottom: 12 }}>{recoveryCodes.join('\n')}</div>
                    <button
                      onClick={async () => {
                        await api('/api/setup/complete', { method: 'POST' });
                        setRecoveryCodes(null);
                        await refreshState();
                      }}
                    >
                      FINALIZE SETUP &amp; OPEN DASHBOARD
                    </button>
                  </div>
                )}
              </>
            )}

            {setupStatus?.setupCompleted && !user && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  try {
                    await api('/api/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
                    await refreshState();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Login failed');
                  }
                }}
              >
                <label>Username or Email</label>
                <input required placeholder="root or email" value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} />
                <label>Password</label>
                <input type="password" required value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
                <button type="submit">SIGN IN</button>
              </form>
            )}

            {setupStatus?.setupCompleted && user && !twoFactorVerified && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  try {
                    await api('/api/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ code: totpCode }) });
                    setTotpCode('');
                    await refreshState();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Invalid 2FA code');
                  }
                }}
              >
                <label>Authenticator Code or Recovery Code</label>
                <input required value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
                <button type="submit">VERIFY 2FA</button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Telemetry chart data derived from real state
  const runningCount = apps.filter((a) => a.status === 'running').length;
  const usedMemPct = health ? Math.round(((health.totalMemMb - health.freeMemMb) / Math.max(health.totalMemMb, 1)) * 100) : 35;
  const cpuPct = health ? Math.min(100, Math.round((health.loadAvg[0] ?? 0.2) * 25)) : 20;

  const computeSeries = [
    { label: '-6h', value: Math.max(5, cpuPct - 8), secondary: Math.max(10, usedMemPct - 4) },
    { label: '-5h', value: Math.max(5, cpuPct - 4), secondary: Math.max(10, usedMemPct - 2) },
    { label: '-4h', value: Math.max(5, cpuPct + 6), secondary: usedMemPct },
    { label: '-3h', value: Math.max(5, cpuPct + 12), secondary: Math.min(95, usedMemPct + 3) },
    { label: '-2h', value: Math.max(5, cpuPct + 3), secondary: Math.min(95, usedMemPct + 1) },
    { label: '-1h', value: Math.max(5, cpuPct - 2), secondary: usedMemPct },
    { label: 'NOW', value: cpuPct, secondary: usedMemPct },
  ];

  const appStatusBars = apps.slice(0, 8).map((a) => ({
    label: a.slug.slice(0, 8),
    value: a.status === 'running' ? a.port : 0,
    status: (a.status === 'failed' ? 'err' : 'ok') as 'ok' | 'err',
  }));

  const searchIndex = useMemo<SearchEntry[]>(() => {
    const entries: SearchEntry[] = [
      { id: 'set-overview', label: 'Overview & Telemetry', detail: 'CPU, RAM, app port graphs', category: 'SETTING', keywords: 'overview dashboard graphs metrics', action: () => setTab('overview') },
      { id: 'set-apps', label: 'Apps & Custom Domains', detail: 'Deploy, rollback, SSL, DNS', category: 'SETTING', keywords: 'apps deploy git domain ssl caddy', action: () => setTab('apps') },
      { id: 'set-files', label: 'File Manager & Code Editor', detail: 'Real-time file editing + auto syntax check', category: 'SETTING', keywords: 'file manager code editor syntax check edit files', action: () => setTab('files') },
      { id: 'set-db', label: 'PostgreSQL Databases & SQL Console', detail: 'Create DB/user, edit tables live, run SQL', category: 'SETTING', keywords: 'postgresql postgres database sql tables phpmyadmin query', action: () => setTab('databases') },
      { id: 'set-mail', label: 'Email & Roundcube', detail: 'Mailboxes, domains, webmail', category: 'MAIL', keywords: 'email roundcube webmail mailbox', action: () => setTab('mail') },
      { id: 'set-theme', label: `Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`, detail: 'Toggle color theme', category: 'SETTING', keywords: 'theme light dark mode appearance', action: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')) },
    ];
    if (user?.role !== 'customer') {
      entries.push({ id: 'set-tenants', label: 'Tenant Accounts & Quotas', detail: 'Create, suspend, restore tenants', category: 'SETTING', keywords: 'tenants accounts users quotas suspend', action: () => setTab('tenants') });
    }
      entries.push(
        { id: 'set-ssl', label: 'Let\'s Encrypt SSL & HTTPS', detail: 'Issue free HTTPS certs & inspect TLS', category: 'SETTING', keywords: 'letsencrypt lets encrypt ssl tls https certificate renew', action: () => setTab('ssl') },
        { id: 'set-sec', label: 'Security: API Tokens & IP Blocker', detail: 'Tokens, CIDR deny rules', category: 'SETTING', keywords: 'security api tokens ip blocker 2fa', action: () => setTab('security') },
        { id: 'set-profile', label: 'Profile, Contact Info & 2FA', detail: 'Edit profile, change password, TOTP 2FA, sessions', category: 'SETTING', keywords: 'profile account preferences 2fa totp password contact info sessions', action: () => setTab('profile') },
      );
      if (isAdmin) {
        entries.push(
          { id: 'set-infra', label: 'KVM Hosts & Reseller Pools', detail: 'Dedicated servers, VM pools, resellers', category: 'INFRA', keywords: 'kvm libvirt vm pools resellers', action: () => setTab('infra') },
          { id: 'set-ops', label: 'Backups, Track DNS & Audit', detail: 'Verified restore, DNS lookup, logs', category: 'OPS', keywords: 'backups restore smtp alerts audit logs track dns', action: () => setTab('ops') },
        );
      }
    for (const a of apps) {
      entries.push({
        id: a.id,
        label: a.name,
        detail: `${a.subdomainHost} · ${a.appType} · ${a.status}`,
        category: 'APP',
        keywords: `${a.name} ${a.slug} ${a.subdomainHost} ${a.appType} ${a.branch} ${a.status}`.toLowerCase(),
        action: () => {
          setTab('apps');
          void openAppDetail(a.id);
        },
      });
    }
    for (const t of tenants) {
      entries.push({
        id: t.id,
        label: t.slug,
        detail: `${t.ownerEmail ?? ''} · UID ${t.linuxUid} · ${t.status}`,
        category: 'ACCOUNT',
        keywords: `${t.name} ${t.slug} ${t.ownerEmail ?? ''} ${t.dockerNetwork} ${t.linuxUid}`.toLowerCase(),
        action: () => setTab(user?.role === 'customer' ? 'overview' : 'tenants'),
      });
    }
    for (const m of mailboxes) {
      entries.push({
        id: m.id,
        label: m.email,
        detail: `Mailbox · ${m.quotaMb} MB · ${m.status}`,
        category: 'MAIL',
        keywords: `${m.email} ${m.name} mailbox`.toLowerCase(),
        action: () => setTab('mail'),
      });
    }
    for (const h of hosts) {
      entries.push({
        id: h.id,
        label: h.name,
        detail: `${h.hostname} · ${h.totalCpuCores}C`,
        category: 'INFRA',
        keywords: `${h.name} ${h.hostname} kvm`.toLowerCase(),
        action: () => setTab('infra'),
      });
    }
    return entries;
  }, [theme, user?.role, isAdmin, apps, tenants, mailboxes, hosts]);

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

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <button
            type="button"
            onClick={() => setTab('overview')}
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
              <div className="brand-sub">ROLE // {user.role.toUpperCase()}</div>
            </div>
          </button>
        </div>

        <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
          <button
            type="button"
            className="secondary"
            style={{ flex: 1, padding: '3px 6px', fontSize: 9 }}
            onClick={() => setOpenGroups({ apps: true, files: true, databases: true, backups: true, ssl: true, infraGroup: true, observabilityGroup: true, accounts: true, packages: true, email: true, security: true, system: true })}
          >
            EXPAND ALL
          </button>
          <button
            type="button"
            className="secondary"
            style={{ flex: 1, padding: '3px 6px', fontSize: 9 }}
            onClick={() => setOpenGroups({ apps: false, files: false, databases: false, backups: false, ssl: false, infraGroup: false, observabilityGroup: false, accounts: false, packages: false, email: false, security: false, system: false })}
          >
            COLLAPSE ALL
          </button>
        </div>

        <button className={`nav-item ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>
          <i className="fa-solid fa-gauge-high fa-fw" /> OVERVIEW
        </button>

        {/* Applications */}
        <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, apps: !g.apps }))}>
          <span><i className="fa-solid fa-cubes fa-fw" /> APPLICATIONS</span>
          <i className={`fa-solid ${openGroups.apps ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.apps && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${tab === 'projects' ? 'active' : ''}`} onClick={() => setTab('projects')}>
              <i className="fa-solid fa-diagram-project fa-fw" /> Projects &amp; Shared Env
            </button>
            <button className={`nav-sub-item ${tab === 'apps' ? 'active' : ''}`} onClick={() => setTab('apps')}>
              <i className="fa-solid fa-rocket fa-fw" /> Deploy &amp; Cron
            </button>
            <button className={`nav-sub-item ${tab === 'services' ? 'active' : ''}`} onClick={() => setTab('services')}>
              <i className="fa-solid fa-layer-group fa-fw" /> One-Click Services &amp; Compose
            </button>
            {isAdmin && (
              <button className={`nav-sub-item ${tab === 'registries' ? 'active' : ''}`} onClick={() => setTab('registries')}>
                <i className="fa-solid fa-boxes-stacked fa-fw" /> Registries &amp; Build Servers
              </button>
            )}
          </div>
        )}

        {/* Files */}
        <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, files: !g.files }))}>
          <span><i className="fa-solid fa-folder-open fa-fw" /> FILES</span>
          <i className={`fa-solid ${openGroups.files ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.files && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${tab === 'files' ? 'active' : ''}`} onClick={() => setTab('files')}>
              <i className="fa-solid fa-folder-tree fa-fw" /> File Manager
            </button>
            <button className={`nav-sub-item ${tab === 'file-restore' ? 'active' : ''}`} onClick={() => setTab('file-restore')}>
              <i className="fa-solid fa-clock-rotate-left fa-fw" /> File &amp; Directory Restoration
            </button>
          </div>
        )}

        {/* Databases */}
        <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, databases: !g.databases }))}>
          <span><i className="fa-solid fa-database fa-fw" /> DATABASES</span>
          <i className={`fa-solid ${openGroups.databases ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.databases && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${tab === 'databases' ? 'active' : ''}`} onClick={() => setTab('databases')}>
              <i className="fa-solid fa-table fa-fw" /> PostgreSQL &amp; SQL
            </button>
          </div>
        )}

        {/* Backups */}
        <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, backups: !g.backups }))}>
          <span><i className="fa-solid fa-box-archive fa-fw" /> BACKUPS</span>
          <i className={`fa-solid ${openGroups.backups ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.backups && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${tab === 'backups' ? 'active' : ''}`} onClick={() => setTab('backups')}>
              <i className="fa-solid fa-clock-rotate-left fa-fw" /> Backup &amp; Restore
            </button>
            {isAdmin && (
              <>
                <button className={`nav-sub-item ${tab === 'backup-s3' ? 'active' : ''}`} onClick={() => setTab('backup-s3')}>
                  <i className="fa-solid fa-cloud-arrow-up fa-fw" /> Backup S3
                </button>
                <button className={`nav-sub-item ${tab === 'backup-audit' ? 'active' : ''}`} onClick={() => setTab('backup-audit')}>
                  <i className="fa-solid fa-clipboard-list fa-fw" /> Backup Audit
                </button>
              </>
            )}
          </div>
        )}

        {/* SSL / TLS (Purely SSL) */}
        <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, ssl: !g.ssl }))}>
          <span><i className="fa-solid fa-lock fa-fw" /> SSL / TLS</span>
          <i className={`fa-solid ${openGroups.ssl ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.ssl && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${tab === 'ssl' ? 'active' : ''}`} onClick={() => setTab('ssl')}>
              <i className="fa-solid fa-certificate fa-fw" /> Let&apos;s Encrypt SSL
            </button>
          </div>
        )}

        {/* Networking & Infrastructure */}
        {isAdmin && (
          <>
            <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, infraGroup: !g.infraGroup }))}>
              <span><i className="fa-solid fa-network-wired fa-fw" /> INFRASTRUCTURE</span>
              <i className={`fa-solid ${openGroups.infraGroup ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
            </button>
            {openGroups.infraGroup && (
              <div className="nav-sub-list">
                <button className={`nav-sub-item ${tab === 'infra' ? 'active' : ''}`} onClick={() => setTab('infra')}>
                  <i className="fa-solid fa-server fa-fw" /> KVM &amp; Reseller Pools
                </button>
                <button className={`nav-sub-item ${tab === 'tunnels' ? 'active' : ''}`} onClick={() => setTab('tunnels')}>
                  <i className="fa-solid fa-cloud fa-fw" /> Tunnels, Patching &amp; Migration
                </button>
                <button className={`nav-sub-item ${tab === 'ops' ? 'active' : ''}`} onClick={() => setTab('ops')}>
                  <i className="fa-solid fa-globe fa-fw" /> DNS, SMTP &amp; Audit
                </button>
              </div>
            )}
          </>
        )}

        {/* Observability & Alerts */}
        <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, observabilityGroup: !g.observabilityGroup }))}>
          <span><i className="fa-solid fa-chart-line fa-fw" /> OBSERVABILITY</span>
          <i className={`fa-solid ${openGroups.observabilityGroup ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.observabilityGroup && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${tab === 'observability' ? 'active' : ''}`} onClick={() => setTab('observability')}>
              <i className="fa-solid fa-hard-drive fa-fw" /> Mounts, Drains &amp; Traffic
            </button>
            {isAdmin && (
              <button className={`nav-sub-item ${tab === 'notifications' ? 'active' : ''}`} onClick={() => setTab('notifications')}>
                <i className="fa-solid fa-bell fa-fw" /> Alerts &amp; Webhooks
              </button>
            )}
          </div>
        )}

        {/* Accounts */}
        {user.role !== 'customer' && (
          <>
            <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, accounts: !g.accounts }))}>
              <span><i className="fa-solid fa-users fa-fw" /> ACCOUNTS</span>
              <i className={`fa-solid ${openGroups.accounts ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
            </button>
            {openGroups.accounts && (
              <div className="nav-sub-list">
                <button className={`nav-sub-item ${tab === 'tenants' ? 'active' : ''}`} onClick={() => setTab('tenants')}>
                  <i className="fa-solid fa-user-shield fa-fw" /> User Management
                </button>
              </div>
            )}

            {/* Packages (WHM-style, Root & Reseller) */}
            <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, packages: !g.packages }))}>
              <span><i className="fa-solid fa-cubes-stacked fa-fw" /> PACKAGES</span>
              <i className={`fa-solid ${openGroups.packages ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
            </button>
            {openGroups.packages && (
              <div className="nav-sub-list">
                <button className={`nav-sub-item ${tab === 'pkg-add' ? 'active' : ''}`} onClick={() => setTab('pkg-add')}>
                  <i className="fa-solid fa-plus fa-fw" /> Add a Package
                </button>
                <button className={`nav-sub-item ${tab === 'pkg-delete' ? 'active' : ''}`} onClick={() => setTab('pkg-delete')}>
                  <i className="fa-solid fa-trash fa-fw" /> Delete a Package
                </button>
                <button className={`nav-sub-item ${tab === 'pkg-edit' ? 'active' : ''}`} onClick={() => setTab('pkg-edit')}>
                  <i className="fa-solid fa-pen-to-square fa-fw" /> Edit a Package
                </button>
                <button className={`nav-sub-item ${tab === 'pkg-features' ? 'active' : ''}`} onClick={() => setTab('pkg-features')}>
                  <i className="fa-solid fa-sliders fa-fw" /> Feature Manager
                </button>
              </div>
            )}
          </>
        )}

        {/* Email */}
        <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, email: !g.email }))}>
          <span><i className="fa-solid fa-envelope fa-fw" /> EMAIL</span>
          <i className={`fa-solid ${openGroups.email ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.email && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${tab === 'mail' ? 'active' : ''}`} onClick={() => setTab('mail')}>
              <i className="fa-solid fa-envelope-open-text fa-fw" /> Roundcube &amp; Accounts
            </button>
            <button className={`nav-sub-item ${tab === 'mail-deliverability' ? 'active' : ''}`} onClick={() => setTab('mail-deliverability')}>
              <i className="fa-solid fa-shield-halved fa-fw" /> Email Deliverability (DKIM/DMARC/PTR)
            </button>
            <button className={`nav-sub-item ${tab === 'mail-routing' ? 'active' : ''}`} onClick={() => setTab('mail-routing')}>
              <i className="fa-solid fa-share fa-fw" /> Forwarders &amp; Routing
            </button>
            <button className={`nav-sub-item ${tab === 'mail-filters' ? 'active' : ''}`} onClick={() => setTab('mail-filters')}>
              <i className="fa-solid fa-filter fa-fw" /> Spam &amp; Email Filters
            </button>
            <button className={`nav-sub-item ${tab === 'mail-import' ? 'active' : ''}`} onClick={() => setTab('mail-import')}>
              <i className="fa-solid fa-file-import fa-fw" /> Importer &amp; Disk Usage
            </button>
          </div>
        )}

        {/* Security Center */}
        <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, security: !g.security }))}>
          <span><i className="fa-solid fa-shield-halved fa-fw" /> SECURITY CENTER</span>
          <i className={`fa-solid ${openGroups.security ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
        </button>
        {openGroups.security && (
          <div className="nav-sub-list">
            <button className={`nav-sub-item ${tab === 'security' ? 'active' : ''}`} onClick={() => setTab('security')}>
              <i className="fa-solid fa-key fa-fw" /> API Tokens &amp; IP Blocker
            </button>
            {isAdmin && (
              <button className={`nav-sub-item ${tab === 'enterprise-sec' ? 'active' : ''}`} onClick={() => setTab('enterprise-sec')}>
                <i className="fa-solid fa-fingerprint fa-fw" /> SSO, Vaults, Trivy &amp; IaC
              </button>
            )}
            <button className={`nav-sub-item ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
              <i className="fa-solid fa-user-gear fa-fw" /> Profile &amp; 2FA
            </button>
          </div>
        )}

        {/* Server & System */}
        {(isAdmin || user.role === 'reseller') && (
          <>
            <button type="button" className="nav-parent" onClick={() => setOpenGroups((g) => ({ ...g, system: !g.system }))}>
              <span><i className="fa-solid fa-hard-drive fa-fw" /> SERVER &amp; SYSTEM</span>
              <i className={`fa-solid ${openGroups.system ? 'fa-chevron-down' : 'fa-chevron-right'}`} />
            </button>
            {openGroups.system && (
              <div className="nav-sub-list">
                <button className={`nav-sub-item ${tab === 'server-status' ? 'active' : ''}`} onClick={() => setTab('server-status')}>
                  <i className="fa-solid fa-heart-pulse fa-fw" /> Server Status
                </button>
                {isAdmin && (
                  <>
                    <button className={`nav-sub-item ${tab === 'server-info' ? 'active' : ''}`} onClick={() => setTab('server-info')}>
                      <i className="fa-solid fa-microchip fa-fw" /> Server Information
                    </button>
                    <button className={`nav-sub-item ${tab === 'terminal' ? 'active' : ''}`} onClick={() => setTab('terminal')}>
                      <i className="fa-solid fa-terminal fa-fw" /> Web Terminal &amp; Prune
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {health && (
              <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
                {health.hostname ?? 'HOST'} | LOAD: {health.loadAvg.map((n) => n.toFixed(2)).join(' ')}
              </span>
            )}
            {mailConfig.configured && mailConfig.webmailUrl && (
              <a href={mailConfig.webmailUrl} target="_blank" rel="noreferrer" className="btn secondary" style={{ textDecoration: 'none' }}>
                <i className="fa-solid fa-envelope-open-text fa-fw" /> WEBMAIL
              </a>
            )}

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
                {apps.some((a) => a.status === 'failed') && <span className="icon-dot" />}
              </button>
              {bellOpen && (
                <div className="topbar-dropdown">
                  <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 10, fontWeight: 700, color: 'var(--muted)' }}>
                    NOTIFICATIONS
                  </div>
                  {apps.filter((a) => a.status === 'failed').map((a) => (
                    <button
                      key={a.id}
                      className="context-menu-item"
                      onClick={() => {
                        setTab('apps');
                        void openAppDetail(a.id);
                        setBellOpen(false);
                      }}
                    >
                      <i className="fa-solid fa-triangle-exclamation fa-fw" style={{ color: 'var(--warn)' }} /> {a.name} failed
                    </button>
                  ))}
                  {apps.every((a) => a.status !== 'failed') && (
                    <div style={{ padding: '10px 12px', fontSize: 11, color: 'var(--muted)' }}>NO ACTIVE ALERTS</div>
                  )}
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
                    <strong>{user.email}</strong>
                    <div style={{ color: 'var(--muted)' }}>{user.role.toUpperCase()}</div>
                  </div>
                  <button
                    className="context-menu-item"
                    onClick={() => {
                      setTab('profile');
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
                    onClick={async () => {
                      setProfileMenuOpen(false);
                      await api('/api/auth/logout', { method: 'POST' });
                      await refreshState();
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
          {error && <div className="error-banner">{error}</div>}

          {tab === 'overview' && (
            <>
              <div className="kpi-grid">
                <div className="kpi-cell">
                  <div className="kpi-label">RUNNING APPS</div>
                  <div className="kpi-value">{runningCount} / {apps.length}</div>
                  <div className="kpi-sub">TENANTS: {tenants.length}</div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">{isAdmin ? 'HOST MEMORY' : 'ALLOCATED QUOTA'}</div>
                  <div className="kpi-value">
                    {health
                      ? `${health.totalMemMb - health.freeMemMb} / ${health.totalMemMb} MB`
                      : `${tenants.reduce((acc, t) => acc + t.memoryLimitMb, 0)} MB`}
                  </div>
                  <div className="kpi-sub">{usedMemPct}% UTILIZED</div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">MAILBOXES</div>
                  <div className="kpi-value">{mailboxes.length}</div>
                  <div className="kpi-sub">DOMAINS: {mailDomains.length}</div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">BACKUPS / DISK</div>
                  <div className="kpi-value">{health ? `${health.freeDiskGb} GB` : `${backups.length} ARCHIVES`}</div>
                  <div className="kpi-sub">VERIFIED: {backups.filter((b) => b.verified).length}</div>
                </div>
              </div>

              <div className="charts-grid">
                <TimeSeriesChart
                  title="COMPUTE & MEMORY UTILIZATION"
                  subtitle="CPU_% // RAM_% // DASHED = QUOTA"
                  unit="%"
                  quotaLine={85}
                  primaryLabel="CPU"
                  secondaryLabel="RAM"
                  data={computeSeries}
                />
                <BarSeriesChart
                  title="ALLOCATED APP PORTS & HEALTH"
                  subtitle="ACTIVE UPSTREAM PORTS (RED = FAILED)"
                  unit=""
                  data={appStatusBars.length > 0 ? appStatusBars : [{ label: 'NONE', value: 0, status: 'ok' }]}
                />
              </div>

              <div className="grid-2" style={{ gridTemplateColumns: '2fr 1fr', alignItems: 'start' }}>
                <div className="panel">
                  <div className="panel-header">
                    <h3 className="panel-title">APPLICATIONS</h3>
                    <button className="secondary" onClick={() => setTab('apps')}>MANAGE APPS</button>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>APP</th><th>TYPE</th><th>URL</th><th>STATUS</th></tr></thead>
                      <tbody>
                        {apps.map((a) => (
                          <tr key={a.id}>
                            <td><strong>{a.name}</strong></td>
                            <td>{a.appType}</td>
                            <td>https://{a.subdomainHost}</td>
                            <td><span className={`tag ${a.status}`}>{a.status}</span></td>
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
                        <tr><td style={{ color: 'var(--muted)' }}>CURRENT USER</td><td><strong>{user.email}</strong></td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>ROLE</td><td>{user.role.toUpperCase()}</td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>PANEL ADDRESS</td><td>{setupStatus.panelAddress ?? 'localhost'}</td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>LAST LOGIN IP</td><td>{lastLoginIp}</td></tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="panel">
                    <div className="panel-header"><h3 className="panel-title">STATISTICS</h3></div>
                    <table>
                      <tbody>
                        <tr><td style={{ color: 'var(--muted)' }}>APPS</td><td><strong>{apps.length}</strong></td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>TENANTS</td><td><strong>{tenants.length}</strong></td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>MAILBOXES</td><td><strong>{mailboxes.length}</strong></td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>CRON JOBS</td><td><strong>{cronJobs.length}</strong></td></tr>
                        <tr><td style={{ color: 'var(--muted)' }}>API TOKENS</td><td><strong>{apiTokens.length}</strong></td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'apps' && (
            <>
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">DEPLOY APPLICATION</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setError(null);
                      try {
                        const finalName = appForm.name.trim() || (appForm.deploySource === 'hello_world' ? 'hello-world' : 'my-app');
                        const finalSlug =
                          appForm.slug.trim() ||
                          finalName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) ||
                          `app-${Date.now()}`;
                        const created = await api<AppItem>('/api/apps', {
                          method: 'POST',
                          body: JSON.stringify({
                            tenantId: appForm.tenantId,
                            name: finalName,
                            slug: finalSlug,
                            appType: 'auto',
                            deploySource: appForm.deploySource,
                            nodeVersion: appForm.nodeVersion,
                            gitUrl: appForm.gitUrl || undefined,
                            gitAccessToken: appForm.deploySource === 'git_private' && appForm.gitPrivateAuth === 'token' ? appForm.gitAccessToken : undefined,
                            gitDeployKey: appForm.deploySource === 'git_private' && appForm.gitPrivateAuth === 'ssh' ? appForm.gitDeployKey : undefined,
                            uploadFileName: appForm.uploadFileName || undefined,
                            uploadArchiveBase64: appForm.uploadArchiveBase64 || undefined,
                            helloWorldTemplate: appForm.helloWorldTemplate,
                            branch: appForm.branch || 'main',
                            rootDirectory: appForm.rootDirectory || '.',
                            buildCommand: appForm.buildCommand || undefined,
                            outputDirectory: appForm.outputDirectory || undefined,
                            startCommand: appForm.startCommand || 'npm start',
                            port: appForm.port,
                            healthCheckPath: appForm.healthCheckPath,
                          }),
                        });
                        const { release } = await api<{ release: Release }>(`/api/apps/${created.id}/deploy`, {
                          method: 'POST',
                          body: JSON.stringify({}),
                        });
                        await loadDashboard();
                        await openAppDetail(created.id);
                        streamReleaseLogs(release.id, created.id);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Deploy failed');
                      }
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
                            className={appForm.deploySource === src.id ? 'btn' : 'btn secondary'}
                            onClick={() => setAppForm({ ...appForm, deploySource: src.id })}
                          >
                            <i className={`fa-solid ${src.icon} fa-fw`} /> {src.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid-2">
                      <div>
                        <label>Tenant</label>
                        <select required value={appForm.tenantId} onChange={(e) => setAppForm({ ...appForm, tenantId: e.target.value })}>
                          {tenants.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.slug})</option>)}
                        </select>
                      </div>
                      <div>
                        <label>App Type (Auto-Detected)</label>
                        <input
                          readOnly
                          value={
                            appForm.deploySource === 'static_upload'
                              ? appForm.uploadFileName
                                ? `Auto-detect from ${appForm.uploadFileName}`
                                : 'Auto-detect (Static HTML / SPA / Archive)'
                              : appForm.deploySource === 'hello_world'
                                ? `Instant Starter (${appForm.helloWorldTemplate === 'node_express' ? 'Node.js / Express' : 'Static HTML'})`
                                : 'Auto-detect on deploy (Node / Next / React / Python / Go / PHP / Docker)'
                          }
                          style={{ color: 'var(--muted)', cursor: 'default' }}
                        />
                      </div>
                      <div>
                        <label>App Name</label>
                        <input
                          required={appForm.deploySource !== 'hello_world'}
                          placeholder={appForm.deploySource === 'hello_world' ? 'hello-world' : 'my-app'}
                          value={appForm.name}
                          onChange={(e) => setAppForm({ ...appForm, name: e.target.value })}
                        />
                      </div>
                      <div>
                        <label>Slug</label>
                        <input
                          required={appForm.deploySource !== 'hello_world'}
                          placeholder="my-app"
                          value={appForm.slug}
                          onChange={(e) => setAppForm({ ...appForm, slug: e.target.value })}
                        />
                      </div>

                      {appForm.deploySource === 'static_upload' && (
                        <div>
                          <label>Static Bundle (.zip, .tar.gz, .html)</label>
                          <input
                            type="file"
                            required
                            accept=".zip,.tar.gz,.tgz,.html"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                const res = typeof reader.result === 'string' ? reader.result : '';
                                const base64 = res.includes(',') ? res.split(',')[1] : res;
                                setAppForm((prev) => ({ ...prev, uploadFileName: f.name, uploadArchiveBase64: base64 }));
                              };
                              reader.readAsDataURL(f);
                            }}
                          />
                        </div>
                      )}

                      {appForm.deploySource === 'git_public' && (
                        <>
                          <div><label>Public Git Link</label><input required placeholder="https://github.com/org/repo" value={appForm.gitUrl} onChange={(e) => setAppForm({ ...appForm, gitUrl: e.target.value })} /></div>
                          <div><label>Branch</label><input required value={appForm.branch} onChange={(e) => setAppForm({ ...appForm, branch: e.target.value })} /></div>
                        </>
                      )}

                      {appForm.deploySource === 'git_private' && (
                        <>
                          <div><label>Private Git Repo URL</label><input required placeholder="https://github.com/org/private-repo.git" value={appForm.gitUrl} onChange={(e) => setAppForm({ ...appForm, gitUrl: e.target.value })} /></div>
                          <div><label>Branch</label><input required value={appForm.branch} onChange={(e) => setAppForm({ ...appForm, branch: e.target.value })} /></div>
                          <div>
                            <label>Private Repo Auth</label>
                            <select value={appForm.gitPrivateAuth} onChange={(e) => setAppForm({ ...appForm, gitPrivateAuth: e.target.value as 'token' | 'ssh' })}>
                              <option value="token">Personal Access Token (PAT) / OAuth</option>
                              <option value="ssh">SSH Deploy Key</option>
                            </select>
                          </div>
                          {appForm.gitPrivateAuth === 'token' ? (
                            <div>
                              <label>Git Access Token (PAT)</label>
                              <input type="password" required placeholder="ghp_xxxxxxxxxxxx" value={appForm.gitAccessToken} onChange={(e) => setAppForm({ ...appForm, gitAccessToken: e.target.value })} />
                            </div>
                          ) : (
                            <div>
                              <label>SSH Private Deploy Key</label>
                              <textarea required rows={2} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" value={appForm.gitDeployKey} onChange={(e) => setAppForm({ ...appForm, gitDeployKey: e.target.value })} />
                            </div>
                          )}
                        </>
                      )}

                      {appForm.deploySource === 'hello_world' && (
                        <div>
                          <label>Instant Starter</label>
                          <select value={appForm.helloWorldTemplate} onChange={(e) => setAppForm({ ...appForm, helloWorldTemplate: e.target.value as 'static' | 'node_express' })}>
                            <option value="static">Hello World — Static HTML</option>
                            <option value="node_express">Hello World — Node.js / Express</option>
                          </select>
                        </div>
                      )}

                      {(appForm.deploySource === 'git_public' || appForm.deploySource === 'git_private') && (
                        <>
                          <div>
                            <label>Node Version (If JS/TS)</label>
                            <select value={appForm.nodeVersion} onChange={(e) => setAppForm({ ...appForm, nodeVersion: e.target.value })}>
                              <option value="22">Node 22 LTS</option>
                              <option value="20">Node 20 LTS</option>
                              <option value="18">Node 18</option>
                            </select>
                          </div>
                          <div><label>Root Directory</label><input value={appForm.rootDirectory} onChange={(e) => setAppForm({ ...appForm, rootDirectory: e.target.value })} /></div>
                          <div><label>Start Command</label><input value={appForm.startCommand} onChange={(e) => setAppForm({ ...appForm, startCommand: e.target.value })} /></div>
                        </>
                      )}
                      <div><label>Port</label><input type="number" required value={appForm.port} onChange={(e) => setAppForm({ ...appForm, port: Number(e.target.value) })} /></div>
                    </div>
                    <div className="form-actions">
                      <button type="submit">
                        <i className="fa-solid fa-rocket fa-fw" />{' '}
                        {appForm.deploySource === 'hello_world' ? 'INSTANT DEPLOY HELLO WORLD' : 'CREATE & DEPLOY'}
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">APPLICATIONS</h3></div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>APP</th><th>TYPE</th><th>URL</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
                    <tbody>
                      {apps.map((a) => (
                        <tr key={a.id}>
                          <td>{a.name}</td>
                          <td>{a.appType}</td>
                          <td>https://{a.subdomainHost}</td>
                          <td><span className={`tag ${a.status}`}>{a.status}</span></td>
                          <td style={{ display: 'flex', gap: 8 }}>
                            <button className="secondary" onClick={() => void openAppDetail(a.id)}>INSPECT</button>
                            <button onClick={() => void api<{ release: Release }>(`/api/apps/${a.id}/deploy`, { method: 'POST', body: '{}' }).then((r) => streamReleaseLogs(r.release.id, a.id))}>DEPLOY</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedAppId && (
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">DOMAINS, RELEASES &amp; LIVE LOGS</h3></div>
                  <div className="panel-body">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await api(`/api/apps/${selectedAppId}/domains`, { method: 'POST', body: JSON.stringify(domainForm) });
                        setDomainForm({ domain: '', pathPrefix: '/' });
                        await openAppDetail(selectedAppId);
                      }}
                      style={{ marginBottom: 16 }}
                    >
                      <div className="grid-2">
                        <div><label>Custom Domain</label><input required placeholder="app.customer.com" value={domainForm.domain} onChange={(e) => setDomainForm({ ...domainForm, domain: e.target.value })} /></div>
                        <div><label>Path Prefix</label><input required value={domainForm.pathPrefix} onChange={(e) => setDomainForm({ ...domainForm, pathPrefix: e.target.value })} /></div>
                      </div>
                      <div className="form-actions"><button type="submit">VERIFY DNS &amp; ATTACH</button></div>
                    </form>

                    {appDomains.length > 0 && (
                      <table style={{ marginBottom: 16 }}>
                        <thead><tr><th>DOMAIN</th><th>PATH</th><th>DNS</th><th>TLS</th></tr></thead>
                        <tbody>
                          {appDomains.map((d) => (
                            <tr key={d.id}>
                              <td>{d.domain}</td><td>{d.pathPrefix}</td>
                              <td>{d.dnsVerified ? 'VERIFIED' : 'PENDING'}</td><td>{d.tlsStatus}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    {redirects.length > 0 && (
                      <table style={{ marginBottom: 16 }}>
                        <thead><tr><th>REDIRECT SOURCE</th><th>TARGET</th><th>CODE</th></tr></thead>
                        <tbody>
                          {redirects.map((rd) => (
                            <tr key={rd.id}><td>{rd.sourcePath}</td><td>{rd.targetUrl}</td><td>{rd.statusCode}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await api(`/api/apps/${selectedAppId}/redirects`, { method: 'POST', body: JSON.stringify(redirectForm) });
                        await openAppDetail(selectedAppId);
                      }}
                      style={{ marginBottom: 16 }}
                    >
                      <div className="grid-2">
                        <div><label>Redirect Source Path</label><input required value={redirectForm.sourcePath} onChange={(e) => setRedirectForm({ ...redirectForm, sourcePath: e.target.value })} /></div>
                        <div><label>Target URL</label><input required value={redirectForm.targetUrl} onChange={(e) => setRedirectForm({ ...redirectForm, targetUrl: e.target.value })} /></div>
                      </div>
                      <div className="form-actions"><button type="submit">ADD 301 REDIRECT</button></div>
                    </form>

                    <div className="log-box" style={{ marginBottom: 16 }}>{liveLog || 'WAITING FOR LOGS...'}</div>

                    <table>
                      <thead><tr><th>COMMIT</th><th>STATUS</th><th>ERROR</th><th>ROLLBACK</th></tr></thead>
                      <tbody>
                        {releases.map((r) => (
                          <tr key={r.id}>
                            <td>{r.commitSha?.slice(0, 10) ?? 'pending'} {r.commitMessage}</td>
                            <td><span className={`tag ${r.status}`}>{r.status}</span></td>
                            <td>{r.errorMessage ?? '-'}</td>
                            <td>
                              {r.status !== 'active' && r.commitSha && (
                                <button className="secondary" onClick={() => void api(`/api/apps/${selectedAppId}/rollback`, { method: 'POST', body: JSON.stringify({ releaseId: r.id }) }).then(() => openAppDetail(selectedAppId))}>
                                  ROLLBACK
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">SCHEDULED CRON JOBS</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/cron-jobs', { method: 'POST', body: JSON.stringify(cronForm) });
                      setCronForm({ ...cronForm, command: '' });
                      await loadDashboard();
                    }}
                  >
                    <div className="grid-2">
                      <div>
                        <label>App</label>
                        <select required value={cronForm.appId} onChange={(e) => setCronForm({ ...cronForm, appId: e.target.value })}>
                          {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      </div>
                      <div><label>Cron Schedule</label><input required value={cronForm.schedule} onChange={(e) => setCronForm({ ...cronForm, schedule: e.target.value })} /></div>
                      <div><label>Command</label><input required value={cronForm.command} onChange={(e) => setCronForm({ ...cronForm, command: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">ADD CRON JOB</button></div>
                  </form>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>SCHEDULE</th><th>COMMAND</th><th>ACTION</th></tr></thead>
                    <tbody>
                      {cronJobs.map((c) => (
                        <tr key={c.id}>
                          <td>{c.schedule}</td><td>{c.command}</td>
                          <td><button className="danger" onClick={() => void api(`/api/cron-jobs/${c.id}`, { method: 'DELETE' }).then(loadDashboard)}>DELETE</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {tab === 'files' && <FileManager apps={apps} initialAppId={fmAppId} />}

          {tab === 'file-restore' && <FileRestoration apps={apps} />}

          {tab === 'databases' && <DatabaseManager tenants={tenants} apps={apps} />}

          {tab === 'tenants' && (
            <>
              {isAdmin ? (
                <>
                  <div className="kpi-grid">
                    <div className="kpi-card clickable" onClick={() => setUserMgmtFilter('resellers')}>
                      <div className="kpi-label"><span>RESELLERS</span><i className="fa-solid fa-building-shield fa-fw" /></div>
                      <div className="kpi-val">{resellers.length}</div>
                      <div className="kpi-sub">Active WHM Reseller Accounts</div>
                    </div>
                    <div className="kpi-card clickable" onClick={() => setUserMgmtFilter('reseller_users')}>
                      <div className="kpi-label"><span>RESELLER USERS</span><i className="fa-solid fa-users fa-fw" /></div>
                      <div className="kpi-val">{tenants.filter((t) => Boolean(t.resellerId)).length}</div>
                      <div className="kpi-sub">Accounts under Resellers</div>
                    </div>
                    <div className="kpi-card clickable" onClick={() => setUserMgmtFilter('direct_users')}>
                      <div className="kpi-label"><span>DIRECT ADMIN USERS</span><i className="fa-solid fa-user-check fa-fw" /></div>
                      <div className="kpi-val">{tenants.filter((t) => !t.resellerId).length}</div>
                      <div className="kpi-sub">Created directly by Admin</div>
                    </div>
                    <div className="kpi-card clickable" onClick={() => setUserMgmtFilter('kvm')}>
                      <div className="kpi-label"><span>KVM HOSTS &amp; POOLS</span><i className="fa-solid fa-server fa-fw" /></div>
                      <div className="kpi-val">{hosts.length} / {pools.length}</div>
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
                              if (f.id !== 'reseller_users') setSelectedResellerId(null);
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
                        onSubmit={async (e) => {
                          e.preventDefault();
                          await api('/api/tenants', {
                            method: 'POST',
                            body: JSON.stringify({
                              ...tenantForm,
                              resellerId: tenantForm.resellerId || undefined,
                            }),
                          });
                          setTenantForm({ name: '', slug: '', email: '', password: '', memoryLimitMb: 512, cpuLimitMillicores: 1000, resellerId: '' });
                          await loadDashboard();
                        }}
                      >
                        <div className="grid-2">
                          <div>
                            <label>Account Owner (Direct or Reseller)</label>
                            <select value={tenantForm.resellerId} onChange={(e) => setTenantForm({ ...tenantForm, resellerId: e.target.value })}>
                              <option value="">Admin (Direct User)</option>
                              {resellers.map((r) => (
                                <option key={r.id} value={r.id}>Reseller: {r.companyName}</option>
                              ))}
                            </select>
                          </div>
                          <div><label>Name</label><input required value={tenantForm.name} onChange={(e) => setTenantForm({ ...tenantForm, name: e.target.value })} /></div>
                          <div><label>Slug</label><input required value={tenantForm.slug} onChange={(e) => setTenantForm({ ...tenantForm, slug: e.target.value })} /></div>
                          <div><label>Email</label><input type="email" required value={tenantForm.email} onChange={(e) => setTenantForm({ ...tenantForm, email: e.target.value })} /></div>
                          <div><label>Password</label><input type="password" required minLength={12} value={tenantForm.password} onChange={(e) => setTenantForm({ ...tenantForm, password: e.target.value })} /></div>
                          <div><label>RAM (MB)</label><input type="number" value={tenantForm.memoryLimitMb} onChange={(e) => setTenantForm({ ...tenantForm, memoryLimitMb: Number(e.target.value) })} /></div>
                          <div><label>CPU (millicores)</label><input type="number" value={tenantForm.cpuLimitMillicores} onChange={(e) => setTenantForm({ ...tenantForm, cpuLimitMillicores: Number(e.target.value) })} /></div>
                        </div>
                        <div className="form-actions">
                          <button type="submit">
                            + CREATE {tenantForm.resellerId ? 'RESELLER USER' : 'DIRECT USER'}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>

                  {(userMgmtFilter === 'all' || userMgmtFilter === 'resellers') && (
                    <div className="panel">
                      <div className="panel-header">
                        <h3 className="panel-title">RESELLERS</h3>
                        <button className="secondary" onClick={() => setShowCreateResellerForm((s) => !s)}>
                          {showCreateResellerForm ? 'CLOSE FORM' : '+ CREATE RESELLER'}
                        </button>
                      </div>
                      {showCreateResellerForm && (
                        <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              await api('/api/resellers', { method: 'POST', body: JSON.stringify(resellerForm) });
                              setShowCreateResellerForm(false);
                              await loadDashboard();
                            }}
                          >
                            <div className="grid-2">
                              <div><label>Company</label><input required value={resellerForm.companyName} onChange={(e) => setResellerForm({ ...resellerForm, companyName: e.target.value })} /></div>
                              <div><label>Email</label><input type="email" required value={resellerForm.email} onChange={(e) => setResellerForm({ ...resellerForm, email: e.target.value })} /></div>
                              <div><label>First Name</label><input required value={resellerForm.firstName} onChange={(e) => setResellerForm({ ...resellerForm, firstName: e.target.value })} /></div>
                              <div><label>Last Name</label><input required value={resellerForm.lastName} onChange={(e) => setResellerForm({ ...resellerForm, lastName: e.target.value })} /></div>
                              <div><label>Password</label><input type="password" required minLength={12} value={resellerForm.password} onChange={(e) => setResellerForm({ ...resellerForm, password: e.target.value })} /></div>
                              <div>
                                <label>Assigned VM Pool</label>
                                <select required value={resellerForm.vmPoolId} onChange={(e) => setResellerForm({ ...resellerForm, vmPoolId: e.target.value })}>
                                  {pools.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                              </div>
                            </div>
                            <div className="form-actions"><button type="submit">+ CREATE RESELLER ACCOUNT</button></div>
                          </form>
                        </div>
                      )}
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>RESELLER COMPANY</th><th>EMAIL</th><th>USERS (USED / MAX)</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
                          <tbody>
                            {resellers
                              .filter((r) => !userMgmtSearch || r.companyName.toLowerCase().includes(userMgmtSearch.toLowerCase()) || r.email.toLowerCase().includes(userMgmtSearch.toLowerCase()))
                              .map((r) => {
                                const count = tenants.filter((t) => t.resellerId === r.id).length;
                                return (
                                  <tr key={r.id}>
                                    <td><strong>{r.companyName}</strong></td>
                                    <td>{r.email}</td>
                                    <td>{count} / {r.maxTenants}</td>
                                    <td><span className={`tag ${r.status === 'active' ? 'ok' : 'err'}`}>{r.status}</span></td>
                                    <td style={{ display: 'flex', gap: 6 }}>
                                      <button
                                        className="secondary"
                                        onClick={() => {
                                          setSelectedResellerId(r.id);
                                          setUserMgmtFilter('reseller_users');
                                        }}
                                      >
                                        VIEW USERS ({count})
                                      </button>
                                      {r.status === 'active' ? (
                                        <button className="danger" onClick={() => void api(`/api/resellers/${r.id}/suspend`, { method: 'POST' }).then(loadDashboard)}>SUSPEND</button>
                                      ) : (
                                        <button className="secondary" onClick={() => void api(`/api/resellers/${r.id}/restore`, { method: 'POST' }).then(loadDashboard)}>RESTORE</button>
                                      )}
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
                              ? 'RESELLER USERS'
                              : 'ALL USER ACCOUNTS (DIRECT & RESELLER)'}
                        </h3>
                        {selectedResellerId && (
                          <button className="secondary" onClick={() => setSelectedResellerId(null)}>CLEAR RESELLER FILTER</button>
                        )}
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>SLUG</th><th>OWNER EMAIL</th><th>ACCOUNT OWNER</th><th>KVM POOL</th><th>UID</th><th>STATUS</th><th>ACTION</th></tr></thead>
                          <tbody>
                            {tenants
                              .filter((t) => {
                                if (userMgmtFilter === 'direct_users' && t.resellerId) return false;
                                if (userMgmtFilter === 'reseller_users' && !t.resellerId) return false;
                                if (selectedResellerId && t.resellerId !== selectedResellerId) return false;
                                if (userMgmtSearch) {
                                  const q = userMgmtSearch.toLowerCase();
                                  return t.slug.toLowerCase().includes(q) || (t.ownerEmail ?? '').toLowerCase().includes(q);
                                }
                                return true;
                              })
                              .map((t) => {
                                const resOwner = resellers.find((r) => r.id === t.resellerId);
                                const pool = pools.find((p) => p.id === t.vmPoolId);
                                return (
                                  <tr key={t.id}>
                                    <td><strong>{t.slug}</strong></td>
                                    <td>{t.ownerEmail ?? '-'}</td>
                                    <td>
                                      {resOwner ? (
                                        <span className="tag ok">RESELLER: {resOwner.companyName}</span>
                                      ) : (
                                        <span className="tag">ADMIN (DIRECT)</span>
                                      )}
                                    </td>
                                    <td><code>{pool?.name ?? 'shared-host'}</code></td>
                                    <td>{t.linuxUid}</td>
                                    <td><span className={`tag ${t.status}`}>{t.status}</span></td>
                                    <td>
                                      {t.status === 'active'
                                        ? <button className="danger" onClick={() => void api(`/api/tenants/${t.id}/suspend`, { method: 'POST' }).then(loadDashboard)}>SUSPEND</button>
                                        : <button onClick={() => void api(`/api/tenants/${t.id}/restore`, { method: 'POST' }).then(loadDashboard)}>RESTORE</button>}
                                    </td>
                                  </tr>
                                );
                              })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {(userMgmtFilter === 'all' || userMgmtFilter === 'kvm') && (
                    <div className="panel">
                      <div className="panel-header">
                        <h3 className="panel-title">KVM HOSTS &amp; VM POOLS</h3>
                        <button className="secondary" onClick={() => setTab('infra')}>MANAGE KVM &amp; RESELLERS</button>
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>RESOURCE</th><th>TYPE</th><th>CAPACITY / DETAILS</th><th>STATUS</th></tr></thead>
                          <tbody>
                            {hosts.map((h) => <tr key={h.id}><td><strong>{h.name}</strong></td><td>KVM HOST</td><td>{h.totalCpuCores}C / {h.totalRamMb}MB ({h.hostname})</td><td><span className="tag ok">{h.status}</span></td></tr>)}
                            {pools.map((p) => <tr key={p.id}><td><strong>{p.name}</strong></td><td>VM POOL ({p.poolType})</td><td>{p.vcpuCount} vCPU / {p.ramMb}MB</td><td><span className="tag ok">{p.status}</span></td></tr>)}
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
                      <div className="kpi-val" style={{ fontSize: 18 }}>{myReseller?.companyName ?? 'Reseller'}</div>
                      <div className="kpi-sub">Status: {myReseller?.status?.toUpperCase() ?? 'ACTIVE'}</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">MY USERS QUOTA</div>
                      <div className="kpi-val">{tenants.length} / {myReseller?.maxTenants ?? '-'}</div>
                      <div className="kpi-sub">Accounts under your Reseller pool</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">ASSIGNED KVM POOL</div>
                      <div className="kpi-val" style={{ fontSize: 18 }}>{myReseller?.poolName ?? '—'}</div>
                      <div className="kpi-sub">Isolated Reseller VM Pool</div>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-header"><h3 className="panel-title">CREATE USER ACCOUNT</h3></div>
                    <div className="panel-body">
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          await api('/api/tenants', { method: 'POST', body: JSON.stringify(tenantForm) });
                          setTenantForm({ name: '', slug: '', email: '', password: '', memoryLimitMb: 512, cpuLimitMillicores: 1000, resellerId: '' });
                          await loadDashboard();
                        }}
                      >
                        <div className="grid-2">
                          <div><label>Name</label><input required value={tenantForm.name} onChange={(e) => setTenantForm({ ...tenantForm, name: e.target.value })} /></div>
                          <div><label>Slug</label><input required value={tenantForm.slug} onChange={(e) => setTenantForm({ ...tenantForm, slug: e.target.value })} /></div>
                          <div><label>Email</label><input type="email" required value={tenantForm.email} onChange={(e) => setTenantForm({ ...tenantForm, email: e.target.value })} /></div>
                          <div><label>Password</label><input type="password" required minLength={12} value={tenantForm.password} onChange={(e) => setTenantForm({ ...tenantForm, password: e.target.value })} /></div>
                          <div><label>RAM (MB)</label><input type="number" value={tenantForm.memoryLimitMb} onChange={(e) => setTenantForm({ ...tenantForm, memoryLimitMb: Number(e.target.value) })} /></div>
                          <div><label>CPU (millicores)</label><input type="number" value={tenantForm.cpuLimitMillicores} onChange={(e) => setTenantForm({ ...tenantForm, cpuLimitMillicores: Number(e.target.value) })} /></div>
                        </div>
                        <div className="form-actions"><button type="submit">+ CREATE USER</button></div>
                      </form>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-header"><h3 className="panel-title">MY USERS</h3></div>
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>SLUG</th><th>OWNER EMAIL</th><th>NETWORK</th><th>UID</th><th>STATUS</th><th>ACTION</th></tr></thead>
                        <tbody>
                          {tenants.map((t) => (
                            <tr key={t.id}>
                              <td><strong>{t.slug}</strong></td>
                              <td>{t.ownerEmail ?? '-'}</td>
                              <td>{t.dockerNetwork}</td>
                              <td>{t.linuxUid}</td>
                              <td><span className={`tag ${t.status}`}>{t.status}</span></td>
                              <td>
                                {t.status === 'active'
                                  ? <button className="danger" onClick={() => void api(`/api/tenants/${t.id}/suspend`, { method: 'POST' }).then(loadDashboard)}>SUSPEND</button>
                                  : <button onClick={() => void api(`/api/tenants/${t.id}/restore`, { method: 'POST' }).then(loadDashboard)}>RESTORE</button>}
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

          {tab === 'infra' && isAdmin && (
            <>
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">KVM / LIBVIRT HOSTS</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/infrastructure/hosts', { method: 'POST', body: JSON.stringify(hostForm) });
                      await loadDashboard();
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Host Name</label><input required value={hostForm.name} onChange={(e) => setHostForm({ ...hostForm, name: e.target.value })} /></div>
                      <div><label>Hostname / IP</label><input required value={hostForm.hostname} onChange={(e) => setHostForm({ ...hostForm, hostname: e.target.value })} /></div>
                      <div><label>CPU Cores</label><input type="number" value={hostForm.totalCpuCores} onChange={(e) => setHostForm({ ...hostForm, totalCpuCores: Number(e.target.value) })} /></div>
                      <div><label>RAM (MB)</label><input type="number" value={hostForm.totalRamMb} onChange={(e) => setHostForm({ ...hostForm, totalRamMb: Number(e.target.value) })} /></div>
                      <div><label>Disk (GB)</label><input type="number" value={hostForm.totalDiskGb} onChange={(e) => setHostForm({ ...hostForm, totalDiskGb: Number(e.target.value) })} /></div>
                      <div><label>SSH Private Key</label><textarea required rows={2} value={hostForm.sshPrivateKey} onChange={(e) => setHostForm({ ...hostForm, sshPrivateKey: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">REGISTER HOST</button></div>
                  </form>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>HOST</th><th>ADDRESS</th><th>CAPACITY</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {hosts.map((h) => <tr key={h.id}><td>{h.name}</td><td>{h.hostname}</td><td>{h.totalCpuCores}C / {h.totalRamMb}MB</td><td>{h.status}</td></tr>)}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">VM POOLS &amp; RESELLERS</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/infrastructure/pools', { method: 'POST', body: JSON.stringify(poolForm) });
                      await loadDashboard();
                    }}
                  >
                    <div className="grid-2">
                      <div>
                        <label>KVM Host</label>
                        <select required value={poolForm.hostId} onChange={(e) => setPoolForm({ ...poolForm, hostId: e.target.value })}>
                          {hosts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                        </select>
                      </div>
                      <div><label>Pool Name</label><input required value={poolForm.name} onChange={(e) => setPoolForm({ ...poolForm, name: e.target.value })} /></div>
                      <div>
                        <label>Pool Type</label>
                        <select value={poolForm.poolType} onChange={(e) => setPoolForm({ ...poolForm, poolType: e.target.value })}>
                          <option value="reseller">Reseller Pool</option>
                          <option value="direct">Direct Shared Pool</option>
                        </select>
                      </div>
                      <div><label>vCPUs</label><input type="number" value={poolForm.vcpuCount} onChange={(e) => setPoolForm({ ...poolForm, vcpuCount: Number(e.target.value) })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">PROVISION VM POOL</button></div>
                  </form>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/resellers', { method: 'POST', body: JSON.stringify(resellerForm) });
                      await loadDashboard();
                    }}
                    style={{ marginTop: 16 }}
                  >
                    <div className="grid-2">
                      <div><label>Company</label><input required value={resellerForm.companyName} onChange={(e) => setResellerForm({ ...resellerForm, companyName: e.target.value })} /></div>
                      <div><label>Email</label><input type="email" required value={resellerForm.email} onChange={(e) => setResellerForm({ ...resellerForm, email: e.target.value })} /></div>
                      <div><label>First Name</label><input required value={resellerForm.firstName} onChange={(e) => setResellerForm({ ...resellerForm, firstName: e.target.value })} /></div>
                      <div><label>Last Name</label><input required value={resellerForm.lastName} onChange={(e) => setResellerForm({ ...resellerForm, lastName: e.target.value })} /></div>
                      <div><label>Password</label><input type="password" required minLength={12} value={resellerForm.password} onChange={(e) => setResellerForm({ ...resellerForm, password: e.target.value })} /></div>
                      <div>
                        <label>Assigned VM Pool</label>
                        <select required value={resellerForm.vmPoolId} onChange={(e) => setResellerForm({ ...resellerForm, vmPoolId: e.target.value })}>
                          {pools.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="form-actions"><button type="submit">CREATE RESELLER</button></div>
                  </form>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>COMPANY</th><th>EMAIL</th><th>MAX TENANTS</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {resellers.map((r) => <tr key={r.id}><td>{r.companyName}</td><td>{r.email}</td><td>{r.maxTenants}</td><td>{r.status}</td></tr>)}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {(tab === 'mail-deliverability' || tab === 'mail-routing' || tab === 'mail-filters' || tab === 'mail-import') && (
            <EmailSuiteHub tab={tab} mailDomains={mailDomains} mailboxes={mailboxes} />
          )}

          {tab === 'mail' && (
            <>
              {isAdmin && (
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">ROUNDCUBE WEBMAIL CONFIGURATION</h3></div>
                  <div className="panel-body">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await api('/api/mail/config', { method: 'POST', body: JSON.stringify(mailCfgForm) });
                        await loadDashboard();
                      }}
                    >
                      <div className="grid-2">
                        <div><label>IMAP Host</label><input required value={mailCfgForm.imapHost} onChange={(e) => setMailCfgForm({ ...mailCfgForm, imapHost: e.target.value })} /></div>
                        <div><label>SMTP Host</label><input required value={mailCfgForm.smtpHost} onChange={(e) => setMailCfgForm({ ...mailCfgForm, smtpHost: e.target.value })} /></div>
                        <div><label>Roundcube Webmail URL</label><input required value={mailCfgForm.webmailUrl} onChange={(e) => setMailCfgForm({ ...mailCfgForm, webmailUrl: e.target.value })} /></div>
                        <div><label>Mail Hostname</label><input required value={mailCfgForm.mailHostname} onChange={(e) => setMailCfgForm({ ...mailCfgForm, mailHostname: e.target.value })} /></div>
                      </div>
                      <div className="form-actions"><button type="submit">SAVE &amp; VERIFY</button></div>
                    </form>
                  </div>
                </div>
              )}

              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">MAIL DOMAINS &amp; MAILBOXES</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/mail/domains', { method: 'POST', body: JSON.stringify(mailDomainForm) });
                      setMailDomainForm({ ...mailDomainForm, domain: '' });
                      await loadDashboard();
                    }}
                  >
                    <div className="grid-2">
                      <div>
                        <label>Tenant</label>
                        <select required value={mailDomainForm.tenantId} onChange={(e) => setMailDomainForm({ ...mailDomainForm, tenantId: e.target.value })}>
                          {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      </div>
                      <div><label>Domain</label><input required placeholder="example.com" value={mailDomainForm.domain} onChange={(e) => setMailDomainForm({ ...mailDomainForm, domain: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">ADD MAIL DOMAIN</button></div>
                  </form>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/mail/mailboxes', { method: 'POST', body: JSON.stringify(mailboxForm) });
                      setMailboxForm({ ...mailboxForm, localPart: '', name: '', password: '' });
                      await loadDashboard();
                    }}
                    style={{ marginTop: 16 }}
                  >
                    <div className="grid-2">
                      <div>
                        <label>Mail Domain</label>
                        <select required value={mailboxForm.mailDomainId} onChange={(e) => setMailboxForm({ ...mailboxForm, mailDomainId: e.target.value })}>
                          {mailDomains.map((d) => <option key={d.id} value={d.id}>{d.domain}</option>)}
                        </select>
                      </div>
                      <div><label>Local Part</label><input required value={mailboxForm.localPart} onChange={(e) => setMailboxForm({ ...mailboxForm, localPart: e.target.value })} /></div>
                      <div><label>Display Name</label><input required value={mailboxForm.name} onChange={(e) => setMailboxForm({ ...mailboxForm, name: e.target.value })} /></div>
                      <div>
                        <label>Password (min 10 chars)</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input type="password" required minLength={10} value={mailboxForm.password} onChange={(e) => setMailboxForm({ ...mailboxForm, password: e.target.value })} />
                          <button
                            type="button"
                            className="secondary"
                            title="Copy password"
                            style={{ marginBottom: 10, padding: '6px 10px' }}
                            disabled={!mailboxForm.password}
                            onClick={() => {
                              void navigator.clipboard?.writeText(mailboxForm.password);
                            }}
                          >
                            <i className="fa-regular fa-copy fa-fw" />
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            style={{ marginBottom: 10, whiteSpace: 'nowrap' }}
                            onClick={() => {
                              setPwGenModal({ open: true, password: generateRandomPassword(), copied: false, consent: false });
                            }}
                          >
                            GENERATE
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="form-actions"><button type="submit">CREATE MAILBOX</button></div>
                  </form>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>EMAIL</th><th>NAME</th><th>QUOTA</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {mailboxes.map((m) => (
                        <tr key={m.id}><td>{m.email}</td><td>{m.name}</td><td>{m.quotaMb} MB</td><td>{m.status}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {mailDomains.length > 0 && (
                  <div className="panel-body">
                    <button
                      className="secondary"
                      onClick={async () => {
                        const res = await api<Record<string, unknown>>(`/api/mail/deliverability/${mailDomains[0].id}`);
                        setDeliverability(JSON.stringify(res, null, 2));
                      }}
                    >
                      CHECK DELIVERABILITY ({mailDomains[0].domain})
                    </button>
                    {deliverability && <div className="log-box" style={{ marginTop: 10 }}>{deliverability}</div>}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'ssl' && (
            <>
              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title"><i className="fa-solid fa-lock fa-fw" /> LET&apos;S ENCRYPT SSL &amp; HTTPS</h3>
                  <span className="tag ok">CADDY ACME AUTO-RENEW</span>
                </div>
                <div className="panel-body">
                  {sslIssueMsg && <div style={{ marginBottom: 10, fontSize: 11, color: 'var(--ok)' }}>{sslIssueMsg}</div>}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setError(null);
                      setSslIssueMsg(null);
                      try {
                        const res = await api<{ domain: string; tlsStatus: string }>('/api/security/ssl/issue', {
                          method: 'POST',
                          body: JSON.stringify(sslIssueForm),
                        });
                        setSslIssueMsg(`Issued Let's Encrypt SSL (${sslIssueForm.challengeType}) for ${res.domain}`);
                        await loadDashboard();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'SSL issuance failed');
                      }
                    }}
                    style={{ marginBottom: 16 }}
                  >
                    <div className="grid-2">
                      <div>
                        <label>Hosted Domain</label>
                        <input required placeholder="app.example.com" value={sslIssueForm.domain} onChange={(e) => setSslIssueForm({ ...sslIssueForm, domain: e.target.value })} />
                      </div>
                      <div>
                        <label>ACME Challenge</label>
                        <select value={sslIssueForm.challengeType} onChange={(e) => setSslIssueForm({ ...sslIssueForm, challengeType: e.target.value as 'http-01' | 'dns-01' })}>
                          <option value="http-01">HTTP-01 (Automatic)</option>
                          <option value="dns-01">DNS-01 (Wildcard)</option>
                        </select>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                      <button type="submit">
                        <i className="fa-solid fa-certificate fa-fw" /> ISSUE LET&apos;S ENCRYPT SSL
                      </button>
                    </div>
                  </form>

                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>DOMAIN</th><th>APP</th><th>DNS</th><th>TLS STATUS</th><th>ACTION</th></tr></thead>
                      <tbody>
                        {sslDomainsList.map((d) => (
                          <tr key={d.id}>
                            <td><strong>{d.domain}</strong></td>
                            <td>{d.appName}</td>
                            <td>{d.dnsVerified ? 'VERIFIED' : 'PENDING'}</td>
                            <td><span className={`tag ${d.tlsStatus === 'active' ? 'ok' : 'warn'}`}>{d.tlsStatus}</span></td>
                            <td>
                              <button
                                className="secondary"
                                onClick={async () => {
                                  setError(null);
                                  try {
                                    await api('/api/security/ssl/issue', {
                                      method: 'POST',
                                      body: JSON.stringify({ domain: d.domain, challengeType: 'http-01' }),
                                    });
                                    setSslIssueMsg(`Issued/Renewed Let's Encrypt SSL for ${d.domain}`);
                                    await loadDashboard();
                                  } catch (err) {
                                    setError(err instanceof Error ? err.message : 'SSL issuance failed');
                                  }
                                }}
                              >
                                {d.tlsStatus === 'active' ? 'RENEW SSL' : 'ENABLE HTTPS'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">SSL / TLS CERTIFICATE INSPECTOR</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await api<Record<string, unknown>>(`/api/security/ssl/${encodeURIComponent(sslDomainQuery)}`);
                      setSslInfo(JSON.stringify(res, null, 2));
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Domain</label><input required placeholder="panel.example.com" value={sslDomainQuery} onChange={(e) => setSslDomainQuery(e.target.value)} /></div>
                      <div style={{ display: 'flex', alignItems: 'flex-end', marginBottom: 10 }}><button type="submit">INSPECT CERTIFICATE</button></div>
                    </div>
                  </form>
                  {sslInfo && <div className="log-box">{sslInfo}</div>}
                </div>
              </div>
            </>
          )}

          {tab === 'security' && (
            <>
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">SCOPED API TOKENS</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await api<{ token: string }>('/api/security/tokens', {
                        method: 'POST',
                        body: JSON.stringify({ ...tokenForm, scopes: ['read', 'deploy'] }),
                      });
                      setCreatedRawToken(res.token);
                      setTokenForm({ name: '', expiresInDays: 90 });
                      await loadDashboard();
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Token Name</label><input required value={tokenForm.name} onChange={(e) => setTokenForm({ ...tokenForm, name: e.target.value })} /></div>
                      <div><label>Expires (Days)</label><input type="number" required value={tokenForm.expiresInDays} onChange={(e) => setTokenForm({ ...tokenForm, expiresInDays: Number(e.target.value) })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">CREATE API TOKEN</button></div>
                  </form>
                  {createdRawToken && (
                    <div className="log-box" style={{ marginTop: 10 }}>
                      SAVE THIS TOKEN NOW (SHOWN ONCE): {createdRawToken}
                    </div>
                  )}
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>NAME</th><th>PREFIX</th><th>SCOPES</th><th>ACTION</th></tr></thead>
                    <tbody>
                      {apiTokens.map((t) => (
                        <tr key={t.id}>
                          <td>{t.name}</td><td>{t.tokenPrefix}...</td><td>{t.scopes.join(', ')}</td>
                          <td><button className="danger" onClick={() => void api(`/api/security/tokens/${t.id}`, { method: 'DELETE' }).then(loadDashboard)}>REVOKE</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {isAdmin && (
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">IP BLOCKER</h3></div>
                  <div className="panel-body">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await api('/api/security/ip-rules', { method: 'POST', body: JSON.stringify(ipRuleForm) });
                        setIpRuleForm({ cidr: '', action: 'deny', note: '' });
                        await loadDashboard();
                      }}
                    >
                      <div className="grid-2">
                        <div><label>IP / CIDR</label><input required placeholder="185.220.101.0/24" value={ipRuleForm.cidr} onChange={(e) => setIpRuleForm({ ...ipRuleForm, cidr: e.target.value })} /></div>
                        <div><label>Note</label><input value={ipRuleForm.note} onChange={(e) => setIpRuleForm({ ...ipRuleForm, note: e.target.value })} /></div>
                      </div>
                      <div className="form-actions"><button type="submit">ADD IP RULE</button></div>
                    </form>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>CIDR</th><th>ACTION</th><th>NOTE</th><th>REMOVE</th></tr></thead>
                      <tbody>
                        {ipRules.map((r) => (
                          <tr key={r.id}>
                            <td>{r.cidr}</td><td>{r.action}</td><td>{r.note ?? '-'}</td>
                            <td><button className="danger" onClick={() => void api(`/api/security/ip-rules/${r.id}`, { method: 'DELETE' }).then(loadDashboard)}>REMOVE</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'server-status' && (isAdmin || user.role === 'reseller') && (
            <>
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">SERVER UPTIME</div>
                  <div className="kpi-val" style={{ fontSize: 18 }}>{serverStatus?.uptimeFormatted ?? '—'}</div>
                  <div className="kpi-sub">Booted: {serverStatus ? new Date(serverStatus.bootedAt).toLocaleString() : '—'}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">CPU LOAD (1M / 5M / 15M)</div>
                  <div className="kpi-val" style={{ fontSize: 18 }}>
                    {serverStatus ? serverStatus.loadAvg.map((n) => n.toFixed(2)).join(' / ') : '—'}
                  </div>
                  <div className="kpi-sub">{serverStatus?.cpuCores ?? 0} Cores // {serverStatus?.cpuUsagePct ?? 0}% Utilization</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">MEMORY USAGE</div>
                  <div className="kpi-val" style={{ fontSize: 18 }}>
                    {serverStatus ? `${(serverStatus.usedMemMb / 1024).toFixed(1)} / ${(serverStatus.totalMemMb / 1024).toFixed(1)} GB` : '—'}
                  </div>
                  <div className="kpi-sub">{serverStatus?.memUsagePct ?? 0}% Used // {serverStatus ? `${(serverStatus.freeMemMb / 1024).toFixed(1)} GB Free` : '—'}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">ROOT DISK USAGE</div>
                  <div className="kpi-val" style={{ fontSize: 18 }}>
                    {serverStatus ? `${serverStatus.diskUsedGb} / ${serverStatus.diskTotalGb} GB` : '—'}
                  </div>
                  <div className="kpi-sub">{serverStatus?.diskUsagePct ?? 0}% Used // {serverStatus?.diskFreeGb ?? 0} GB Free</div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">SERVICE HEALTH &amp; UPTIME</h3>
                  <button
                    className="secondary"
                    onClick={() => void api<typeof serverStatus>('/api/system/status').then(setServerStatus)}
                  >
                    <i className="fa-solid fa-rotate fa-fw" /> REFRESH
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>SERVICE</th><th>SYSTEMD UNIT</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {(serverStatus?.services ?? []).map((s) => (
                        <tr key={s.unit}>
                          <td>{s.name}</td>
                          <td><code>{s.unit}</code></td>
                          <td>
                            <span className={`tag ${s.status === 'RUNNING' ? 'ok' : s.status === 'STOPPED' ? 'err' : ''}`}>
                              {s.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {tab === 'server-info' && isAdmin && (
            <>
              <div className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">SERVER HARDWARE &amp; OS INFORMATION (DIRECT)</h3>
                  <button
                    className="secondary"
                    onClick={() => void api<typeof serverInfo>('/api/system/info').then(setServerInfo)}
                  >
                    <i className="fa-solid fa-rotate fa-fw" /> REFRESH HARDWARE
                  </button>
                </div>
                <div className="grid-2" style={{ padding: 16 }}>
                  <table>
                    <tbody>
                      <tr><td style={{ color: 'var(--muted)', width: 170 }}>HOSTNAME</td><td><strong>{serverInfo?.hostname ?? '—'}</strong></td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>OS DISTRO</td><td>{serverInfo?.os ?? '—'}</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>KERNEL</td><td>{serverInfo?.kernel ?? '—'} ({serverInfo?.arch ?? '—'})</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>VIRTUALIZATION</td><td>{serverInfo?.virtualization ?? '—'}</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>UPTIME</td><td>{serverInfo?.uptimeFormatted ?? '—'}</td></tr>
                    </tbody>
                  </table>
                  <table>
                    <tbody>
                      <tr><td style={{ color: 'var(--muted)', width: 170 }}>CPU MODEL</td><td><strong>{serverInfo?.cpu.model ?? '—'}</strong></td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>CORES / CLOCK</td><td>{serverInfo ? `${serverInfo.cpu.cores} Cores @ ${serverInfo.cpu.speedMhz} MHz` : '—'}</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>RAM (PHYSICAL)</td><td>{serverInfo ? `${serverInfo.memory.totalMb} MB (Used: ${serverInfo.memory.usedMb} MB / Avail: ${serverInfo.memory.availableMb} MB)` : '—'}</td></tr>
                      <tr><td style={{ color: 'var(--muted)' }}>SWAP</td><td>{serverInfo ? `${serverInfo.memory.swapTotalMb} MB (Used: ${serverInfo.memory.swapUsedMb} MB)` : '—'}</td></tr>
                      <tr>
                        <td style={{ color: 'var(--muted)' }}>GPU / GRAPHICS</td>
                        <td>
                          {serverInfo?.gpus?.length
                            ? serverInfo.gpus.map((g) => `${g.model} (${g.vram})`).join('; ')
                            : 'No discrete GPU detected'}
                        </td>
                      </tr>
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
                        {(serverInfo?.disks ?? []).length > 0 ? (
                          serverInfo!.disks.map((d) => (
                            <tr key={d.name}>
                              <td><code>{d.name}</code></td>
                              <td><span className={`tag ${d.mediaType.includes('SSD') ? 'ok' : ''}`}>{d.mediaType}</span></td>
                              <td>{d.model}</td>
                              <td>{d.size}</td>
                              <td>{d.transport}</td>
                            </tr>
                          ))
                        ) : (
                          <tr><td colSpan={5} style={{ color: 'var(--muted)' }}>Block device enumeration via lsblk (Linux host)</td></tr>
                        )}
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
                        {(serverInfo?.filesystems ?? []).map((fs) => (
                          <tr key={`${fs.filesystem}-${fs.mount}`}>
                            <td><code>{fs.mount}</code></td>
                            <td><code>{fs.filesystem}</code></td>
                            <td>{fs.usedGb} / {fs.totalGb} GB</td>
                            <td>{fs.availGb} GB</td>
                            <td>{fs.usePct}</td>
                          </tr>
                        ))}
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
                      {(serverInfo?.networkInterfaces ?? []).map((n, i) => (
                        <tr key={`${n.iface}-${n.address}-${i}`}>
                          <td><code>{n.iface}</code></td>
                          <td>{n.family}</td>
                          <td><code>{n.address}</code></td>
                          <td><code>{n.mac}</code></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {(tab === 'projects' || tab === 'services' || tab === 'storages' || tab === 'notifications' || tab === 'terminal') && (
            <PlatformHub tab={tab} tenants={tenants} isAdmin={isAdmin} />
          )}

          {(tab === 'pkg-add' || tab === 'pkg-delete' || tab === 'pkg-edit' || tab === 'pkg-features') && user.role !== 'customer' && (
            <PackagesHub
              tab={tab}
              isAdmin={isAdmin}
              resellers={resellers}
              tenants={tenants}
              onRefreshDashboard={loadDashboard}
            />
          )}

          {(tab === 'registries' || tab === 'tunnels' || tab === 'observability' || tab === 'enterprise-sec') && (
            <EnterpriseHub tab={tab} isAdmin={isAdmin} apps={apps} />
          )}

          {(tab === 'backups' || tab === 'backup-s3' || tab === 'backup-audit') && (
            <BackupHub
              tab={tab}
              isAdmin={isAdmin}
              resellers={resellers}
              tenants={tenants}
              apps={apps}
            />
          )}

          {tab === 'ops' && isAdmin && (
            <>
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">SMTP ALERTS</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/notifications/settings', { method: 'POST', body: JSON.stringify(smtpForm) });
                    }}
                  >
                    <div className="grid-2">
                      <div><label>SMTP Host</label><input required value={smtpForm.smtpHost} onChange={(e) => setSmtpForm({ ...smtpForm, smtpHost: e.target.value })} /></div>
                      <div><label>SMTP Port</label><input type="number" required value={smtpForm.smtpPort} onChange={(e) => setSmtpForm({ ...smtpForm, smtpPort: Number(e.target.value) })} /></div>
                      <div><label>SMTP User</label><input required value={smtpForm.smtpUser} onChange={(e) => setSmtpForm({ ...smtpForm, smtpUser: e.target.value })} /></div>
                      <div><label>SMTP Password</label><input type="password" required value={smtpForm.smtpPassword} onChange={(e) => setSmtpForm({ ...smtpForm, smtpPassword: e.target.value })} /></div>
                      <div><label>From Email</label><input type="email" required value={smtpForm.fromEmail} onChange={(e) => setSmtpForm({ ...smtpForm, fromEmail: e.target.value })} /></div>
                      <div><label>Alert Email</label><input type="email" required value={smtpForm.alertEmail} onChange={(e) => setSmtpForm({ ...smtpForm, alertEmail: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">SAVE SETTINGS</button></div>
                  </form>
                </div>
              </div>

              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">TRACK DNS DIAGNOSTIC</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await api<Record<string, unknown>>(`/api/system/dns-lookup?domain=${encodeURIComponent(dnsQuery)}`);
                      setDnsLookupResult(JSON.stringify(res, null, 2));
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Domain</label><input required placeholder="example.com" value={dnsQuery} onChange={(e) => setDnsQuery(e.target.value)} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">LOOKUP DNS</button></div>
                  </form>
                  {dnsLookupResult && <div className="log-box">{dnsLookupResult}</div>}
                </div>
              </div>

              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">AUDIT LOG (LATEST 100)</h3></div>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>TIME</th><th>ACTION</th><th>TARGET</th></tr></thead>
                    <tbody>
                      {auditLogs.map((a) => (
                        <tr key={a.id}><td>{new Date(a.createdAt).toLocaleString()}</td><td>{a.action}</td><td>{a.targetType} {a.targetId ?? ''}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {tab === 'profile' && (
            <>
              {profileMsg && (
                <div className="toast-bar" style={{ marginBottom: 16, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
                  <span>{profileMsg}</span>
                  <button className="secondary" onClick={() => setProfileMsg(null)}>DISMISS</button>
                </div>
              )}
              <div className="grid-2">
                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">CONTACT INFORMATION</h3></div>
                  <div className="panel-body">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setError(null);
                        await api('/api/profile', {
                          method: 'PUT',
                          body: JSON.stringify({
                            firstName: profileForm.firstName,
                            lastName: profileForm.lastName,
                            mobileNo: profileForm.mobileNo,
                            address: profileForm.address,
                            postalCode: profileForm.postalCode,
                            country: profileForm.country,
                          }),
                        });
                        setProfileMsg('Profile updated');
                      }}
                    >
                      <div className="grid-2">
                        <div><label>First Name</label><input required value={profileForm.firstName} onChange={(e) => setProfileForm({ ...profileForm, firstName: e.target.value })} /></div>
                        <div><label>Last Name</label><input required value={profileForm.lastName} onChange={(e) => setProfileForm({ ...profileForm, lastName: e.target.value })} /></div>
                        <div><label>Email</label><input readOnly value={profileForm.email} /></div>
                        <div><label>Mobile No</label><input value={profileForm.mobileNo} onChange={(e) => setProfileForm({ ...profileForm, mobileNo: e.target.value })} /></div>
                        <div><label>Address</label><input value={profileForm.address} onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })} /></div>
                        <div><label>Postal Code</label><input value={profileForm.postalCode} onChange={(e) => setProfileForm({ ...profileForm, postalCode: e.target.value })} /></div>
                        <div><label>Country</label><input value={profileForm.country} onChange={(e) => setProfileForm({ ...profileForm, country: e.target.value })} /></div>
                      </div>
                      <div className="form-actions">
                        <button type="submit"><i className="fa-solid fa-floppy-disk fa-fw" /> SAVE PROFILE</button>
                      </div>
                    </form>
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header">
                    <h3 className="panel-title">TWO-FACTOR AUTHENTICATION (2FA)</h3>
                    <span className={`tag ${profileForm.totpEnabled ? 'ok' : 'warn'}`}>
                      {profileForm.totpEnabled ? 'ENABLED' : 'DISABLED'}
                    </span>
                  </div>
                  <div className="panel-body">
                    {!profileForm.totpEnabled && !profileEnrollData && (
                      <button
                        onClick={async () => {
                          const res = await api<{ manualKey: string; otpauthUri: string }>('/api/auth/2fa/enroll/begin', { method: 'POST' });
                          setProfileEnrollData(res);
                        }}
                      >
                        <i className="fa-solid fa-shield-halved fa-fw" /> ENABLE TOTP 2FA
                      </button>
                    )}

                    {profileEnrollData && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const res = await api<{ recoveryCodes: string[] }>('/api/auth/2fa/enroll/confirm', {
                            method: 'POST',
                            body: JSON.stringify({ code: profile2faCode }),
                          });
                          setProfileRecoveryCodes(res.recoveryCodes);
                          setProfileEnrollData(null);
                          setProfile2faCode('');
                          setProfileMsg('2FA enabled');
                          await loadDashboard();
                        }}
                      >
                        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
                          <TotpQrCode otpauthUri={profileEnrollData.otpauthUri} size={140} />
                          <div className="log-box" style={{ flex: 1, minWidth: 220 }}>
                            KEY: {profileEnrollData.manualKey}{'\n'}URI: {profileEnrollData.otpauthUri}
                          </div>
                        </div>
                        <label>6-Digit Authenticator Code</label>
                        <input required value={profile2faCode} onChange={(e) => setProfile2faCode(e.target.value)} />
                        <button type="submit">CONFIRM &amp; ENABLE 2FA</button>
                      </form>
                    )}

                    {profileForm.totpEnabled && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          onClick={async () => {
                            const res = await api<{ recoveryCodes: string[] }>('/api/auth/2fa/regenerate-recovery', { method: 'POST' });
                            setProfileRecoveryCodes(res.recoveryCodes);
                            setProfileMsg('Regenerated single-use recovery codes');
                          }}
                        >
                          <i className="fa-solid fa-key fa-fw" /> REGENERATE RECOVERY CODES
                        </button>
                      </div>
                    )}

                    {profileRecoveryCodes && (
                      <div className="log-box" style={{ marginTop: 12 }}>
                        {profileRecoveryCodes.join('\n')}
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
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setError(null);
                        await api('/api/profile/password', { method: 'POST', body: JSON.stringify(pwForm) });
                        setPwForm({ currentPassword: '', newPassword: '' });
                        setProfileMsg('Password updated');
                      }}
                    >
                      <label>Current Password</label>
                      <input type="password" required value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} />
                      <label>New Password (min 12 chars)</label>
                      <input type="password" required minLength={12} value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} />
                      <button type="submit"><i className="fa-solid fa-lock fa-fw" /> UPDATE PASSWORD</button>
                    </form>
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header"><h3 className="panel-title">ACTIVE SESSIONS</h3></div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>IP ADDRESS</th><th>CLIENT</th><th>ACTION</th></tr></thead>
                      <tbody>
                        {activeSessions.map((s) => (
                          <tr key={s.id}>
                            <td>{s.ipAddress ?? '-'}</td>
                            <td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.userAgent ?? 'Browser'}</td>
                            <td>
                              {s.isCurrent ? (
                                <span className="tag ok">CURRENT</span>
                              ) : (
                                <button className="danger" onClick={() => void api(`/api/profile/sessions/${s.id}`, { method: 'DELETE' }).then(loadDashboard)}>
                                  REVOKE
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
        {pwGenModal.open && (
          <div className="modal-backdrop" onClick={() => setPwGenModal((m) => ({ ...m, open: false }))}>
            <div className="panel modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
              <div className="panel-header">
                <h3 className="panel-title">CONFIRM GENERATED PASSWORD</h3>
                <button className="secondary" onClick={() => setPwGenModal((m) => ({ ...m, open: false }))}>CLOSE</button>
              </div>
              <div className="panel-body">
                <p style={{ color: 'var(--muted)', marginBottom: 10 }}>
                  Copy this generated password to a safe place before using it.
                </p>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
                  <input readOnly value={pwGenModal.password} style={{ marginBottom: 0, fontFamily: 'monospace', fontWeight: 600 }} />
                  <button
                    type="button"
                    className="secondary"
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
                    className="secondary"
                    onClick={() => {
                      setPwGenModal({ open: true, password: generateRandomPassword(), copied: false, consent: false });
                    }}
                  >
                    REGENERATE
                  </button>
                  <button
                    type="button"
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
          <span>SERVERDESK CONTROL PANEL // v{health?.panelVersion ?? '0.1.0'}</span>
          <span>&copy; {new Date().getFullYear()} SERVERDESK. ALL RIGHTS RESERVED.</span>
        </footer>
      </div>
    </div>
  );
}
