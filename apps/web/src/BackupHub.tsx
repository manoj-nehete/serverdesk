import React, { useEffect, useState } from 'react';

export type BackupTab = 'backups' | 'backup-s3' | 'backup-audit';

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

export function BackupHub(props: {
  tab: BackupTab;
  isAdmin: boolean;
  resellers: { id: string; companyName: string }[];
  tenants: { id: string; slug: string; ownerEmail?: string }[];
  apps: { id: string; name: string }[];
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [scope, setScope] = useState<'root' | 'reseller' | 'user' | 'app' | 'database'>('app');
  const [targetId, setTargetId] = useState(props.apps[0]?.id ?? '');
  const [storageId, setStorageId] = useState('local');

  const [restoreTargetType, setRestoreTargetType] = useState<'app' | 'database'>('app');
  const [restoreTargetId, setRestoreTargetId] = useState(props.apps[0]?.id ?? '');
  const [restoreFile, setRestoreFile] = useState<{ name: string; base64: string } | null>(null);

  const [backups, setBackups] = useState<{ id: string; scope: string; archivePath: string | null; status: string; verified: boolean; createdAt: string }[]>([]);
  const [storages, setStorages] = useState<{ id: string; name: string; provider: string; endpoint: string; bucket: string; lastStatus: string }[]>([]);
  const [auditEvents, setAuditEvents] = useState<{ id: string; action: string; targetType: string; targetId: string | null; createdAt: string }[]>([]);

  const [s3Form, setS3Form] = useState({
    name: '',
    provider: 'contabo',
    endpoint: S3_PRESETS.contabo.endpoint,
    region: S3_PRESETS.contabo.region,
    bucket: '',
    accessKey: '',
    secretKey: '',
  });

  const refresh = async () => {
    if (!props.isAdmin) return;
    try {
      const [b, s, aud] = await Promise.all([
        api<typeof backups>('/api/backups'),
        api<typeof storages>('/api/storages'),
        api<typeof auditEvents>('/api/backups/audit'),
      ]);
      setBackups(b);
      setStorages(s);
      setAuditEvents(aud);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load backups');
    }
  };

  useEffect(() => {
    void refresh();
  }, [props.tab, props.isAdmin]);

  useEffect(() => {
    if (!restoreTargetId && props.apps[0]?.id) setRestoreTargetId(props.apps[0].id);
    if (scope === 'app' && !targetId && props.apps[0]?.id) setTargetId(props.apps[0].id);
  }, [props.apps]);

  return (
    <>
      {msg && (
        <div className="toast-bar" style={{ marginBottom: 14, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
          <span>{msg}</span>
          <button className="secondary" onClick={() => setMsg(null)}>DISMISS</button>
        </div>
      )}
      {err && <div className="error-banner" style={{ marginBottom: 14 }}>{err}</div>}

      {props.tab === 'backup-s3' && props.isAdmin && (
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">BACKUP S3 // MULTI-CLOUD OBJECT STORAGE (BUDGET TO ENTERPRISE)</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErr(null);
                await api('/api/storages', { method: 'POST', body: JSON.stringify(s3Form) });
                setS3Form({ ...s3Form, name: '', bucket: '', accessKey: '', secretKey: '' });
                setMsg('Saved Backup S3 storage');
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
              <div className="form-actions"><button type="submit">+ CONNECT BACKUP S3</button></div>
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

      {props.tab === 'backup-audit' && props.isAdmin && (
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">BACKUP AUDIT LOG</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>TIME</th><th>ACTION</th><th>TARGET</th></tr></thead>
              <tbody>
                {auditEvents.map((a) => (
                  <tr key={a.id}>
                    <td>{new Date(a.createdAt).toLocaleString()}</td>
                    <td><span className="tag ok">{a.action}</span></td>
                    <td>{a.targetType} {a.targetId ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {props.tab === 'backups' && (
        <>
          <div className="grid-2">
            {props.isAdmin && (
              <div className="panel">
                <div className="panel-header"><h3 className="panel-title">CREATE SELECTABLE BACKUP</h3></div>
                <div className="panel-body">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setErr(null);
                      await api('/api/backups', {
                        method: 'POST',
                        body: JSON.stringify({
                          scope,
                          appId: scope === 'app' ? targetId : undefined,
                          targetId: scope === 'root' ? undefined : targetId,
                          storageId,
                        }),
                      });
                      setMsg(`Queued ${scope} backup`);
                      await refresh();
                    }}
                  >
                    <div className="grid-2">
                      <div>
                        <label>Backup Scope</label>
                        <select
                          value={scope}
                          onChange={(e) => {
                            const next = e.target.value as typeof scope;
                            setScope(next);
                            if (next === 'reseller') setTargetId(props.resellers[0]?.id ?? '');
                            else if (next === 'user') setTargetId(props.tenants[0]?.id ?? '');
                            else if (next === 'app') setTargetId(props.apps[0]?.id ?? '');
                            else setTargetId('');
                          }}
                        >
                          <option value="root">Root (Full Server / Panel)</option>
                          <option value="reseller">Reseller</option>
                          <option value="user">User / Tenant</option>
                          <option value="app">Particular User App</option>
                          <option value="database">Just Database</option>
                        </select>
                      </div>

                      {scope !== 'root' && scope !== 'database' && (
                        <div>
                          <label>{scope === 'reseller' ? 'Select Reseller' : scope === 'user' ? 'Select User' : 'Select App'}</label>
                          <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                            {scope === 'reseller' && props.resellers.map((r) => <option key={r.id} value={r.id}>{r.companyName}</option>)}
                            {scope === 'user' && props.tenants.map((t) => <option key={t.id} value={t.id}>{t.slug}</option>)}
                            {scope === 'app' && props.apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                          </select>
                        </div>
                      )}

                      <div>
                        <label>Storage Destination</label>
                        <select value={storageId} onChange={(e) => setStorageId(e.target.value)}>
                          <option value="local">Local Server</option>
                          {storages.map((s) => <option key={s.id} value={s.id}>S3: {s.name} ({s.bucket})</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="form-actions"><button type="submit">+ RUN BACKUP</button></div>
                  </form>
                </div>
              </div>
            )}

            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">RESTORE BACKUP (IMPORT BACKUP FILE)</h3></div>
              <div className="panel-body">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setErr(null);
                    if (!restoreFile || !restoreTargetId) return;
                    await api('/api/backups/import-restore', {
                      method: 'POST',
                      body: JSON.stringify({
                        targetType: restoreTargetType,
                        targetId: restoreTargetId,
                        fileName: restoreFile.name,
                        archiveBase64: restoreFile.base64,
                      }),
                    });
                    setMsg(`Restored ${restoreTargetType} from ${restoreFile.name}`);
                    setRestoreFile(null);
                    await refresh();
                  }}
                >
                  <div className="grid-2">
                    <div>
                      <label>Restore Into</label>
                      <select value={restoreTargetType} onChange={(e) => setRestoreTargetType(e.target.value as 'app' | 'database')}>
                        <option value="app">Web Application</option>
                        <option value="database">Database</option>
                      </select>
                    </div>
                    <div>
                      <label>Target Application</label>
                      <select required value={restoreTargetId} onChange={(e) => setRestoreTargetId(e.target.value)}>
                        {props.apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label>Import Backup File (.tar.gz, .zip, .sql)</label>
                      <input
                        type="file"
                        required
                        accept=".tar.gz,.tgz,.zip,.sql,.gz"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const res = typeof reader.result === 'string' ? reader.result : '';
                            const base64 = res.includes(',') ? res.split(',')[1] : res;
                            setRestoreFile({ name: f.name, base64 });
                          };
                          reader.readAsDataURL(f);
                        }}
                      />
                    </div>
                  </div>
                  <div className="form-actions"><button type="submit"><i className="fa-solid fa-upload fa-fw" /> IMPORT &amp; RESTORE BACKUP</button></div>
                </form>
              </div>
            </div>
          </div>

          {props.isAdmin && (
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">BACKUP ARCHIVES</h3></div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>ARCHIVE</th><th>SCOPE</th><th>STATUS</th><th>VERIFIED</th><th>ACTION</th></tr></thead>
                  <tbody>
                    {backups.map((b) => (
                      <tr key={b.id}>
                        <td>{b.archivePath ?? b.id}</td>
                        <td><span className="tag">{b.scope.toUpperCase()}</span></td>
                        <td>{b.status}</td>
                        <td>{b.verified ? 'YES' : 'NO'}</td>
                        <td>
                          {b.verified && (
                            <button onClick={() => void api(`/api/backups/${b.id}/restore`, { method: 'POST' }).then(refresh)}>
                              RESTORE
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
        </>
      )}
    </>
  );
}
