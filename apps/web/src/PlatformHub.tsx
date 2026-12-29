import React, { useEffect, useState } from 'react';

export type PlatformTab = 'projects' | 'services' | 'storages' | 'notifications' | 'terminal';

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

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

export function PlatformHub(props: {
  tab: PlatformTab;
  tenants: { id: string; name: string; slug: string }[];
  isAdmin: boolean;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [projects, setProjects] = useState<{ id: string; name: string; tenantId: string; environments: { id: string; name: string }[] }[]>([]);
  const [projForm, setProjForm] = useState({ tenantId: props.tenants[0]?.id ?? '', name: '', description: '' });
  const [sharedVars, setSharedVars] = useState<{ id: string; scope: string; key: string; valuePreview: string; isBuildtime: boolean; isRuntime: boolean; isLiteral: boolean }[]>([]);
  const [varForm, setVarForm] = useState({ scope: 'project', key: '', value: '', isBuildtime: true, isRuntime: true, isLiteral: false });

  const [catalog, setCatalog] = useState<{ slug: string; name: string; category: string; description: string; composeYaml: string }[]>([]);
  const [stacks, setStacks] = useState<{ id: string; name: string; templateSlug: string; domain: string | null; status: string }[]>([]);
  const [composeForm, setComposeForm] = useState({ tenantId: props.tenants[0]?.id ?? '', name: '', composeYaml: 'services:\n  redis:\n    image: redis:7-alpine\n    restart: unless-stopped\n' });

  const [storages, setStorages] = useState<{ id: string; name: string; provider: string; endpoint: string; bucket: string; lastStatus: string }[]>([]);
  const [s3Form, setS3Form] = useState({
    name: '',
    provider: 'contabo',
    endpoint: S3_PRESETS.contabo.endpoint,
    region: S3_PRESETS.contabo.region,
    bucket: '',
    accessKey: '',
    secretKey: '',
  });

  const [channels, setChannels] = useState<{ id: string; name: string; provider: string; events: string[]; failureCount: number; enabled: boolean }[]>([]);
  const [chForm, setChForm] = useState({ name: '', provider: 'discord', webhookOrTarget: '' });

  const [termCmd, setTermCmd] = useState('');
  const [termOut, setTermOut] = useState('ServerDesk Host Shell ready.\n');

  const refresh = async () => {
    try {
      const [p, sv, cat, st] = await Promise.all([
        api<typeof projects>('/api/projects'),
        api<typeof sharedVars>('/api/shared-vars'),
        api<typeof catalog>('/api/services/catalog'),
        api<typeof stacks>('/api/services'),
      ]);
      setProjects(p);
      setSharedVars(sv);
      setCatalog(cat);
      setStacks(st);
      if (props.isAdmin) {
        const [s3, ch] = await Promise.all([
          api<typeof storages>('/api/storages'),
          api<typeof channels>('/api/notifications/channels'),
        ]);
        setStorages(s3);
        setChannels(ch);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load platform resources');
    }
  };

  useEffect(() => {
    void refresh();
  }, [props.tab]);

  useEffect(() => {
    if (props.tenants[0]?.id && !projForm.tenantId) {
      setProjForm((f) => ({ ...f, tenantId: props.tenants[0].id }));
      setComposeForm((f) => ({ ...f, tenantId: props.tenants[0].id }));
    }
  }, [props.tenants]);

  return (
    <>
      {msg && (
        <div className="toast-bar" style={{ marginBottom: 14, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
          <span>{msg}</span>
          <button className="secondary" onClick={() => setMsg(null)}>DISMISS</button>
        </div>
      )}
      {err && <div className="error-banner" style={{ marginBottom: 14 }}>{err}</div>}

      {props.tab === 'projects' && (
        <>
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">PROJECTS &amp; ENVIRONMENTS</h3></div>
            <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setErr(null);
                  await api('/api/projects', { method: 'POST', body: JSON.stringify(projForm) });
                  setProjForm({ ...projForm, name: '', description: '' });
                  setMsg('Created project with production & staging environments');
                  await refresh();
                }}
              >
                <div className="grid-2">
                  <div>
                    <label>Tenant</label>
                    <select required value={projForm.tenantId} onChange={(e) => setProjForm({ ...projForm, tenantId: e.target.value })}>
                      {props.tenants.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.slug})</option>)}
                    </select>
                  </div>
                  <div><label>Project Name</label><input required placeholder="Core Platform" value={projForm.name} onChange={(e) => setProjForm({ ...projForm, name: e.target.value })} /></div>
                </div>
                <div className="form-actions"><button type="submit">+ CREATE PROJECT</button></div>
              </form>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>PROJECT</th><th>ENVIRONMENTS</th></tr></thead>
                <tbody>
                  {projects.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong></td>
                      <td>{p.environments.map((e) => <span key={e.id} className="tag" style={{ marginRight: 6 }}>{e.name}</span>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">SHARED ENVIRONMENT VARIABLES</h3></div>
            <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setErr(null);
                  await api('/api/shared-vars', { method: 'POST', body: JSON.stringify(varForm) });
                  setVarForm({ ...varForm, key: '', value: '' });
                  setMsg('Saved encrypted shared variable');
                  await refresh();
                }}
              >
                <div className="grid-2">
                  <div>
                    <label>Scope</label>
                    <select value={varForm.scope} onChange={(e) => setVarForm({ ...varForm, scope: e.target.value })}>
                      <option value="team">Team</option>
                      <option value="project">Project</option>
                      <option value="environment">Environment</option>
                      <option value="server">Server</option>
                    </select>
                  </div>
                  <div><label>Key</label><input required placeholder="SHARED_API_KEY" value={varForm.key} onChange={(e) => setVarForm({ ...varForm, key: e.target.value })} /></div>
                  <div><label>Value</label><input required type="password" value={varForm.value} onChange={(e) => setVarForm({ ...varForm, value: e.target.value })} /></div>
                </div>
                <div className="form-actions"><button type="submit">+ SAVE VARIABLE</button></div>
              </form>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>SCOPE</th><th>KEY</th><th>VALUE</th><th>ACTION</th></tr></thead>
                <tbody>
                  {sharedVars.map((v) => (
                    <tr key={v.id}>
                      <td><span className="tag">{v.scope}</span></td>
                      <td><code>{v.key}</code></td>
                      <td><code>{v.valuePreview}</code></td>
                      <td><button className="danger" onClick={() => void api(`/api/shared-vars/${v.id}`, { method: 'DELETE' }).then(refresh)}>DELETE</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {props.tab === 'services' && (
        <>
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">ONE-CLICK SERVICES CATALOG</h3></div>
            <div className="panel-body">
              <div className="grid-2">
                {catalog.map((item) => (
                  <div key={item.slug} style={{ border: '1px solid var(--border)', padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div>
                      <div><strong>{item.name}</strong> <span className="tag">{item.category}</span></div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{item.description}</div>
                    </div>
                    <button
                      onClick={async () => {
                        if (!composeForm.tenantId) return;
                        await api('/api/services', {
                          method: 'POST',
                          body: JSON.stringify({
                            tenantId: composeForm.tenantId,
                            templateSlug: item.slug,
                            name: `${item.slug}-${Date.now().toString().slice(-4)}`,
                            composeYaml: item.composeYaml,
                          }),
                        });
                        setMsg(`Deployed ${item.name}`);
                        await refresh();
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
            <div className="panel-header"><h3 className="panel-title">DEPLOYED COMPOSE STACKS</h3></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>STACK</th><th>TEMPLATE</th><th>STATUS</th><th>ACTION</th></tr></thead>
                <tbody>
                  {stacks.map((s) => (
                    <tr key={s.id}>
                      <td><strong>{s.name}</strong></td>
                      <td>{s.templateSlug}</td>
                      <td><span className="tag ok">{s.status}</span></td>
                      <td><button className="danger" onClick={() => void api(`/api/services/${s.id}`, { method: 'DELETE' }).then(refresh)}>REMOVE</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {props.tab === 'storages' && props.isAdmin && (
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">S3 MULTI-CLOUD BACKUP STORAGES (BUDGET TO ENTERPRISE)</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErr(null);
                await api('/api/storages', { method: 'POST', body: JSON.stringify(s3Form) });
                setS3Form({ ...s3Form, name: '', bucket: '', accessKey: '', secretKey: '' });
                setMsg('Saved S3 backup storage');
                await refresh();
              }}
            >
              <div className="grid-2">
                <div>
                  <label>Provider Preset</label>
                  <select
                    value={s3Form.provider}
                    onChange={(e) => {
                      const k = e.target.value;
                      setS3Form({ ...s3Form, provider: k, endpoint: S3_PRESETS[k].endpoint, region: S3_PRESETS[k].region });
                    }}
                  >
                    {Object.entries(S3_PRESETS).map(([k, v]) => (
                      <option key={k} value={k}>[{v.tier}] {v.label}</option>
                    ))}
                  </select>
                </div>
                <div><label>Label</label><input required placeholder="contabo-eu" value={s3Form.name} onChange={(e) => setS3Form({ ...s3Form, name: e.target.value })} /></div>
                <div><label>Endpoint</label><input required value={s3Form.endpoint} onChange={(e) => setS3Form({ ...s3Form, endpoint: e.target.value })} /></div>
                <div><label>Region</label><input required value={s3Form.region} onChange={(e) => setS3Form({ ...s3Form, region: e.target.value })} /></div>
                <div><label>Bucket</label><input required value={s3Form.bucket} onChange={(e) => setS3Form({ ...s3Form, bucket: e.target.value })} /></div>
                <div><label>Access Key</label><input required value={s3Form.accessKey} onChange={(e) => setS3Form({ ...s3Form, accessKey: e.target.value })} /></div>
                <div><label>Secret Key</label><input type="password" required value={s3Form.secretKey} onChange={(e) => setS3Form({ ...s3Form, secretKey: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit">+ CONNECT S3 STORAGE</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>NAME</th><th>PROVIDER</th><th>BUCKET</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
              <tbody>
                {storages.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong></td>
                    <td>{S3_PRESETS[s.provider]?.label ?? s.provider}</td>
                    <td><code>{s.bucket}</code></td>
                    <td><span className="tag ok">{s.lastStatus}</span></td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button className="secondary" onClick={() => void api(`/api/storages/${s.id}/test`, { method: 'POST' }).then(refresh)}>TEST</button>
                      <button className="danger" onClick={() => void api(`/api/storages/${s.id}`, { method: 'DELETE' }).then(refresh)}>DELETE</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {props.tab === 'notifications' && props.isAdmin && (
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">MULTI-CHANNEL NOTIFICATIONS</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErr(null);
                await api('/api/notifications/channels', { method: 'POST', body: JSON.stringify(chForm) });
                setChForm({ ...chForm, name: '', webhookOrTarget: '' });
                setMsg('Added notification channel');
                await refresh();
              }}
            >
              <div className="grid-2">
                <div><label>Channel Name</label><input required value={chForm.name} onChange={(e) => setChForm({ ...chForm, name: e.target.value })} /></div>
                <div>
                  <label>Provider</label>
                  <select value={chForm.provider} onChange={(e) => setChForm({ ...chForm, provider: e.target.value })}>
                    <option value="discord">Discord</option>
                    <option value="slack">Slack / Mattermost</option>
                    <option value="telegram">Telegram</option>
                    <option value="pushover">Pushover</option>
                    <option value="webhook">Custom Webhook</option>
                    <option value="smtp">SMTP Email</option>
                  </select>
                </div>
                <div><label>Webhook URL / Target</label><input required value={chForm.webhookOrTarget} onChange={(e) => setChForm({ ...chForm, webhookOrTarget: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit">+ ADD CHANNEL</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>NAME</th><th>PROVIDER</th><th>FAILURES</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
              <tbody>
                {channels.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong></td>
                    <td>{c.provider.toUpperCase()}</td>
                    <td>{c.failureCount}/3</td>
                    <td><span className={`tag ${c.enabled ? 'ok' : 'err'}`}>{c.enabled ? 'ENABLED' : 'AUTO-DISABLED'}</span></td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button className="secondary" onClick={() => void api(`/api/notifications/channels/${c.id}/test`, { method: 'POST' }).then(refresh)}>PING</button>
                      <button className="danger" onClick={() => void api(`/api/notifications/channels/${c.id}`, { method: 'DELETE' }).then(refresh)}>DELETE</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {props.tab === 'terminal' && props.isAdmin && (
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">WEB TERMINAL &amp; DOCKER PRUNE</h3>
            <button
              className="secondary"
              onClick={async () => {
                const res = await api<{ output: string }>('/api/system/docker-prune', { method: 'POST' });
                setTermOut((p) => `${p}\n[docker-prune] ${res.output}\n`);
              }}
            >
              DOCKER SYSTEM PRUNE
            </button>
          </div>
          <div className="panel-body">
            <div className="log-box" style={{ minHeight: 200, marginBottom: 10 }}>{termOut}</div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!termCmd.trim()) return;
                const res = await api<{ stdout: string; stderr: string }>('/api/system/terminal/exec', {
                  method: 'POST',
                  body: JSON.stringify({ command: termCmd }),
                });
                setTermOut((p) => `${p}$ ${termCmd}\n${res.stdout}${res.stderr}\n`);
                setTermCmd('');
              }}
              style={{ display: 'flex', gap: 8 }}
            >
              <input placeholder="Run host command..." value={termCmd} onChange={(e) => setTermCmd(e.target.value)} style={{ marginBottom: 0 }} />
              <button type="submit">RUN</button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
