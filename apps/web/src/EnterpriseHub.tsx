import React, { useEffect, useState } from 'react';

export type EnterpriseTab = 'registries' | 'tunnels' | 'observability' | 'enterprise-sec';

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

export function EnterpriseHub(props: {
  tab: EnterpriseTab;
  isAdmin: boolean;
  apps: { id: string; name: string }[];
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [registries, setRegistries] = useState<{ id: string; name: string; provider: string; registryUrl: string; username: string }[]>([]);
  const [regForm, setRegForm] = useState({ name: '', provider: 'dockerhub', registryUrl: 'docker.io', username: '', password: '' });
  const [buildServers, setBuildServers] = useState<{ id: string; name: string; hostname: string; sshUser: string; status: string }[]>([]);
  const [bsForm, setBsForm] = useState({ name: '', hostname: '', sshUser: 'root' });

  const [tunnels, setTunnels] = useState<{ id: string; name: string; domain: string; targetUrl: string; status: string }[]>([]);
  const [tunForm, setTunForm] = useState({ name: '', domain: '', targetUrl: 'http://127.0.0.1:3000', tunnelToken: '' });
  const [maintAppId, setMaintAppId] = useState(props.apps[0]?.id ?? '');

  const [mountAppId, setMountAppId] = useState(props.apps[0]?.id ?? '');
  const [mounts, setMounts] = useState<{ id: string; mountType: string; source: string; target: string }[]>([]);
  const [mntForm, setMntForm] = useState({ mountType: 'volume', source: '', target: '/data' });
  const [drains, setDrains] = useState<{ id: string; name: string; provider: string; endpoint: string; status: string }[]>([]);
  const [drForm, setDrForm] = useState({ name: '', provider: 'http', endpoint: '' });
  const [traffic, setTraffic] = useState<{ requests24h: number; bandwidthMb: number; p95LatencyMs: number; statusCodes: { s5xx: number } } | null>(null);

  const [ssoList, setSsoList] = useState<{ id: string; name: string; protocol: string; enabled: boolean }[]>([]);
  const [ssoForm, setSsoForm] = useState({ name: '', protocol: 'oidc' });
  const [extSecrets, setExtSecrets] = useState<{ id: string; provider: string; project: string; env: string; status: string }[]>([]);
  const [esForm, setEsForm] = useState({ provider: 'doppler', project: '', env: 'production', apiKey: '' });
  const [scans, setScans] = useState<{ id: string; imageTag: string; criticalCount: number; highCount: number; policyAction: string }[]>([]);
  const [scanImg, setScanImg] = useState('node:22-alpine');
  const [iacJson, setIacJson] = useState('{\n  "apps": [],\n  "services": [],\n  "env": { "NODE_ENV": "production" }\n}');

  const refresh = async () => {
    try {
      const [regs, tr] = await Promise.all([
        api<typeof registries>('/api/registries'),
        api<typeof traffic>('/api/analytics/traffic'),
      ]);
      setRegistries(regs);
      setTraffic(tr);
      if (mountAppId) {
        const m = await api<typeof mounts>(`/api/apps/${mountAppId}/mounts`);
        setMounts(m);
      }
      if (props.isAdmin) {
        const [bs, tun, dr, sso, es, sc] = await Promise.all([
          api<typeof buildServers>('/api/build-servers'),
          api<typeof tunnels>('/api/tunnels'),
          api<typeof drains>('/api/log-drains'),
          api<typeof ssoList>('/api/auth/sso-providers'),
          api<typeof extSecrets>('/api/secrets/external'),
          api<typeof scans>('/api/security/image-scans'),
        ]);
        setBuildServers(bs);
        setTunnels(tun);
        setDrains(dr);
        setSsoList(sso);
        setExtSecrets(es);
        setScans(sc);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load enterprise features');
    }
  };

  useEffect(() => {
    void refresh();
  }, [props.tab, mountAppId]);

  return (
    <>
      {msg && (
        <div className="toast-bar" style={{ marginBottom: 14, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
          <span>{msg}</span>
          <button className="secondary" onClick={() => setMsg(null)}>DISMISS</button>
        </div>
      )}
      {err && <div className="error-banner" style={{ marginBottom: 14 }}>{err}</div>}

      {props.tab === 'registries' && props.isAdmin && (
        <>
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">PRIVATE DOCKER REGISTRIES</h3></div>
            <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api('/api/registries', { method: 'POST', body: JSON.stringify(regForm) });
                  setRegForm({ name: '', provider: 'dockerhub', registryUrl: 'docker.io', username: '', password: '' });
                  setMsg('Saved Docker registry');
                  await refresh();
                }}
              >
                <div className="grid-2">
                  <div><label>Name</label><input required value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} /></div>
                  <div>
                    <label>Provider</label>
                    <select value={regForm.provider} onChange={(e) => setRegForm({ ...regForm, provider: e.target.value })}>
                      <option value="dockerhub">Docker Hub</option>
                      <option value="ghcr">GHCR</option>
                      <option value="ecr">AWS ECR</option>
                      <option value="custom">Custom OCI</option>
                    </select>
                  </div>
                  <div><label>Registry URL</label><input required value={regForm.registryUrl} onChange={(e) => setRegForm({ ...regForm, registryUrl: e.target.value })} /></div>
                  <div><label>Username</label><input required value={regForm.username} onChange={(e) => setRegForm({ ...regForm, username: e.target.value })} /></div>
                  <div><label>Password / Token</label><input type="password" required value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} /></div>
                </div>
                <div className="form-actions"><button type="submit">+ ADD REGISTRY</button></div>
              </form>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>NAME</th><th>PROVIDER</th><th>URL</th><th>USER</th><th>ACTION</th></tr></thead>
                <tbody>
                  {registries.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.name}</strong></td><td>{r.provider}</td><td><code>{r.registryUrl}</code></td><td>{r.username}</td>
                      <td><button className="danger" onClick={() => void api(`/api/registries/${r.id}`, { method: 'DELETE' }).then(refresh)}>DELETE</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">DEDICATED BUILD SERVERS</h3></div>
            <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api('/api/build-servers', { method: 'POST', body: JSON.stringify(bsForm) });
                  setBsForm({ name: '', hostname: '', sshUser: 'root' });
                  setMsg('Added build server');
                  await refresh();
                }}
              >
                <div className="grid-2">
                  <div><label>Name</label><input required value={bsForm.name} onChange={(e) => setBsForm({ ...bsForm, name: e.target.value })} /></div>
                  <div><label>Hostname / IP</label><input required value={bsForm.hostname} onChange={(e) => setBsForm({ ...bsForm, hostname: e.target.value })} /></div>
                  <div><label>SSH User</label><input required value={bsForm.sshUser} onChange={(e) => setBsForm({ ...bsForm, sshUser: e.target.value })} /></div>
                </div>
                <div className="form-actions"><button type="submit">+ ADD BUILD SERVER</button></div>
              </form>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>NAME</th><th>HOST</th><th>STATUS</th><th>ACTION</th></tr></thead>
                <tbody>
                  {buildServers.map((b) => (
                    <tr key={b.id}>
                      <td><strong>{b.name}</strong></td><td><code>{b.hostname}</code></td><td><span className="tag ok">{b.status}</span></td>
                      <td><button className="danger" onClick={() => void api(`/api/build-servers/${b.id}`, { method: 'DELETE' }).then(refresh)}>DELETE</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {props.tab === 'tunnels' && props.isAdmin && (
        <>
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">CLOUDFLARE TUNNELS</h3></div>
            <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api('/api/tunnels', { method: 'POST', body: JSON.stringify(tunForm) });
                  setTunForm({ name: '', domain: '', targetUrl: 'http://127.0.0.1:3000', tunnelToken: '' });
                  setMsg('Connected Cloudflare Tunnel');
                  await refresh();
                }}
              >
                <div className="grid-2">
                  <div><label>Tunnel Name</label><input required value={tunForm.name} onChange={(e) => setTunForm({ ...tunForm, name: e.target.value })} /></div>
                  <div><label>Domain</label><input required value={tunForm.domain} onChange={(e) => setTunForm({ ...tunForm, domain: e.target.value })} /></div>
                  <div><label>Target URL</label><input required value={tunForm.targetUrl} onChange={(e) => setTunForm({ ...tunForm, targetUrl: e.target.value })} /></div>
                  <div><label>Tunnel Token</label><input type="password" required value={tunForm.tunnelToken} onChange={(e) => setTunForm({ ...tunForm, tunnelToken: e.target.value })} /></div>
                </div>
                <div className="form-actions"><button type="submit">+ CONNECT TUNNEL</button></div>
              </form>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>NAME</th><th>DOMAIN</th><th>TARGET</th><th>STATUS</th><th>ACTION</th></tr></thead>
                <tbody>
                  {tunnels.map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.name}</strong></td><td>{t.domain}</td><td><code>{t.targetUrl}</code></td><td><span className="tag ok">{t.status}</span></td>
                      <td><button className="danger" onClick={() => void api(`/api/tunnels/${t.id}`, { method: 'DELETE' }).then(refresh)}>REMOVE</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid-2">
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">APP MAINTENANCE MODE</h3></div>
              <div className="panel-body">
                <select value={maintAppId} onChange={(e) => setMaintAppId(e.target.value)}>
                  {props.apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <div className="form-actions">
                  <button onClick={() => maintAppId && void api(`/api/apps/${maintAppId}/maintenance`, { method: 'POST', body: JSON.stringify({ enabled: true }) }).then(() => setMsg('Maintenance mode enabled'))}>ENABLE 503</button>
                  <button className="secondary" onClick={() => maintAppId && void api(`/api/apps/${maintAppId}/maintenance`, { method: 'POST', body: JSON.stringify({ enabled: false }) }).then(() => setMsg('Maintenance mode disabled'))}>DISABLE</button>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">HOST OS PATCHING (UBUNTU APT)</h3></div>
              <div className="panel-body">
                <div className="form-actions">
                  <button className="secondary" onClick={() => void api<{ output: string }>('/api/system/os-patch', { method: 'POST', body: JSON.stringify({ dryRun: true }) }).then((r) => setMsg(r.output))}>CHECK UPDATES (DRY-RUN)</button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {props.tab === 'observability' && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card"><div className="kpi-label">24H REQUESTS</div><div className="kpi-val">{traffic?.requests24h ?? 0}</div><div className="kpi-sub">Caddy Proxy</div></div>
            <div className="kpi-card"><div className="kpi-label">BANDWIDTH</div><div className="kpi-val">{traffic?.bandwidthMb ?? 0} MB</div><div className="kpi-sub">24h Transfer</div></div>
            <div className="kpi-card"><div className="kpi-label">P95 LATENCY</div><div className="kpi-val">{traffic?.p95LatencyMs ?? 0} ms</div><div className="kpi-sub">Upstream</div></div>
            <div className="kpi-card"><div className="kpi-label">5XX ERRORS</div><div className="kpi-val">{traffic?.statusCodes?.s5xx ?? 0}</div><div className="kpi-sub">Last 24h</div></div>
          </div>

          <div className="grid-2">
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">PERSISTENT STORAGE MOUNTS</h3></div>
              <div className="panel-body">
                <select value={mountAppId} onChange={(e) => setMountAppId(e.target.value)}>
                  <option value="">Select Application...</option>
                  {props.apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                {mountAppId && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api(`/api/apps/${mountAppId}/mounts`, { method: 'POST', body: JSON.stringify(mntForm) });
                      setMntForm({ mountType: 'volume', source: '', target: '/data' });
                      setMsg('Added persistent mount');
                      await refresh();
                    }}
                  >
                    <div className="grid-2">
                      <div>
                        <label>Type</label>
                        <select value={mntForm.mountType} onChange={(e) => setMntForm({ ...mntForm, mountType: e.target.value })}>
                          <option value="volume">Docker Volume</option>
                          <option value="bind">Host Bind Mount</option>
                          <option value="file">Config File Mount</option>
                        </select>
                      </div>
                      <div><label>Source</label><input required value={mntForm.source} onChange={(e) => setMntForm({ ...mntForm, source: e.target.value })} /></div>
                      <div><label>Target Path</label><input required value={mntForm.target} onChange={(e) => setMntForm({ ...mntForm, target: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">+ ATTACH MOUNT</button></div>
                  </form>
                )}
                <table style={{ marginTop: 12 }}>
                  <thead><tr><th>TYPE</th><th>SOURCE</th><th>TARGET</th></tr></thead>
                  <tbody>
                    {mounts.map((m) => <tr key={m.id}><td>{m.mountType}</td><td><code>{m.source}</code></td><td><code>{m.target}</code></td></tr>)}
                  </tbody>
                </table>
              </div>
            </div>

            {props.isAdmin && (
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">EXTERNAL LOG DRAINS</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/log-drains', { method: 'POST', body: JSON.stringify(drForm) });
                      setDrForm({ name: '', provider: 'http', endpoint: '' });
                      setMsg('Added log drain');
                      await refresh();
                    }}
                  >
                    <div className="grid-2">
                      <div><label>Name</label><input required value={drForm.name} onChange={(e) => setDrForm({ ...drForm, name: e.target.value })} /></div>
                      <div>
                        <label>Provider</label>
                        <select value={drForm.provider} onChange={(e) => setDrForm({ ...drForm, provider: e.target.value })}>
                          <option value="http">HTTP JSON</option>
                          <option value="axiom">Axiom</option>
                          <option value="logtail">Logtail</option>
                          <option value="syslog">Syslog</option>
                        </select>
                      </div>
                      <div><label>Endpoint</label><input required value={drForm.endpoint} onChange={(e) => setDrForm({ ...drForm, endpoint: e.target.value })} /></div>
                    </div>
                    <div className="form-actions"><button type="submit">+ ADD LOG DRAIN</button></div>
                  </form>
                  <table style={{ marginTop: 12 }}>
                    <thead><tr><th>NAME</th><th>PROVIDER</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {drains.map((d) => <tr key={d.id}><td>{d.name}</td><td>{d.provider}</td><td><span className="tag ok">{d.status}</span></td></tr>)}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {props.tab === 'enterprise-sec' && props.isAdmin && (
        <>
          <div className="grid-2">
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">PASSKEYS, OAUTH &amp; OIDC / SSO</h3></div>
              <div className="panel-body">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await api('/api/auth/sso-providers', { method: 'POST', body: JSON.stringify(ssoForm) });
                    setSsoForm({ name: '', protocol: 'oidc' });
                    setMsg('Added SSO provider');
                    await refresh();
                  }}
                >
                  <div className="grid-2">
                    <div><label>Provider Name</label><input required value={ssoForm.name} onChange={(e) => setSsoForm({ ...ssoForm, name: e.target.value })} /></div>
                    <div>
                      <label>Protocol</label>
                      <select value={ssoForm.protocol} onChange={(e) => setSsoForm({ ...ssoForm, protocol: e.target.value })}>
                        <option value="oidc">OIDC / SSO</option>
                        <option value="oauth">OAuth 2.0</option>
                        <option value="passkey">WebAuthn Passkey</option>
                      </select>
                    </div>
                  </div>
                  <div className="form-actions"><button type="submit">+ ADD PROVIDER</button></div>
                </form>
                <table style={{ marginTop: 12 }}>
                  <thead><tr><th>NAME</th><th>PROTOCOL</th><th>STATUS</th></tr></thead>
                  <tbody>
                    {ssoList.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.protocol.toUpperCase()}</td><td><span className="tag ok">{s.enabled ? 'ENABLED' : 'OFF'}</span></td></tr>)}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">EXTERNAL SECRET MANAGERS</h3></div>
              <div className="panel-body">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await api('/api/secrets/external', { method: 'POST', body: JSON.stringify(esForm) });
                    setEsForm({ provider: 'doppler', project: '', env: 'production', apiKey: '' });
                    setMsg('Synced secret manager');
                    await refresh();
                  }}
                >
                  <div className="grid-2">
                    <div>
                      <label>Provider</label>
                      <select value={esForm.provider} onChange={(e) => setEsForm({ ...esForm, provider: e.target.value })}>
                        <option value="doppler">Doppler</option>
                        <option value="infisical">Infisical</option>
                        <option value="vault">HashiCorp Vault</option>
                      </select>
                    </div>
                    <div><label>Project</label><input required value={esForm.project} onChange={(e) => setEsForm({ ...esForm, project: e.target.value })} /></div>
                    <div><label>API Token</label><input type="password" required value={esForm.apiKey} onChange={(e) => setEsForm({ ...esForm, apiKey: e.target.value })} /></div>
                  </div>
                  <div className="form-actions"><button type="submit">+ SYNC VAULT</button></div>
                </form>
                <table style={{ marginTop: 12 }}>
                  <thead><tr><th>VAULT</th><th>PROJECT</th><th>STATUS</th></tr></thead>
                  <tbody>
                    {extSecrets.map((e) => <tr key={e.id}><td>{e.provider.toUpperCase()}</td><td>{e.project}</td><td><span className="tag ok">{e.status}</span></td></tr>)}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">TRIVY CONTAINER IMAGE SCANNER</h3></div>
              <div className="panel-body">
                <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                  <input value={scanImg} onChange={(e) => setScanImg(e.target.value)} style={{ marginBottom: 0 }} />
                  <button
                    onClick={async () => {
                      await api('/api/security/image-scans', { method: 'POST', body: JSON.stringify({ imageTag: scanImg, blockOnCritical: true }) });
                      setMsg(`Scanned ${scanImg}`);
                      await refresh();
                    }}
                  >
                    SCAN
                  </button>
                </div>
                <table>
                  <thead><tr><th>IMAGE</th><th>CRIT / HIGH</th><th>POLICY</th></tr></thead>
                  <tbody>
                    {scans.map((s) => <tr key={s.id}><td><code>{s.imageTag}</code></td><td>{s.criticalCount} / {s.highCount}</td><td><span className="tag ok">{s.policyAction}</span></td></tr>)}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">CONFIG-AS-CODE (SERVERDESK.JSON)</h3></div>
              <div className="panel-body">
                <textarea rows={5} value={iacJson} onChange={(e) => setIacJson(e.target.value)} style={{ fontFamily: 'monospace' }} />
                <div className="form-actions">
                  <button
                    className="secondary"
                    onClick={async () => {
                      const res = await api<{ valid: boolean; changes: string[] }>('/api/iac/plan', { method: 'POST', body: JSON.stringify({ configJson: iacJson }) });
                      setMsg(res.changes.join(' | '));
                    }}
                  >
                    PLAN CONFIG
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
