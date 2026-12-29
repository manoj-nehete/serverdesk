import React, { useState } from 'react';

export type PlatformSection = 'projects' | 'services' | 'storages' | 'notifications' | 'terminal';

const S3_PRESETS: Record<string, { label: string; tier: string; endpoint: string; region: string }> = {
  contabo: { label: 'Contabo Object Storage', tier: 'BUDGET', endpoint: 'https://eu2.contabostorage.com', region: 'eu2' },
  hetzner: { label: 'Hetzner Object Storage', tier: 'BUDGET', endpoint: 'https://fsn1.your-objectstorage.com', region: 'fsn1' },
  backblaze_b2: { label: 'Backblaze B2', tier: 'BUDGET', endpoint: 'https://s3.us-west-004.backblazeb2.com', region: 'us-west-004' },
  cloudflare_r2: { label: 'Cloudflare R2 (Zero Egress)', tier: 'VALUE', endpoint: 'https://<account-id>.r2.cloudflarestorage.com', region: 'auto' },
  wasabi: { label: 'Wasabi Hot Cloud Storage', tier: 'VALUE', endpoint: 'https://s3.wasabisys.com', region: 'us-east-1' },
  scaleway: { label: 'Scaleway Object Storage', tier: 'VALUE', endpoint: 'https://s3.fr-par.scw.cloud', region: 'fr-par' },
  vultr: { label: 'Vultr Object Storage', tier: 'VALUE', endpoint: 'https://ewr1.vultrobjects.com', region: 'ewr1' },
  digitalocean_spaces: { label: 'DigitalOcean Spaces', tier: 'STANDARD', endpoint: 'https://nyc3.digitaloceanspaces.com', region: 'nyc3' },
  minio: { label: 'MinIO (Self-Hosted S3)', tier: 'SELF-HOSTED', endpoint: 'https://s3.example.com', region: 'us-east-1' },
  aws_s3: { label: 'Amazon S3', tier: 'ENTERPRISE', endpoint: 'https://s3.us-east-1.amazonaws.com', region: 'us-east-1' },
  gcs_s3: { label: 'Google Cloud Storage (S3 Interop)', tier: 'ENTERPRISE', endpoint: 'https://storage.googleapis.com', region: 'auto' },
  azure_blob: { label: 'Azure Blob Storage (S3 Gateway)', tier: 'ENTERPRISE', endpoint: 'https://<account>.blob.core.windows.net', region: 'eastus' },
  custom: { label: 'Custom S3-Compatible Endpoint', tier: 'CUSTOM', endpoint: 'https://', region: 'us-east-1' },
};

const CATALOG = [
  { slug: 'n8n', name: 'n8n Workflow Automation', cat: 'Automation', port: 5678, desc: 'Visual workflow automation with 400+ integrations.' },
  { slug: 'uptime-kuma', name: 'Uptime Kuma', cat: 'Monitoring', port: 3001, desc: 'Self-hosted uptime monitoring for HTTP/TCP/DNS.' },
  { slug: 'minio', name: 'MinIO Object Storage', cat: 'Storage', port: 9000, desc: 'Self-hosted S3-compatible object storage.' },
  { slug: 'plausible', name: 'Plausible Analytics', cat: 'Analytics', port: 8000, desc: 'Privacy-friendly lightweight web analytics.' },
  { slug: 'grafana', name: 'Grafana Observability', cat: 'Monitoring', port: 3000, desc: 'Metrics, logs, and dashboarding platform.' },
  { slug: 'pocketbase', name: 'PocketBase Backend', cat: 'Backend', port: 8090, desc: '1-file backend with realtime DB, auth, and files.' },
  { slug: 'meilisearch', name: 'Meilisearch Engine', cat: 'Search', port: 7700, desc: 'Lightning-fast typo-tolerant search API.' },
  { slug: 'stirling-pdf', name: 'Stirling-PDF', cat: 'Utilities', port: 8080, desc: 'Local PDF merge, split, compress, and OCR suite.' },
];

