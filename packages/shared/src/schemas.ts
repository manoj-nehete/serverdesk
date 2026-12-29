import { z } from 'zod';

export const roleSchema = z.enum(['owner', 'operator', 'reseller', 'customer']);
export type UserRole = z.infer<typeof roleSchema>;

export const hostingModeSchema = z.enum(['vps_shared', 'dedicated_shared', 'dedicated_reseller']);
export type HostingMode = z.infer<typeof hostingModeSchema>;

export const appTypeSchema = z.enum([
  'auto',
  'static_html',
  'node_express',
  'react_static',
  'nextjs_static',
  'nextjs_ssr',
  'python',
  'go',
  'php',
  'docker',
]);
export type AppType = z.infer<typeof appTypeSchema>;

export const deploySourceSchema = z.enum([
  'static_upload',
  'git_private',
  'git_public',
  'hello_world',
]);
export type DeploySource = z.infer<typeof deploySourceSchema>;

export const nodeVersionSchema = z.enum(['18', '20', '22']);
export type NodeVersion = z.infer<typeof nodeVersionSchema>;

export const slugSchema = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, 'Slug must be lowercase alphanumeric and hyphens.');

export const setupOwnerSchema = z.object({
  setupToken: z.string().min(16),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255),
  username: z.literal('root').default('root'),
  password: z.string().min(12).max(128),
  panelAddress: z.string().trim().min(3).max(255),
  panelAddressType: z.enum(['hostname', 'ip']).default('hostname'),
  hostingMode: hostingModeSchema.default('vps_shared'),
  appsBaseDomain: z.string().trim().min(3).max(255).optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
});

export const totpVerifySchema = z.object({
  code: z.string().trim().min(6).max(20),
});

export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema,
  email: z.string().trim().email().max(255),
  password: z.string().min(12).max(128),
  cpuLimitMillicores: z.number().int().min(250).max(16000).default(1000),
  memoryLimitMb: z.number().int().min(128).max(65536).default(512),
  diskLimitMb: z.number().int().min(256).max(512000).default(2048),
  maxProjects: z.number().int().min(1).max(100).default(5),
  resellerId: z.string().uuid().optional(),
});

export const envVarEntrySchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'Invalid environment variable name.'),
  value: z.string().max(16384),
});

export const createAppSchema = z
  .object({
    tenantId: z.string().uuid(),
    name: z.string().trim().min(2).max(80),
    slug: slugSchema,
    appType: appTypeSchema.default('auto'),
    deploySource: deploySourceSchema.default('git_public'),
    nodeVersion: nodeVersionSchema.default('22'),
    gitUrl: z.string().trim().max(500).optional(),
    gitDeployKey: z.string().max(8192).optional(),
    gitAccessToken: z.string().max(512).optional(),
    uploadFileName: z.string().trim().max(255).optional(),
    uploadArchiveBase64: z.string().max(25_000_000).optional(),
    helloWorldTemplate: z.enum(['static', 'node_express']).default('static'),
    branch: z.string().trim().min(1).max(120).default('main'),
    rootDirectory: z.string().trim().max(200).default('.'),
    buildCommand: z.string().trim().max(255).optional(),
    outputDirectory: z.string().trim().max(200).optional(),
    startCommand: z.string().trim().min(1).max(255).default('npm start'),
    port: z.number().int().min(1024).max(65535).default(3000),
    healthCheckPath: z
      .string()
      .trim()
      .startsWith('/')
      .max(120)
      .default('/health'),
    envVars: z.array(envVarEntrySchema).max(100).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.deploySource === 'git_public' || data.deploySource === 'git_private') {
      const u = data.gitUrl ?? '';
      if (u.length < 5 || (!u.startsWith('https://') && !u.startsWith('http://') && !u.startsWith('git@'))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['gitUrl'],
          message: 'Git URL must use https://, http://, or git@ SSH.',
        });
      }
    }
    if (data.deploySource === 'static_upload' && !data.uploadArchiveBase64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['uploadArchiveBase64'],
        message: 'Please select a .zip, .tar.gz, or .html file to upload.',
      });
    }
  });

