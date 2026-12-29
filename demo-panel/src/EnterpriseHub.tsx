import React, { useState } from 'react';

export type EnterpriseSection = 'registries' | 'tunnels' | 'observability' | 'enterprise-sec';

export function DemoEnterpriseHub(props: {
  section: EnterpriseSection;
  apps: { id: string; name: string }[];
  setToast: (m: string) => void;
}) {
  const [registries, setRegistries] = useState([
    { id: 'reg-1', name: 'ghcr-prod', provider: 'ghcr', url: 'ghcr.io/acme', user: 'acme-bot' },
  ]);
  const [regForm, setRegForm] = useState({ name: '', provider: 'dockerhub', url: 'docker.io', user: '', pass: '' });

  const [buildServers, setBuildServers] = useState([
    { id: 'bs-1', name: 'hel1-builder-01', host: '10.10.0.12', user: 'root', status: 'ONLINE' },
  ]);
  const [bsForm, setBsForm] = useState({ name: '', host: '', user: 'root' });

  const [tunnels, setTunnels] = useState([
    { id: 'tun-1', name: 'edge-internal-admin', domain: 'internal.acme.com', target: 'http://127.0.0.1:3000', status: 'CONNECTED' },
  ]);
  const [tunForm, setTunForm] = useState({ name: '', domain: '', target: 'http://127.0.0.1:3000', token: '' });
  const [maintApp, setMaintApp] = useState(props.apps[0]?.name ?? 'acme-storefront');
  const [maintEnabled, setMaintEnabled] = useState(false);

  const [mounts, setMounts] = useState([
    { id: 'mnt-1', app: 'acme-storefront', type: 'volume', source: 'acme_uploads', target: '/app/uploads' },
  ]);
  const [mntForm, setMntForm] = useState({ type: 'volume', source: '', target: '/data' });

  const [drains, setDrains] = useState([
    { id: 'dr-1', name: 'axiom-prod', provider: 'axiom', endpoint: 'https://api.axiom.co/v1/datasets/sd/ingest', status: 'ACTIVE' },
  ]);
  const [drForm, setDrForm] = useState({ name: '', provider: 'http', endpoint: '' });

  const [ssoList, setSsoList] = useState([
    { id: 'sso-1', name: 'GitHub OAuth', protocol: 'oauth', status: 'ENABLED' },
    { id: 'sso-2', name: 'WebAuthn Passkeys', protocol: 'passkey', status: 'ENABLED' },
  ]);
  const [ssoForm, setSsoForm] = useState({ name: '', protocol: 'oidc', issuer: '' });

  const [extSecrets, setExtSecrets] = useState([
    { id: 'es-1', provider: 'doppler', project: 'acme-prod', env: 'production', status: 'SYNCED' },
  ]);
  const [esForm, setEsForm] = useState({ provider: 'infisical', project: '', env: 'production', key: '' });

  const [scans, setScans] = useState([
    { id: 'sc-1', image: 'serverdesk/acme-api:latest', critical: 0, high: 1, action: 'PASSED' },
  ]);
  const [scanImg, setScanImg] = useState('ghcr.io/acme/web:latest');
  const [iacJson, setIacJson] = useState('{\n  "apps": [{ "name": "acme-api", "port": 3000 }],\n  "env": { "NODE_ENV": "production" }\n}');

  if (props.section === 'registries') {
    return (
      <>
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">PRIVATE DOCKER REGISTRIES &amp; PREBUILT IMAGES</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setRegistries((p) => [{ id: `reg-${Date.now()}`, name: regForm.name, provider: regForm.provider, url: regForm.url, user: regForm.user }, ...p]);
                setRegForm({ name: '', provider: 'dockerhub', url: 'docker.io', user: '', pass: '' });
                props.setToast(`Added Docker registry ${regForm.name}`);
              }}
            >
              <div className="grid-2">
                <div><label>Registry Label</label><input required placeholder="ghcr-org" value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} /></div>
                <div>
                  <label>Provider</label>
                  <select value={regForm.provider} onChange={(e) => setRegForm({ ...regForm, provider: e.target.value })}>
                    <option value="dockerhub">Docker Hub</option>
                    <option value="ghcr">GitHub Container Registry (GHCR)</option>
                    <option value="ecr">AWS ECR</option>
                    <option value="custom">Custom OCI Registry</option>
                  </select>
                </div>
                <div><label>Registry URL</label><input required value={regForm.url} onChange={(e) => setRegForm({ ...regForm, url: e.target.value })} /></div>
                <div><label>Username</label><input required value={regForm.user} onChange={(e) => setRegForm({ ...regForm, user: e.target.value })} /></div>
                <div><label>Token / Password</label><input type="password" required value={regForm.pass} onChange={(e) => setRegForm({ ...regForm, pass: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ ADD REGISTRY</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>NAME</th><th>PROVIDER</th><th>URL</th><th>USERNAME</th></tr></thead>
              <tbody>
                {registries.map((r) => <tr key={r.id}><td><strong>{r.name}</strong></td><td>{r.provider.toUpperCase()}</td><td><code>{r.url}</code></td><td>{r.user}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">DEDICATED BUILD SERVERS &amp; MULTI-SERVER DEPLOY</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setBuildServers((p) => [{ id: `bs-${Date.now()}`, name: bsForm.name, host: bsForm.host, user: bsForm.user, status: 'ONLINE' }, ...p]);
                setBsForm({ name: '', host: '', user: 'root' });
                props.setToast(`Registered remote build server ${bsForm.name}`);
              }}
            >
              <div className="grid-2">
                <div><label>Build Server Name</label><input required placeholder="fsn1-builder-02" value={bsForm.name} onChange={(e) => setBsForm({ ...bsForm, name: e.target.value })} /></div>
                <div><label>Host / IP</label><input required placeholder="10.10.0.15" value={bsForm.host} onChange={(e) => setBsForm({ ...bsForm, host: e.target.value })} /></div>
                <div><label>SSH User</label><input required value={bsForm.user} onChange={(e) => setBsForm({ ...bsForm, user: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ REGISTER BUILD SERVER</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>NAME</th><th>ADDRESS</th><th>USER</th><th>STATUS</th></tr></thead>
              <tbody>
                {buildServers.map((b) => <tr key={b.id}><td><strong>{b.name}</strong></td><td><code>{b.host}</code></td><td>{b.user}</td><td><span className="tag ok">{b.status}</span></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  }

  if (props.section === 'tunnels') {
    return (
      <>
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">CLOUDFLARE TUNNELS (ZERO-EXPOSED-PORTS)</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setTunnels((p) => [{ id: `tun-${Date.now()}`, name: tunForm.name, domain: tunForm.domain, target: tunForm.target, status: 'CONNECTED' }, ...p]);
                setTunForm({ name: '', domain: '', target: 'http://127.0.0.1:3000', token: '' });
                props.setToast(`Connected Cloudflare Tunnel ${tunForm.name}`);
              }}
            >
              <div className="grid-2">
                <div><label>Tunnel Name</label><input required placeholder="edge-app-tunnel" value={tunForm.name} onChange={(e) => setTunForm({ ...tunForm, name: e.target.value })} /></div>
                <div><label>Public Hostname</label><input required placeholder="app.domain.com" value={tunForm.domain} onChange={(e) => setTunForm({ ...tunForm, domain: e.target.value })} /></div>
                <div><label>Internal Target URL</label><input required value={tunForm.target} onChange={(e) => setTunForm({ ...tunForm, target: e.target.value })} /></div>
                <div><label>Cloudflared Token</label><input type="password" required value={tunForm.token} onChange={(e) => setTunForm({ ...tunForm, token: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ CONNECT TUNNEL</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>TUNNEL</th><th>DOMAIN</th><th>TARGET</th><th>STATUS</th></tr></thead>
              <tbody>
                {tunnels.map((t) => <tr key={t.id}><td><strong>{t.name}</strong></td><td>{t.domain}</td><td><code>{t.target}</code></td><td><span className="tag ok">{t.status}</span></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid-2">
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">MAINTENANCE &amp; CUSTOM ERROR PAGES</h3></div>
            <div className="panel-body">
              <label>Application</label>
              <select value={maintApp} onChange={(e) => setMaintApp(e.target.value)}>
                {props.apps.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
              </select>
              <div className="form-actions">
                <button
                  className={maintEnabled ? 'btn danger' : 'btn'}
                  onClick={() => {
                    setMaintEnabled(!maintEnabled);
                    props.setToast(`${maintApp}: Maintenance mode ${!maintEnabled ? 'ENABLED (503 page active)' : 'DISABLED'}`);
                  }}
                >
                  {maintEnabled ? 'DISABLE MAINTENANCE MODE' : 'ENABLE MAINTENANCE MODE'}
                </button>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">OS PATCHING &amp; RESOURCE MIGRATION</h3></div>
            <div className="panel-body">
              <div className="form-actions">
                <button className="btn secondary" onClick={() => props.setToast('apt-get upgrade dry-run: 0 security patches pending')}>
                  CHECK OS PATCHES (APT)
                </button>
                <button className="btn" onClick={() => props.setToast('Exported portable instance migration bundle')}>
                  EXPORT MIGRATION BUNDLE
                </button>
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (props.section === 'observability') {
    return (
      <>
        <div className="kpi-grid">
          <div className="kpi-card"><div className="kpi-label">24H REQUESTS</div><div className="kpi-val">14,820</div><div className="kpi-sub">95.8% 2xx OK</div></div>
          <div className="kpi-card"><div className="kpi-label">BANDWIDTH</div><div className="kpi-val">1.84 GB</div><div className="kpi-sub">Caddy Edge Proxy</div></div>
          <div className="kpi-card"><div className="kpi-label">P95 LATENCY</div><div className="kpi-val">38 ms</div><div className="kpi-sub">Upstream response</div></div>
          <div className="kpi-card"><div className="kpi-label">5XX ERRORS</div><div className="kpi-val">15</div><div className="kpi-sub">0.10% error rate</div></div>
        </div>

        <div className="grid-2">
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">PERSISTENT STORAGE MOUNTS</h3></div>
            <div className="panel-body">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setMounts((p) => [{ id: `mnt-${Date.now()}`, app: props.apps[0]?.name ?? 'app', ...mntForm }, ...p]);
                  setMntForm({ type: 'volume', source: '', target: '/data' });
                  props.setToast('Added persistent mount');
                }}
              >
                <div className="grid-2">
                  <div>
                    <label>Mount Type</label>
                    <select value={mntForm.type} onChange={(e) => setMntForm({ ...mntForm, type: e.target.value })}>
                      <option value="volume">Named Docker Volume</option>
                      <option value="bind">Host Directory Mount</option>
                      <option value="file">Inline Config File Mount</option>
                    </select>
                  </div>
                  <div><label>Source</label><input required placeholder="app_uploads" value={mntForm.source} onChange={(e) => setMntForm({ ...mntForm, source: e.target.value })} /></div>
                  <div><label>Container Path</label><input required value={mntForm.target} onChange={(e) => setMntForm({ ...mntForm, target: e.target.value })} /></div>
                </div>
                <div className="form-actions"><button type="submit" className="btn">+ ATTACH MOUNT</button></div>
              </form>
              <table style={{ marginTop: 12 }}>
                <thead><tr><th>TYPE</th><th>SOURCE</th><th>CONTAINER PATH</th></tr></thead>
                <tbody>
                  {mounts.map((m) => <tr key={m.id}><td><span className="tag">{m.type}</span></td><td><code>{m.source}</code></td><td><code>{m.target}</code></td></tr>)}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title">LOG DRAINS &amp; DEPLOY BY TAG</h3>
              <button className="btn secondary" onClick={() => props.setToast('Triggered bulk redeploy for tag: production-api')}>REDEPLOY TAG: PRODUCTION</button>
            </div>
            <div className="panel-body">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setDrains((p) => [{ id: `dr-${Date.now()}`, ...drForm, status: 'ACTIVE' }, ...p]);
                  setDrForm({ name: '', provider: 'http', endpoint: '' });
                  props.setToast('Connected external log drain');
                }}
              >
                <div className="grid-2">
                  <div><label>Drain Name</label><input required placeholder="logtail-prod" value={drForm.name} onChange={(e) => setDrForm({ ...drForm, name: e.target.value })} /></div>
                  <div>
                    <label>Provider</label>
                    <select value={drForm.provider} onChange={(e) => setDrForm({ ...drForm, provider: e.target.value })}>
                      <option value="http">HTTP JSON</option>
                      <option value="axiom">Axiom</option>
                      <option value="logtail">BetterStack Logtail</option>
                      <option value="syslog">Syslog</option>
                    </select>
                  </div>
                  <div><label>Endpoint</label><input required placeholder="https://..." value={drForm.endpoint} onChange={(e) => setDrForm({ ...drForm, endpoint: e.target.value })} /></div>
                </div>
                <div className="form-actions"><button type="submit" className="btn">+ ADD LOG DRAIN</button></div>
              </form>
              <table style={{ marginTop: 12 }}>
                <thead><tr><th>NAME</th><th>PROVIDER</th><th>STATUS</th></tr></thead>
                <tbody>
                  {drains.map((d) => <tr key={d.id}><td>{d.name}</td><td>{d.provider.toUpperCase()}</td><td><span className="tag ok">{d.status}</span></td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="grid-2">
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">PASSKEYS, OAUTH &amp; OIDC / SSO</h3></div>
          <div className="panel-body">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSsoList((p) => [{ id: `sso-${Date.now()}`, name: ssoForm.name, protocol: ssoForm.protocol, status: 'ENABLED' }, ...p]);
                setSsoForm({ name: '', protocol: 'oidc', issuer: '' });
                props.setToast('Added SSO / Passkey provider');
              }}
            >
              <div className="grid-2">
                <div><label>Provider Name</label><input required placeholder="Okta Enterprise" value={ssoForm.name} onChange={(e) => setSsoForm({ ...ssoForm, name: e.target.value })} /></div>
                <div>
                  <label>Protocol</label>
                  <select value={ssoForm.protocol} onChange={(e) => setSsoForm({ ...ssoForm, protocol: e.target.value })}>
                    <option value="oidc">OIDC / SSO</option>
                    <option value="oauth">OAuth 2.0</option>
                    <option value="passkey">WebAuthn Passkey</option>
                  </select>
                </div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ ADD AUTH PROVIDER</button></div>
            </form>
            <table style={{ marginTop: 12 }}>
              <thead><tr><th>PROVIDER</th><th>PROTOCOL</th><th>STATUS</th></tr></thead>
              <tbody>
                {ssoList.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.protocol.toUpperCase()}</td><td><span className="tag ok">{s.status}</span></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">EXTERNAL SECRET MANAGERS (DOPPLER / INFISICAL / VAULT)</h3></div>
          <div className="panel-body">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setExtSecrets((p) => [{ id: `es-${Date.now()}`, provider: esForm.provider, project: esForm.project, env: esForm.env, status: 'SYNCED' }, ...p]);
                setEsForm({ provider: 'infisical', project: '', env: 'production', key: '' });
                props.setToast('Synced external secret vault');
              }}
            >
              <div className="grid-2">
                <div>
                  <label>Secret Manager</label>
                  <select value={esForm.provider} onChange={(e) => setEsForm({ ...esForm, provider: e.target.value })}>
                    <option value="doppler">Doppler</option>
                    <option value="infisical">Infisical</option>
                    <option value="vault">HashiCorp Vault</option>
                  </select>
                </div>
                <div><label>Project</label><input required placeholder="acme-prod" value={esForm.project} onChange={(e) => setEsForm({ ...esForm, project: e.target.value })} /></div>
                <div><label>Service Token</label><input type="password" required value={esForm.key} onChange={(e) => setEsForm({ ...esForm, key: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ SYNC SECRET VAULT</button></div>
            </form>
            <table style={{ marginTop: 12 }}>
              <thead><tr><th>VAULT</th><th>PROJECT</th><th>ENV</th><th>STATUS</th></tr></thead>
              <tbody>
                {extSecrets.map((e) => <tr key={e.id}><td>{e.provider.toUpperCase()}</td><td>{e.project}</td><td>{e.env}</td><td><span className="tag ok">{e.status}</span></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">CONTAINER IMAGE SCANNER (TRIVY)</h3></div>
          <div className="panel-body">
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input value={scanImg} onChange={(e) => setScanImg(e.target.value)} style={{ marginBottom: 0 }} />
              <button
                className="btn"
                onClick={() => {
                  setScans((p) => [{ id: `sc-${Date.now()}`, image: scanImg, critical: 0, high: 0, action: 'PASSED' }, ...p]);
                  props.setToast(`Trivy CVE scan passed for ${scanImg}`);
                }}
              >
                SCAN IMAGE
              </button>
            </div>
            <table>
              <thead><tr><th>IMAGE</th><th>CRITICAL / HIGH</th><th>POLICY</th></tr></thead>
              <tbody>
                {scans.map((s) => <tr key={s.id}><td><code>{s.image}</code></td><td>{s.critical} / {s.high}</td><td><span className="tag ok">{s.action}</span></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">CONFIG-AS-CODE (SERVERDESK.JSON) &amp; CLI / MCP</h3></div>
          <div className="panel-body">
            <textarea rows={5} value={iacJson} onChange={(e) => setIacJson(e.target.value)} style={{ fontFamily: 'monospace' }} />
            <div className="form-actions">
              <button className="btn secondary" onClick={() => props.setToast('Plan verified: 1 app, 1 shared env key')}>PLAN</button>
              <button className="btn" onClick={() => props.setToast('Applied serverdesk.json declarative config')}>APPROVE &amp; APPLY</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