export function DemoPlatformHub(props: { section: PlatformSection; setToast: (m: string) => void }) {
  const [projects, setProjects] = useState([
    { id: 'proj-1', name: 'Acme Commerce', tenant: 'acme-corp', envs: ['production', 'staging', 'development'], resources: 4 },
    { id: 'proj-2', name: 'Northstar Docs', tenant: 'northstar', envs: ['production', 'preview'], resources: 2 },
  ]);
  const [projForm, setProjForm] = useState({ name: '', tenant: 'acme-corp' });

  const [varMode, setVarMode] = useState<'normal' | 'developer'>('normal');
  const [sharedVars, setSharedVars] = useState([
    { id: 'sv-1', scope: 'project', key: 'STRIPE_SECRET_KEY', value: '••••••••', buildtime: false, runtime: true, literal: false },
    { id: 'sv-2', scope: 'environment', key: 'NEXT_PUBLIC_API_URL', value: 'https://api.acme.com', buildtime: true, runtime: true, literal: true },
  ]);
  const [varForm, setVarForm] = useState({ scope: 'project', key: '', value: '', buildtime: true, runtime: true, literal: false });
  const [devEnvText, setDevEnvText] = useState('# serverdesk: buildtime=true runtime=true\nNEXT_PUBLIC_API_URL=https://api.acme.com\n# serverdesk: buildtime=false runtime=true\nSTRIPE_SECRET_KEY=sk_live_xxxx');

  const [stacks, setStacks] = useState([
    { id: 'st-1', name: 'uptime-monitor', template: 'uptime-kuma', domain: 'status.acme.com', status: 'RUNNING' },
  ]);
  const [composeName, setComposeName] = useState('');
  const [composeYaml, setComposeYaml] = useState('services:\n  redis:\n    image: redis:7-alpine\n    restart: unless-stopped\n    ports:\n      - "6379:6379"\n');

  const [dbEngines, setDbEngines] = useState([
    { id: 'dbe-1', name: 'acme-redis-cache', engine: 'Redis 7', host: '127.0.0.1:6379', status: 'RUNNING' },
    { id: 'dbe-2', name: 'analytics-clickhouse', engine: 'ClickHouse', host: '127.0.0.1:8123', status: 'RUNNING' },
  ]);
  const [newDbEngine, setNewDbEngine] = useState({ name: '', engine: 'mysql' });

  const [storages, setStorages] = useState([
    { id: 's3-1', name: 'hetzner-eu-backups', provider: 'hetzner', endpoint: 'https://fsn1.your-objectstorage.com', bucket: 'sd-prod-backups', status: 'REACHABLE' },
    { id: 's3-2', name: 'cloudflare-r2-archive', provider: 'cloudflare_r2', endpoint: 'https://acct.r2.cloudflarestorage.com', bucket: 'sd-cold-archive', status: 'REACHABLE' },
  ]);
  const [s3Form, setS3Form] = useState({
    name: '',
    provider: 'contabo',
    endpoint: S3_PRESETS.contabo.endpoint,
    region: S3_PRESETS.contabo.region,
    bucket: '',
    accessKey: '',
    secretKey: '',
  });

  const [channels, setChannels] = useState([
    { id: 'ch-1', name: 'Ops Discord', provider: 'discord', events: 'deploy_failed, container_crash, server_alert', failures: 0, enabled: true },
    { id: 'ch-2', name: 'DevOps Slack', provider: 'slack', events: 'deploy_success, backup_success', failures: 0, enabled: true },
  ]);
  const [chForm, setChForm] = useState({ name: '', provider: 'discord', target: '' });
  const [previews, setPreviews] = useState([
    { id: 'pr-1', pr: 42, branch: 'feat/checkout-v2', url: 'pr-42-store-acme.apps.serverdesk.io', status: 'RUNNING' },
  ]);
  const [forkPrLock, setForkPrLock] = useState(true);

  const [termCmd, setTermCmd] = useState('');
  const [termOut, setTermOut] = useState(
    'root@panel.serverdesk.io:/app# docker ps --format "table {{.Names}}\\t{{.Status}}"\nNAMES                 STATUS\nacme-storefront       Up 14 days (healthy)\nacme-api              Up 14 days (healthy)\nserverdesk-postgres   Up 14 days (healthy)\n',
  );

  if (props.section === 'projects') {
    return (
      <>
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">PROJECTS &amp; ENVIRONMENTS (COOLIFY-PARITY)</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setProjects((p) => [{ id: `proj-${Date.now()}`, name: projForm.name, tenant: projForm.tenant, envs: ['production', 'staging'], resources: 0 }, ...p]);
                setProjForm({ ...projForm, name: '' });
                props.setToast(`Created project ${projForm.name} with production & staging environments`);
              }}
            >
              <div className="grid-2">
                <div><label>Project Name</label><input required placeholder="My SaaS Platform" value={projForm.name} onChange={(e) => setProjForm({ ...projForm, name: e.target.value })} /></div>
                <div><label>Tenant</label><input value={projForm.tenant} onChange={(e) => setProjForm({ ...projForm, tenant: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit" className="btn"><i className="fa-solid fa-plus fa-fw" /> CREATE PROJECT</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>PROJECT</th><th>TENANT</th><th>ENVIRONMENTS</th><th>RESOURCES</th></tr></thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.name}</strong></td>
                    <td>{p.tenant}</td>
                    <td>{p.envs.map((e) => <span key={e} className="tag" style={{ marginRight: 6 }}>{e}</span>)}</td>
                    <td>{p.resources}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">INTERACTIVE TOPOLOGY MAP (DOMAINS → TLS → APPS → DB → SERVER)</h3></div>
          <div className="panel-body">
            <div className="log-box">
              [store.acme.com] ──▶ [Caddy Auto-TLS] ──▶ [acme-storefront (Node 22)] ──▶ [PostgreSQL: acme_prod] ──▶ [hel1-dedi-01 (8 vCPU)]{'\n'}
              [api.acme.com]   ──▶ [Caddy Auto-TLS] ──▶ [acme-api (Express)]       ──▶ [Redis: acme-redis-cache] ──▶ [hel1-dedi-01 (8 vCPU)]
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">SHARED ENVIRONMENT VARIABLES (TEAM / PROJECT / ENV / SERVER)</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className={varMode === 'normal' ? 'btn' : 'btn secondary'} onClick={() => setVarMode('normal')}>NORMAL VIEW</button>
              <button className={varMode === 'developer' ? 'btn' : 'btn secondary'} onClick={() => setVarMode('developer')}>DEVELOPER (.ENV)</button>
            </div>
          </div>
          <div className="panel-body">
            {varMode === 'normal' ? (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setSharedVars((p) => [{ id: `sv-${Date.now()}`, ...varForm, value: '••••••••' }, ...p]);
                    setVarForm({ ...varForm, key: '', value: '' });
                    props.setToast('Saved shared variable (AES-256-GCM encrypted)');
                  }}
                >
                  <div className="grid-2">
                    <div>
                      <label>Scope</label>
                      <select value={varForm.scope} onChange={(e) => setVarForm({ ...varForm, scope: e.target.value })}>
                        <option value="team">Team</option>
                        <option value="project">Project (&#123;&#123;project.KEY&#125;&#125;)</option>
                        <option value="environment">Environment (&#123;&#123;environment.KEY&#125;&#125;)</option>
                        <option value="server">Server</option>
                      </select>
                    </div>
                    <div><label>Key</label><input required placeholder="DATABASE_URL" value={varForm.key} onChange={(e) => setVarForm({ ...varForm, key: e.target.value })} /></div>
                    <div><label>Value</label><input required type="password" value={varForm.value} onChange={(e) => setVarForm({ ...varForm, value: e.target.value })} /></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingTop: 18 }}>
                      <label style={{ display: 'inline-flex', gap: 4, margin: 0 }}><input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={varForm.buildtime} onChange={(e) => setVarForm({ ...varForm, buildtime: e.target.checked })} /> BUILDTIME</label>
                      <label style={{ display: 'inline-flex', gap: 4, margin: 0 }}><input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={varForm.runtime} onChange={(e) => setVarForm({ ...varForm, runtime: e.target.checked })} /> RUNTIME</label>
                      <label style={{ display: 'inline-flex', gap: 4, margin: 0 }}><input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={varForm.literal} onChange={(e) => setVarForm({ ...varForm, literal: e.target.checked })} /> LITERAL ($)</label>
                    </div>
                  </div>
                  <div className="form-actions"><button type="submit" className="btn">+ ADD SHARED VARIABLE</button></div>
                </form>
                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table>
                    <thead><tr><th>SCOPE</th><th>KEY</th><th>VALUE</th><th>FLAGS</th></tr></thead>
                    <tbody>
                      {sharedVars.map((v) => (
                        <tr key={v.id}>
                          <td><span className="tag">{v.scope}</span></td>
                          <td><code>{v.key}</code></td>
                          <td><code>{v.value}</code></td>
                          <td>{v.buildtime ? 'BUILD ' : ''}{v.runtime ? 'RUN ' : ''}{v.literal ? 'LITERAL' : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div>
                <textarea rows={6} value={devEnvText} onChange={(e) => setDevEnvText(e.target.value)} style={{ fontFamily: 'monospace' }} />
                <div className="form-actions">
                  <button className="btn" onClick={() => props.setToast('Parsed & synced bulk .env variables')}>SAVE BULK .ENV</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  if (props.section === 'services') {
    return (
      <>
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">ONE-CLICK OPEN-SOURCE SERVICES CATALOG</h3></div>
          <div className="panel-body">
            <div className="grid-2">
              {CATALOG.map((item) => (
                <div key={item.slug} style={{ border: '1px solid var(--border)', padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <div><strong>{item.name}</strong> <span className="tag">{item.cat}</span></div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{item.desc}</div>
                  </div>
                  <button
                    className="btn"
                    onClick={() => {
                      setStacks((p) => [{ id: `st-${Date.now()}`, name: `${item.slug}-${p.length + 1}`, template: item.slug, domain: `${item.slug}.apps.serverdesk.io`, status: 'RUNNING' }, ...p]);
                      props.setToast(`Deployed ${item.name} with Caddy HTTPS`);
                    }}
                  >
                    DEPLOY
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">CUSTOM DOCKER COMPOSE STACK + PRE-FLIGHT LINTER</h3></div>
          <div className="panel-body">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!composeYaml.includes('services:')) {
                  props.setToast('Pre-flight linter error: missing "services:" block');
                  return;
                }
                setStacks((p) => [{ id: `st-${Date.now()}`, name: composeName, template: 'custom-compose', domain: `${composeName}.apps.serverdesk.io`, status: 'RUNNING' }, ...p]);
                setComposeName('');
                props.setToast(`Validated & deployed Compose stack ${composeName}`);
              }}
            >
              <label>Stack Name</label>
              <input required placeholder="my-custom-stack" value={composeName} onChange={(e) => setComposeName(e.target.value)} />
              <label>docker-compose.yml</label>
              <textarea rows={6} value={composeYaml} onChange={(e) => setComposeYaml(e.target.value)} style={{ fontFamily: 'monospace' }} />
              <div className="form-actions"><button type="submit" className="btn"><i className="fa-solid fa-cubes fa-fw" /> LINT &amp; DEPLOY STACK</button></div>
            </form>
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table>
                <thead><tr><th>STACK</th><th>TEMPLATE</th><th>DOMAIN</th><th>STATUS</th></tr></thead>
                <tbody>
                  {stacks.map((s) => <tr key={s.id}><td><strong>{s.name}</strong></td><td>{s.template}</td><td>https://{s.domain}</td><td><span className="tag ok">{s.status}</span></td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (props.section === 'storages') {
    return (
      <>
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">MULTI-ENGINE DATABASES (MYSQL / MARIADB / MONGO / REDIS / CLICKHOUSE / SQLITE)</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDbEngines((p) => [{ id: `dbe-${Date.now()}`, name: newDbEngine.name, engine: newDbEngine.engine.toUpperCase(), host: '127.0.0.1', status: 'RUNNING' }, ...p]);
                setNewDbEngine({ ...newDbEngine, name: '' });
                props.setToast(`Provisioned ${newDbEngine.engine.toUpperCase()} database container`);
              }}
            >
              <div className="grid-2">
                <div><label>Database Name</label><input required placeholder="analytics_db" value={newDbEngine.name} onChange={(e) => setNewDbEngine({ ...newDbEngine, name: e.target.value })} /></div>
                <div>
                  <label>Engine</label>
                  <select value={newDbEngine.engine} onChange={(e) => setNewDbEngine({ ...newDbEngine, engine: e.target.value })}>
                    <option value="mysql">MySQL 8.4</option>
                    <option value="mariadb">MariaDB 11</option>
                    <option value="mongodb">MongoDB 7</option>
                    <option value="redis">Redis 7</option>
                    <option value="dragonfly">Dragonfly</option>
                    <option value="keydb">KeyDB</option>
                    <option value="clickhouse">ClickHouse</option>
                    <option value="sqlite">SQLite (Embedded)</option>
                  </select>
                </div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ PROVISION ENGINE</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>NAME</th><th>ENGINE</th><th>ENDPOINT</th><th>STATUS</th></tr></thead>
              <tbody>
                {dbEngines.map((d) => <tr key={d.id}><td><strong>{d.name}</strong></td><td>{d.engine}</td><td><code>{d.host}</code></td><td><span className="tag ok">{d.status}</span></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">S3-COMPATIBLE &amp; MULTI-CLOUD BACKUP STORAGES (BUDGET TO ENTERPRISE)</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setStorages((p) => [{ id: `s3-${Date.now()}`, name: s3Form.name, provider: s3Form.provider, endpoint: s3Form.endpoint, bucket: s3Form.bucket, status: 'REACHABLE' }, ...p]);
                setS3Form({ ...s3Form, name: '', bucket: '', accessKey: '', secretKey: '' });
                props.setToast(`Connected S3 storage ${s3Form.name} (${S3_PRESETS[s3Form.provider].label})`);
              }}
            >
              <div className="grid-2">
                <div>
                  <label>Provider Preset (Budget → Enterprise)</label>
                  <select
                    value={s3Form.provider}
                    onChange={(e) => {
                      const k = e.target.value;
                      const preset = S3_PRESETS[k];
                      setS3Form({ ...s3Form, provider: k, endpoint: preset.endpoint, region: preset.region });
                    }}
                  >
                    {Object.entries(S3_PRESETS).map(([k, v]) => (
                      <option key={k} value={k}>[{v.tier}] {v.label}</option>
                    ))}
                  </select>
                </div>
                <div><label>Storage Label</label><input required placeholder="contabo-eu-backups" value={s3Form.name} onChange={(e) => setS3Form({ ...s3Form, name: e.target.value })} /></div>
                <div><label>S3 Endpoint URL</label><input required value={s3Form.endpoint} onChange={(e) => setS3Form({ ...s3Form, endpoint: e.target.value })} /></div>
                <div><label>Region</label><input required value={s3Form.region} onChange={(e) => setS3Form({ ...s3Form, region: e.target.value })} /></div>
                <div><label>Bucket Name</label><input required placeholder="serverdesk-backups" value={s3Form.bucket} onChange={(e) => setS3Form({ ...s3Form, bucket: e.target.value })} /></div>
                <div><label>Access Key</label><input required value={s3Form.accessKey} onChange={(e) => setS3Form({ ...s3Form, accessKey: e.target.value })} /></div>
                <div><label>Secret Key</label><input type="password" required value={s3Form.secretKey} onChange={(e) => setS3Form({ ...s3Form, secretKey: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit" className="btn"><i className="fa-solid fa-cloud-arrow-up fa-fw" /> CONNECT &amp; VERIFY S3</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>NAME</th><th>PROVIDER</th><th>ENDPOINT</th><th>BUCKET</th><th>STATUS</th></tr></thead>
              <tbody>
                {storages.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong></td>
                    <td>{S3_PRESETS[s.provider]?.label ?? s.provider}</td>
                    <td><code>{s.endpoint}</code></td>
                    <td><code>{s.bucket}</code></td>
                    <td><span className="tag ok">{s.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  }

  if (props.section === 'notifications') {
    return (
      <>
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">PR PREVIEW DEPLOYMENTS &amp; GIT WEBHOOKS</h3>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0 }}>
              <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={forkPrLock} onChange={(e) => setForkPrLock(e.target.checked)} />
              BLOCK UNTRUSTED FORK PRs
            </label>
          </div>
          <div className="panel-body">
            <div className="log-box" style={{ marginBottom: 12 }}>
              DEPLOY WEBHOOK URL: https://panel.serverdesk.io/api/webhooks/git/app-1{'\n'}
              WILDCARD PREVIEW TEMPLATE: https://pr-&#123;&#123;pr_id&#125;&#125;.preview.serverdesk.io
            </div>
            <table>
              <thead><tr><th>PR #</th><th>BRANCH</th><th>PREVIEW URL</th><th>STATUS</th><th>ACTION</th></tr></thead>
              <tbody>
                {previews.map((pr) => (
                  <tr key={pr.id}>
                    <td>#{pr.pr}</td>
                    <td><code>{pr.branch}</code></td>
                    <td>https://{pr.url}</td>
                    <td><span className="tag ok">{pr.status}</span></td>
                    <td><button className="btn secondary" onClick={() => { setPreviews((p) => p.filter((x) => x.id !== pr.id)); props.setToast(`Closed & cleaned up PR #${pr.pr} preview`); }}>CLOSE PREVIEW</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">MULTI-CHANNEL NOTIFICATIONS (DISCORD / SLACK / TELEGRAM / PUSHOVER / WEBHOOK)</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setChannels((p) => [{ id: `ch-${Date.now()}`, name: chForm.name, provider: chForm.provider, events: 'deploy_failed, server_alert', failures: 0, enabled: true }, ...p]);
                setChForm({ ...chForm, name: '', target: '' });
                props.setToast(`Added ${chForm.provider.toUpperCase()} notification channel`);
              }}
            >
              <div className="grid-2">
                <div><label>Channel Name</label><input required placeholder="Release Alerts" value={chForm.name} onChange={(e) => setChForm({ ...chForm, name: e.target.value })} /></div>
                <div>
                  <label>Provider</label>
                  <select value={chForm.provider} onChange={(e) => setChForm({ ...chForm, provider: e.target.value })}>
                    <option value="discord">Discord Webhook</option>
                    <option value="slack">Slack / Mattermost</option>
                    <option value="telegram">Telegram Bot</option>
                    <option value="pushover">Pushover</option>
                    <option value="webhook">Custom JSON Webhook</option>
                    <option value="smtp">Email (SMTP)</option>
                  </select>
                </div>
                <div><label>Webhook URL / Chat ID</label><input required placeholder="https://discord.com/api/webhooks/..." value={chForm.target} onChange={(e) => setChForm({ ...chForm, target: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ ADD CHANNEL</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>CHANNEL</th><th>PROVIDER</th><th>EVENTS</th><th>FAILURES</th><th>STATUS</th><th>TEST</th></tr></thead>
              <tbody>
                {channels.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong></td>
                    <td>{c.provider.toUpperCase()}</td>
                    <td>{c.events}</td>
                    <td>{c.failures}/3</td>
                    <td><span className={`tag ${c.enabled ? 'ok' : 'err'}`}>{c.enabled ? 'ENABLED' : 'AUTO-DISABLED'}</span></td>
                    <td><button className="btn secondary" onClick={() => props.setToast(`Dispatched test notification to ${c.name}`)}>PING</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">WEB TERMINAL &amp; CONTAINER SHELL</h3>
          <button className="btn secondary" onClick={() => props.setToast('Docker prune reclaimed 1.8 GB of unused images/layers')}>
            <i className="fa-solid fa-broom fa-fw" /> DOCKER SYSTEM PRUNE
          </button>
        </div>
        <div className="panel-body">
          <div className="log-box" style={{ minHeight: 180, marginBottom: 10 }}>{termOut}</div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!termCmd.trim()) return;
              setTermOut((prev) => `${prev}root@panel.serverdesk.io:/app# ${termCmd}\n[ok] executed "${termCmd}"\n`);
              setTermCmd('');
            }}
            style={{ display: 'flex', gap: 8 }}
          >
            <input
              placeholder="Enter command (e.g. uptime, docker ps, df -h)..."
              value={termCmd}
              onChange={(e) => setTermCmd(e.target.value)}
              style={{ marginBottom: 0 }}
            />
            <button type="submit" className="btn">RUN</button>
          </form>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">SELF-HEALING WATCHDOG (OOM &amp; CRASH-LOOP GUARD)</h3></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>CONTAINER</th><th>EVENT</th><th>DIAGNOSTIC</th><th>ACTION TAKEN</th></tr></thead>
            <tbody>
              <tr><td><code>acme-api</code></td><td><span className="tag ok">HEALTHY</span></td><td>Heap 96MB / 512MB limit</td><td>Monitoring active</td></tr>
              <tr><td><code>beta-worker-ui</code></td><td><span className="tag warn">RESTARTED</span></td><td>Exit code 137 (OOM)</td><td>Captured last 100 log lines &amp; restored healthy release</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