export const triggerDeploySchema = z.object({
  branch: z.string().trim().min(1).max(120).optional(),
  appType: appTypeSchema.optional(),
  nodeVersion: nodeVersionSchema.optional(),
  rootDirectory: z.string().trim().max(200).optional(),
  buildCommand: z.string().trim().max(255).optional(),
  outputDirectory: z.string().trim().max(200).optional(),
  startCommand: z.string().trim().min(1).max(255).optional(),
  port: z.number().int().min(1024).max(65535).optional(),
  healthCheckPath: z.string().trim().startsWith('/').max(120).optional(),
  envVars: z.array(envVarEntrySchema).max(100).optional(),
});

export const rollbackSchema = z.object({
  releaseId: z.string().uuid(),
});

export const addDomainSchema = z.object({
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'Invalid domain name.'),
  pathPrefix: z.string().trim().startsWith('/').max(100).default('/'),
});

export const createKvmHostSchema = z.object({
  name: z.string().trim().min(2).max(80),
  hostname: z.string().trim().min(3).max(255),
  sshUser: z.string().trim().min(1).max(64).default('root'),
  sshPrivateKey: z.string().min(20).max(16384),
  totalCpuCores: z.number().int().min(1).max(256),
  totalRamMb: z.number().int().min(2048).max(2097152),
  totalDiskGb: z.number().int().min(20).max(100000),
});

export const createVmPoolSchema = z.object({
  hostId: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  poolType: z.enum(['direct', 'reseller']),
  vcpuCount: z.number().int().min(1).max(128),
  ramMb: z.number().int().min(1024).max(524288),
  diskGb: z.number().int().min(10).max(20000),
});

export const createResellerSchema = z.object({
  companyName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  password: z.string().min(12).max(128),
  vmPoolId: z.string().uuid(),
  maxTenants: z.number().int().min(1).max(500).default(20),
});

export const mailServerConfigSchema = z.object({
  imapHost: z.string().trim().min(3).max(255),
  smtpHost: z.string().trim().min(3).max(255),
  webmailUrl: z.string().trim().url(),
  mailHostname: z.string().trim().min(3).max(255),
});

export const createMailDomainSchema = z.object({
  tenantId: z.string().uuid(),
  domain: z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
  maxMailboxes: z.number().int().min(1).max(500).default(10),
  quotaMb: z.number().int().min(256).max(102400).default(5120),
});

export const createMailboxSchema = z.object({
  mailDomainId: z.string().uuid(),
  localPart: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]+$/),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(10).max(128),
  quotaMb: z.number().int().min(128).max(51200).default(1024),
});

export const createMailAliasSchema = z.object({
  mailDomainId: z.string().uuid(),
  address: z.string().trim().email(),
  goto: z.string().trim().min(3).max(500),
});

export const notificationSettingsSchema = z.object({
  smtpHost: z.string().trim().min(3).max(255),
  smtpPort: z.number().int().min(1).max(65535).default(587),
  smtpUser: z.string().trim().min(1).max(255),
  smtpPassword: z.string().min(1).max(512),
  fromEmail: z.string().trim().email(),
  alertEmail: z.string().trim().email(),
  enabled: z.boolean().default(true),
});

export const triggerBackupSchema = z.object({
  scope: z.enum(['root', 'panel', 'reseller', 'user', 'app', 'database']),
  appId: z.string().uuid().optional(),
  targetId: z.string().trim().max(120).optional(),
  storageId: z.string().trim().max(120).optional(),
});

export const importRestoreBackupSchema = z.object({
  targetType: z.enum(['app', 'database']).default('app'),
  targetId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(255),
  archiveBase64: z.string().min(4).max(40_000_000),
});

export const createApiTokenSchema = z.object({
  name: z.string().trim().min(2).max(80),
  scopes: z.array(z.enum(['read', 'deploy', 'mail', 'admin'])).min(1),
  expiresInDays: z.number().int().min(1).max(365).default(90),
});

