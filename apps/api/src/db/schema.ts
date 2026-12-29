import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const panelSettings = pgTable('panel_settings', {
  id: integer('id').primaryKey().default(1),
  setupCompleted: boolean('setup_completed').notNull().default(false),
  panelAddress: text('panel_address'),
  panelAddressType: text('panel_address_type'), // 'hostname' | 'ip'
  appsBaseDomain: text('apps_base_domain'),
  hostingMode: text('hosting_mode').notNull().default('vps_shared'),
  setupTokenHash: text('setup_token_hash'),
  setupTokenExpiresAt: timestamp('setup_token_expires_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: text('username').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull(), // 'owner' | 'operator' | 'reseller' | 'customer'
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  mobileNo: text('mobile_no'),
  address: text('address'),
  postalCode: text('postal_code'),
  country: text('country'),
  totpSecretEncrypted: text('totp_secret_encrypted'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  totpLastUsedStep: integer('totp_last_used_step'),
  mustEnroll2fa: boolean('must_enroll_2fa').notNull().default(true),
  status: text('status').notNull().default('active'), // 'active' | 'suspended'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const recoveryCodes = pgTable('recovery_codes', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  twoFactorVerified: boolean('two_factor_verified').notNull().default(false),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tenants = pgTable('tenants', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  ownerUserId: uuid('owner_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  resellerId: uuid('reseller_id'),
  vmPoolId: uuid('vm_pool_id'),
  linuxUid: integer('linux_uid').notNull().unique(),
  dockerNetwork: text('docker_network').notNull().unique(),
  cpuLimitMillicores: integer('cpu_limit_millicores').notNull().default(1000),
  memoryLimitMb: integer('memory_limit_mb').notNull().default(512),
  diskLimitMb: integer('disk_limit_mb').notNull().default(2048),
  maxProjects: integer('max_projects').notNull().default(5),
  status: text('status').notNull().default('active'), // 'active' | 'suspended'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const apps = pgTable(
  'apps',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    appType: text('app_type').notNull().default('node_express'), // 'node_express' | 'react_static' | 'nextjs_static' | 'nextjs_ssr'
    nodeVersion: text('node_version').notNull().default('22'),
    gitUrl: text('git_url').notNull(),
    gitDeployKeyEncrypted: text('git_deploy_key_encrypted'),
    branch: text('branch').notNull().default('main'),
    rootDirectory: text('root_directory').notNull().default('.'),
    buildCommand: text('build_command'),
    outputDirectory: text('output_directory'),
    startCommand: text('start_command').notNull().default('npm start'),
    port: integer('port').notNull().default(3000),
    healthCheckPath: text('health_check_path').notNull().default('/health'),
    subdomainHost: text('subdomain_host').notNull().unique(),
    activeReleaseId: uuid('active_release_id'),
    status: text('status').notNull().default('pending'), // 'pending' | 'running' | 'failed' | 'suspended'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('apps_tenant_slug_idx').on(table.tenantId, table.slug)],
);

export const appEnvVars = pgTable(
  'app_env_vars',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    appId: uuid('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    valueEncrypted: text('value_encrypted').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('app_env_vars_app_key_idx').on(table.appId, table.key)],
);

export const releases = pgTable('releases', {
  id: uuid('id').defaultRandom().primaryKey(),
  appId: uuid('app_id')
    .notNull()
    .references(() => apps.id, { onDelete: 'cascade' }),
  commitSha: text('commit_sha'),
  commitMessage: text('commit_message'),
  imageTag: text('image_tag'),
  containerId: text('container_id'),
  hostPort: integer('host_port'),
  status: text('status').notNull().default('queued'),
  buildLog: text('build_log').notNull().default(''),
  runtimeLog: text('runtime_log').notNull().default(''),
  errorMessage: text('error_message'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const caddyRoutes = pgTable('caddy_routes', {
  id: uuid('id').defaultRandom().primaryKey(),
  appId: uuid('app_id')
    .notNull()
    .unique()
    .references(() => apps.id, { onDelete: 'cascade' }),
  host: text('host').notNull().unique(),
  upstream: text('upstream').notNull(),
  suspended: boolean('suspended').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditEvents = pgTable('audit_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Phase 2: Custom domains & path routing
export const appDomains = pgTable(
  'app_domains',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    appId: uuid('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    domain: text('domain').notNull(),
    pathPrefix: text('path_prefix').notNull().default('/'),
    dnsVerified: boolean('dns_verified').notNull().default(false),
    tlsStatus: text('tls_status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('app_domains_domain_path_idx').on(table.domain, table.pathPrefix)],
);

// Phase 3: Dedicated server KVM/libvirt hosts, VM pools, and resellers
export const kvmHosts = pgTable('kvm_hosts', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  hostname: text('hostname').notNull().unique(),
  sshUser: text('ssh_user').notNull().default('root'),
  sshKeyEncrypted: text('ssh_key_encrypted').notNull(),
  totalCpuCores: integer('total_cpu_cores').notNull(),
  totalRamMb: integer('total_ram_mb').notNull(),
  totalDiskGb: integer('total_disk_gb').notNull(),
  status: text('status').notNull().default('online'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const vmPools = pgTable('vm_pools', {
  id: uuid('id').defaultRandom().primaryKey(),
  hostId: uuid('host_id')
    .notNull()
    .references(() => kvmHosts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  poolType: text('pool_type').notNull(), // 'direct' | 'reseller'
  vcpuCount: integer('vcpu_count').notNull(),
  ramMb: integer('ram_mb').notNull(),
  diskGb: integer('disk_gb').notNull(),
  vmName: text('vm_name'),
  ipAddress: text('ip_address'),
  status: text('status').notNull().default('provisioning'), // 'provisioning' | 'ready' | 'failed'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const resellers = pgTable('resellers', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  companyName: text('company_name').notNull(),
  vmPoolId: uuid('vm_pool_id')
    .notNull()
    .references(() => vmPools.id, { onDelete: 'restrict' }),
  maxTenants: integer('max_tenants').notNull().default(20),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Phase 4: Roundcube webmail & mail hosting
export const mailServers = pgTable('mail_servers', {
  id: integer('id').primaryKey().default(1),
  imapHost: text('imap_host').notNull(),
  smtpHost: text('smtp_host').notNull(),
  webmailUrl: text('webmail_url').notNull(),
  mailHostname: text('mail_hostname').notNull(),
  verified: boolean('verified').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mailDomains = pgTable('mail_domains', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  domain: text('domain').notNull().unique(),
  maxMailboxes: integer('max_mailboxes').notNull().default(10),
  quotaMb: integer('quota_mb').notNull().default(5120),
  dkimPublicKey: text('dkim_public_key'),
  dnsVerified: boolean('dns_verified').notNull().default(false),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mailboxes = pgTable('mailboxes', {
  id: uuid('id').defaultRandom().primaryKey(),
  mailDomainId: uuid('mail_domain_id')
    .notNull()
    .references(() => mailDomains.id, { onDelete: 'cascade' }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  quotaMb: integer('quota_mb').notNull().default(1024),
  status: text('status').notNull().default('active'), // independent of app suspension
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mailAliases = pgTable('mail_aliases', {
  id: uuid('id').defaultRandom().primaryKey(),
  mailDomainId: uuid('mail_domain_id')
    .notNull()
    .references(() => mailDomains.id, { onDelete: 'cascade' }),
  address: text('address').notNull().unique(),
  goto: text('goto').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Phase 5: Notifications & Backups
export const notificationSettings = pgTable('notification_settings', {
  id: integer('id').primaryKey().default(1),
  smtpHost: text('smtp_host').notNull(),
  smtpPort: integer('smtp_port').notNull().default(587),
  smtpUser: text('smtp_user').notNull(),
  smtpPasswordEncrypted: text('smtp_password_encrypted').notNull(),
  fromEmail: text('from_email').notNull(),
  alertEmail: text('alert_email').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const backups = pgTable('backups', {
  id: uuid('id').defaultRandom().primaryKey(),
  scope: text('scope').notNull(), // 'panel' | 'app'
  appId: uuid('app_id').references(() => apps.id, { onDelete: 'set null' }),
  archivePath: text('archive_path'),
  sizeBytes: integer('size_bytes'),
  verified: boolean('verified').notNull().default(false),
  status: text('status').notNull().default('queued'), // 'queued' | 'running' | 'completed' | 'failed' | 'restored'
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});

// cPanel-inspired Security, Cron, Redirects & Mail Autoresponders
export const apiTokens = pgTable('api_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  tokenPrefix: text('token_prefix').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  scopes: jsonb('scopes').$type<string[]>().notNull().default([]),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const ipRules = pgTable('ip_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  appId: uuid('app_id').references(() => apps.id, { onDelete: 'cascade' }),
  cidr: text('cidr').notNull(),
  action: text('action').notNull().default('deny'), // 'deny' | 'allow'
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cronJobs = pgTable('cron_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  appId: uuid('app_id')
    .notNull()
    .references(() => apps.id, { onDelete: 'cascade' }),
  schedule: text('schedule').notNull(),
  command: text('command').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  lastStatus: text('last_status'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const appRedirects = pgTable('app_redirects', {
  id: uuid('id').defaultRandom().primaryKey(),
  appId: uuid('app_id')
    .notNull()
    .references(() => apps.id, { onDelete: 'cascade' }),
  sourcePath: text('source_path').notNull(),
  targetUrl: text('target_url').notNull(),
  statusCode: integer('status_code').notNull().default(301),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mailAutoresponders = pgTable('mail_autoresponders', {
  id: uuid('id').defaultRandom().primaryKey(),
  mailboxId: uuid('mailbox_id')
    .notNull()
    .unique()
    .references(() => mailboxes.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Self-hosted PostgreSQL customer databases
export const customerDatabases = pgTable('customer_databases', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  dbName: text('db_name').notNull().unique(),
  dbUser: text('db_user').notNull().unique(),
  passwordEncrypted: text('password_encrypted').notNull(),
  host: text('host').notNull().default('127.0.0.1'),
  port: integer('port').notNull().default(5432),
  engine: text('engine').notNull().default('postgresql'), // postgresql | mysql | mariadb | mongodb | redis | dragonfly | keydb | clickhouse | sqlite
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Coolify-Parity Phase A: Projects, Environments & Shared Variables
export const projects = pgTable('projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const environments = pgTable('environments', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(), // production | staging | development | custom
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sharedEnvVars = pgTable('shared_env_vars', {
  id: uuid('id').defaultRandom().primaryKey(),
  scope: text('scope').notNull(), // team | project | environment | server
  scopeId: text('scope_id'),
  key: text('key').notNull(),
  valueEncrypted: text('value_encrypted').notNull(),
  isSecret: boolean('is_secret').notNull().default(true),
  isBuildtime: boolean('is_buildtime').notNull().default(true),
  isRuntime: boolean('is_runtime').notNull().default(true),
  isLiteral: boolean('is_literal').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Coolify-Parity Phase B: S3 Multi-Cloud Storages
export const s3Storages = pgTable('s3_storages', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  provider: text('provider').notNull(), // contabo | hetzner | backblaze_b2 | cloudflare_r2 | wasabi | scaleway | vultr | digitalocean_spaces | minio | aws_s3 | gcs_s3 | azure_blob | custom
  endpoint: text('endpoint').notNull(),
  bucket: text('bucket').notNull(),
  region: text('region').notNull().default('us-east-1'),
  accessKeyEncrypted: text('access_key_encrypted').notNull(),
  secretKeyEncrypted: text('secret_key_encrypted').notNull(),
  lastStatus: text('last_status').notNull().default('configured'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Coolify-Parity Phase C: Multi-Channel Notifications & PR Previews
export const notificationChannels = pgTable('notification_channels', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  provider: text('provider').notNull(), // discord | slack | telegram | pushover | webhook | smtp
  targetEncrypted: text('target_encrypted').notNull(),
  events: jsonb('events').$type<string[]>().notNull().default([]),
  failureCount: integer('failure_count').notNull().default(0),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const previewDeployments = pgTable('preview_deployments', {
  id: uuid('id').defaultRandom().primaryKey(),
  appId: uuid('app_id')
    .notNull()
    .references(() => apps.id, { onDelete: 'cascade' }),
  prNumber: integer('pr_number').notNull(),
  branch: text('branch').notNull(),
  previewUrl: text('preview_url').notNull(),
  status: text('status').notNull().default('running'), // building | running | closed
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Coolify-Parity Phase D: One-Click Services & Custom Docker Compose Stacks
export const serviceStacks = pgTable('service_stacks', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  environmentId: uuid('environment_id').references(() => environments.id, { onDelete: 'set null' }),
  templateSlug: text('template_slug').notNull(),
  name: text('name').notNull(),
  composeYaml: text('compose_yaml').notNull(),
  domain: text('domain'),
  status: text('status').notNull().default('running'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Remaining Features: Registries, Build Servers, Tunnels, Mounts, Log Drains, SSO, External Secrets, Image Scans
export const dockerRegistries = pgTable('docker_registries', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  provider: text('provider').notNull(),
  registryUrl: text('registry_url').notNull(),
  username: text('username').notNull(),
  passwordEncrypted: text('password_encrypted').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const buildServers = pgTable('build_servers', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  hostname: text('hostname').notNull(),
  sshUser: text('ssh_user').notNull().default('root'),
  status: text('status').notNull().default('online'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cloudflareTunnels = pgTable('cloudflare_tunnels', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  domain: text('domain').notNull(),
  targetUrl: text('target_url').notNull(),
  tokenEncrypted: text('token_encrypted').notNull(),
  status: text('status').notNull().default('connected'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const appMounts = pgTable('app_mounts', {
  id: uuid('id').defaultRandom().primaryKey(),
  appId: uuid('app_id')
    .notNull()
    .references(() => apps.id, { onDelete: 'cascade' }),
  mountType: text('mount_type').notNull(), // volume | bind | file
  source: text('source').notNull(),
  target: text('target').notNull(),
  inlineContent: text('inline_content'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const logDrains = pgTable('log_drains', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  provider: text('provider').notNull(),
  endpoint: text('endpoint').notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const ssoProviders = pgTable('sso_providers', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  protocol: text('protocol').notNull(), // oidc | oauth | passkey
  clientId: text('client_id'),
  issuerUrl: text('issuer_url'),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const externalSecrets = pgTable('external_secrets', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: text('provider').notNull(), // doppler | infisical | vault
  project: text('project').notNull(),
  env: text('env').notNull().default('production'),
  apiKeyEncrypted: text('api_key_encrypted').notNull(),
  status: text('status').notNull().default('synced'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const imageScans = pgTable('image_scans', {
  id: uuid('id').defaultRandom().primaryKey(),
  imageTag: text('image_tag').notNull(),
  criticalCount: integer('critical_count').notNull().default(0),
  highCount: integer('high_count').notNull().default(0),
  policyAction: text('policy_action').notNull().default('passed'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// WHM-Style Hosting Packages & Feature Manager
export const hostingPackages = pgTable('hosting_packages', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  targetRole: text('target_role').notNull().default('user'), // user | reseller
  ramMb: integer('ram_mb').notNull().default(1024),
  cpuMillicores: integer('cpu_millicores').notNull().default(1000),
  diskMb: integer('disk_mb').notNull().default(10240),
  bandwidthGb: integer('bandwidth_gb').notNull().default(500),
  maxDomains: integer('max_domains').notNull().default(5),
  maxApps: integer('max_apps').notNull().default(5),
  maxDatabases: integer('max_databases').notNull().default(5),
  maxEmailAccounts: integer('max_email_accounts').notNull().default(10),
  maxHourlyEmails: integer('max_hourly_emails').notNull().default(100),
  maxResellerUsers: integer('max_reseller_users').notNull().default(0),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