export const createIpRuleSchema = z.object({
  appId: z.string().uuid().optional(),
  cidr: z.string().trim().min(3).max(64),
  action: z.enum(['deny', 'allow']).default('deny'),
  note: z.string().trim().max(120).optional(),
});

export const createCronJobSchema = z.object({
  appId: z.string().uuid(),
  schedule: z.string().trim().min(5).max(64),
  command: z.string().trim().min(1).max(500),
});

export const createRedirectSchema = z.object({
  sourcePath: z.string().trim().startsWith('/').max(200),
  targetUrl: z.string().trim().url().max(500),
  statusCode: z.union([z.literal(301), z.literal(302)]).default(301),
});

export const createAutoresponderSchema = z.object({
  mailboxId: z.string().uuid(),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(4000),
  enabled: z.boolean().default(true),
});

export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  mobileNo: z.string().trim().max(40).optional(),
  address: z.string().trim().max(255).optional(),
  postalCode: z.string().trim().max(32).optional(),
  country: z.string().trim().max(80).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(12).max(128),
});

export const createDatabaseSchema = z.object({
  tenantId: z.string().uuid(),
  dbName: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,40}$/, 'Database name must be lowercase alphanumeric/underscores.'),
  dbUser: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,40}$/, 'Username must be lowercase alphanumeric/underscores.'),
  password: z.string().min(12).max(128),
});

export const runSqlSchema = z.object({
  sql: z.string().trim().min(1).max(20000),
});

// Coolify-Parity Phase A: Projects, Environments & Shared Variables
export const createProjectSchema = z.object({
  tenantId: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).optional(),
});

export const createEnvironmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'Environment name must be lowercase alphanumeric/hyphens.'),
  description: z.string().trim().max(240).optional(),
});

export const sharedVarScopeSchema = z.enum(['team', 'project', 'environment', 'server']);

export const upsertSharedVarSchema = z.object({
  scope: sharedVarScopeSchema,
  scopeId: z.string().trim().max(100).optional(),
  key: z
    .string()
    .trim()
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'Invalid environment variable name.'),
  value: z.string().max(16384),
  isSecret: z.boolean().default(true),
  isBuildtime: z.boolean().default(true),
  isRuntime: z.boolean().default(true),
  isLiteral: z.boolean().default(false),
});

// Coolify-Parity Phase B: Multi-Engine Databases & S3 Multi-Cloud Storages
export const dbEngineSchema = z.enum([
  'postgresql',
  'mysql',
  'mariadb',
  'mongodb',
  'redis',
  'dragonfly',
  'keydb',
  'clickhouse',
  'sqlite',
]);

export const s3ProviderSchema = z.enum([
  'contabo',
  'hetzner',
  'backblaze_b2',
  'cloudflare_r2',
  'wasabi',
  'scaleway',
  'vultr',
  'digitalocean_spaces',
  'minio',
  'aws_s3',
  'gcs_s3',
  'azure_blob',
  'custom',
]);

export const createS3StorageSchema = z.object({
  name: z.string().trim().min(2).max(80),
  provider: s3ProviderSchema,
  endpoint: z.string().trim().url().max(300),
  bucket: z.string().trim().min(1).max(120),
  region: z.string().trim().min(1).max(60).default('us-east-1'),
  accessKey: z.string().trim().min(1).max(255),
  secretKey: z.string().min(1).max(512),
});

// Coolify-Parity Phase C: Notifications & PR Previews
export const notificationProviderSchema = z.enum([
  'discord',
  'slack',
  'telegram',
  'pushover',
  'webhook',
  'smtp',
]);

export const createNotificationChannelSchema = z.object({
  name: z.string().trim().min(2).max(80),
  provider: notificationProviderSchema,
  webhookOrTarget: z.string().trim().min(3).max(500),
  events: z
    .array(z.enum(['deploy_success', 'deploy_failed', 'backup_success', 'backup_failed', 'server_alert', 'container_crash']))
    .min(1)
    .default(['deploy_failed', 'server_alert', 'container_crash']),
});

// Coolify-Parity Phase D: One-Click Services & Custom Compose Stacks
export const createServiceStackSchema = z.object({
  tenantId: z.string().uuid(),
  environmentId: z.string().uuid().optional(),
  templateSlug: z.string().trim().min(1).max(80).default('custom-compose'),
  name: z.string().trim().min(2).max(80),
  composeYaml: z.string().trim().min(10).max(65535),
  domain: z.string().trim().max(255).optional(),
});

// Remaining Features Phase 1: Registries, Prebuilt Images, Build Servers
export const createRegistrySchema = z.object({
  name: z.string().trim().min(2).max(80),
  provider: z.enum(['dockerhub', 'ghcr', 'ecr', 'custom']),
  registryUrl: z.string().trim().min(3).max(255),
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(512),
});

export const createBuildServerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  hostname: z.string().trim().min(3).max(255),
  sshUser: z.string().trim().min(1).max(64).default('root'),
});

// Remaining Features Phase 2: Cloudflare Tunnels & Maintenance
export const createTunnelSchema = z.object({
  name: z.string().trim().min(2).max(80),
  domain: z.string().trim().min(3).max(255),
  targetUrl: z.string().trim().min(3).max(255).default('http://127.0.0.1:3000'),
  tunnelToken: z.string().min(10).max(2048),
});

export const updateMaintenanceSchema = z.object({
  enabled: z.boolean(),
  customHtml: z.string().max(32000).default('<h1>503 Maintenance</h1><p>Back shortly.</p>'),
});

// Remaining Features Phase 3: Persistent Mounts, Log Drains & Tags
export const createMountSchema = z.object({
  mountType: z.enum(['volume', 'bind', 'file']),
  source: z.string().trim().min(1).max(255),
  target: z.string().trim().startsWith('/').max(255),
  inlineContent: z.string().max(32000).optional(),
});

export const createLogDrainSchema = z.object({
  name: z.string().trim().min(2).max(80),
  provider: z.enum(['http', 'syslog', 'axiom', 'logtail']),
  endpoint: z.string().trim().url().max(300),
});

// Remaining Features Phase 4: SSO/Passkeys, External Secrets, Image Scan & IaC
export const createSsoProviderSchema = z.object({
  name: z.string().trim().min(2).max(80),
  protocol: z.enum(['oidc', 'oauth', 'passkey']),
  clientId: z.string().trim().max(255).optional(),
  issuerUrl: z.string().trim().max(300).optional(),
});

export const createExternalSecretSchema = z.object({
  provider: z.enum(['doppler', 'infisical', 'vault']),
  project: z.string().trim().min(1).max(120),
  env: z.string().trim().min(1).max(60).default('production'),
  apiKey: z.string().min(4).max(1024),
});

export const runImageScanSchema = z.object({
  imageTag: z.string().trim().min(2).max(255),
  blockOnCritical: z.boolean().default(true),
});

// WHM-Style Hosting Packages & Feature Manager
export const createPackageSchema = z.object({
  name: z.string().trim().min(2).max(80),
  targetRole: z.enum(['user', 'reseller']).default('user'),
  ramMb: z.number().int().min(128).max(524288).default(1024),
  cpuMillicores: z.number().int().min(250).max(64000).default(1000),
  diskMb: z.number().int().min(256).max(10000000).default(10240),
  bandwidthGb: z.number().int().min(1).max(1000000).default(500),
  maxDomains: z.number().int().min(1).max(10000).default(5),
  maxApps: z.number().int().min(1).max(1000).default(5),
  maxDatabases: z.number().int().min(0).max(1000).default(5),
  maxEmailAccounts: z.number().int().min(0).max(10000).default(10),
  maxHourlyEmails: z.number().int().min(0).max(100000).default(100),
  maxResellerUsers: z.number().int().min(0).max(5000).default(0),
  features: z.array(z.string()).default([
    'file_manager',
    'code_editor',
    'databases',
    'roundcube_email',
    'ssl_tls',
    'cron_jobs',
    'backups_restore',
  ]),
});

export const assignPackageSchema = z.object({
  targetType: z.enum(['user', 'reseller']),
  targetId: z.string().uuid(),
});
