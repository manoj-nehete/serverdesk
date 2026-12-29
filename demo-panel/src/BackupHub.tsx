import React, { useState } from 'react';

export type BackupSection = 'backups' | 'backup-s3' | 'backup-audit';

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

export function DemoBackupHub(props: {
  section: BackupSection;
  resellers: { id: string; company: string }[];
  users: { slug: string; email: string }[];
  apps: { id: string; name: string }[];
  setToast: (m: string) => void;
}) {
  const [scope, setScope] = useState<'root' | 'reseller' | 'user' | 'app' | 'database'>('app');
  const [targetId, setTargetId] = useState(props.apps[0]?.name ?? 'acme-storefront');
  const [storageDest, setStorageDest] = useState('hetzner-eu-backups');

  const [restoreTargetType, setRestoreTargetType] = useState<'app' | 'database'>('app');
  const [restoreTarget, setRestoreTarget] = useState(props.apps[0]?.name ?? 'acme-storefront');
  const [restoreFileName, setRestoreFileName] = useState('');

  const [backups, setBackups] = useState([
    { id: 'b-1', archive: 'sd-root-panel-20261228.tar.gz', scope: 'ROOT (FULL PANEL)', target: 'panel.serverdesk.io', dest: 'hetzner-eu-backups', size: '184 MB', status: 'VERIFIED' },
    { id: 'b-2', archive: 'sd-app-acme-storefront.tar.gz', scope: 'APP', target: 'acme-storefront', dest: 'cloudflare-r2-archive', size: '42 MB', status: 'VERIFIED' },
    { id: 'b-3', archive: 'sd-db-acme_prod.sql.gz', scope: 'DATABASE', target: 'acme_prod (PostgreSQL)', dest: 'Local Server', size: '18 MB', status: 'VERIFIED' },
  ]);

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

  const [auditEntries, setAuditEntries] = useState([
    { id: 'ba-1', time: '2026-12-28 14:00', actor: 'root', action: 'backup.verified', target: 'ROOT // panel.serverdesk.io', detail: 'Checksum SHA256 OK -> hetzner-eu-backups' },
    { id: 'ba-2', time: '2026-12-28 12:30', actor: 'root', action: 'backup.import_restored', target: 'APP // acme-storefront', detail: 'Imported acme-release-backup.tar.gz' },
    { id: 'ba-3', time: '2026-12-28 02:00', actor: 'scheduler', action: 'backup.completed', target: 'DATABASE // acme_prod', detail: 'pg_dump verified (18 MB)' },
  ]);

  if (props.section === 'backup-s3') {
    return (
      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">BACKUP S3 // MULTI-CLOUD OBJECT STORAGE (BUDGET TO ENTERPRISE)</h3></div>
        <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setStorages((p) => [{ id: `s3-${Date.now()}`, name: s3Form.name, provider: s3Form.provider, endpoint: s3Form.endpoint, bucket: s3Form.bucket, status: 'REACHABLE' }, ...p]);
              setAuditEntries((a) => [{ id: `ba-${Date.now()}`, time: 'Just now', actor: 'root', action: 'backup.s3_connected', target: s3Form.name, detail: `${S3_PRESETS[s3Form.provider].label} (${s3Form.bucket})` }, ...a]);
              setS3Form({ ...s3Form, name: '', bucket: '', accessKey: '', secretKey: '' });
              props.setToast(`Connected Backup S3 storage ${s3Form.name}`);
            }}
          >
            <div className="grid-2">
              <div>
                <label>Provider Preset (Budget → Enterprise)</label>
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
              <div><label>Storage Label</label><input required placeholder="contabo-eu-backups" value={s3Form.name} onChange={(e) => setS3Form({ ...s3Form, name: e.target.value })} /></div>
              <div><label>S3 Endpoint URL</label><input required value={s3Form.endpoint} onChange={(e) => setS3Form({ ...s3Form, endpoint: e.target.value })} /></div>
              <div><label>Region</label><input required value={s3Form.region} onChange={(e) => setS3Form({ ...s3Form, region: e.target.value })} /></div>
              <div><label>Bucket Name</label><input required placeholder="serverdesk-backups" value={s3Form.bucket} onChange={(e) => setS3Form({ ...s3Form, bucket: e.target.value })} /></div>
              <div><label>Access Key</label><input required value={s3Form.accessKey} onChange={(e) => setS3Form({ ...s3Form, accessKey: e.target.value })} /></div>
              <div><label>Secret Key</label><input type="password" required value={s3Form.secretKey} onChange={(e) => setS3Form({ ...s3Form, secretKey: e.target.value })} /></div>
            </div>
            <div className="form-actions"><button type="submit" className="btn"><i className="fa-solid fa-cloud-arrow-up fa-fw" /> CONNECT &amp; VERIFY BACKUP S3</button></div>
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
    );
  }

  if (props.section === 'backup-audit') {
    return (
      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">BACKUP AUDIT LOG (SNAPSHOTS, S3 SYNCS &amp; RESTORES)</h3></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>TIMESTAMP</th><th>ACTOR</th><th>ACTION</th><th>TARGET</th><th>DETAILS</th></tr></thead>
            <tbody>
              {auditEntries.map((a) => (
                <tr key={a.id}>
                  <td>{a.time}</td>
                  <td><code>{a.actor}</code></td>
                  <td><span className="tag ok">{a.action}</span></td>
                  <td>{a.target}</td>
                  <td>{a.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="grid-2">
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">CREATE SELECTABLE BACKUP</h3></div>
          <div className="panel-body">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const id = Math.random().toString(16).slice(2, 7);
                const resolvedTarget = scope === 'root' ? 'panel.serverdesk.io' : targetId;
                const archive = `sd-${scope}-${resolvedTarget.replace(/[^a-z0-9]/gi, '-')}-${id}.tar.gz`;
                setBackups((p) => [
                  { id: `b-${Date.now()}`, archive, scope: scope.toUpperCase(), target: resolvedTarget, dest: storageDest, size: '38 MB', status: 'VERIFIED' },
                  ...p,
                ]);
                setAuditEntries((a) => [
                  { id: `ba-${Date.now()}`, time: 'Just now', actor: 'root', action: 'backup.created', target: `${scope.toUpperCase()} // ${resolvedTarget}`, detail: `${archive} -> ${storageDest}` },
                  ...a,
                ]);
                props.setToast(`Created & verified ${scope} backup for ${resolvedTarget}`);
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
                      if (next === 'reseller') setTargetId(props.resellers[0]?.company ?? 'Cloud9 Agency');
                      else if (next === 'user') setTargetId(props.users[0]?.slug ?? 'acme-corp');
                      else if (next === 'app') setTargetId(props.apps[0]?.name ?? 'acme-storefront');
                      else if (next === 'database') setTargetId('acme_prod (PostgreSQL)');
                      else setTargetId('panel.serverdesk.io');
                    }}
                  >
                    <option value="root">Root (Full Server / Panel)</option>
                    <option value="reseller">Reseller (Account + Users)</option>
                    <option value="user">User / Tenant Account</option>
                    <option value="app">Particular User App</option>
                    <option value="database">Just Database</option>
                  </select>
                </div>

                {scope !== 'root' && (
                  <div>
                    <label>
                      {scope === 'reseller' ? 'Select Reseller' : scope === 'user' ? 'Select User' : scope === 'app' ? 'Select Web App' : 'Select Database'}
                    </label>
                    <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                      {scope === 'reseller' && props.resellers.map((r) => <option key={r.id} value={r.company}>{r.company}</option>)}
                      {scope === 'user' && props.users.map((u) => <option key={u.slug} value={u.slug}>{u.slug} ({u.email})</option>)}
                      {scope === 'app' && props.apps.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                      {scope === 'database' && (
                        <>
                          <option value="acme_prod (PostgreSQL)">acme_prod (PostgreSQL)</option>
                          <option value="northstar_docs (PostgreSQL)">northstar_docs (PostgreSQL)</option>
                          <option value="acme-redis-cache (Redis)">acme-redis-cache (Redis)</option>
                        </>
                      )}
                    </select>
                  </div>
                )}

                <div>
                  <label>Storage Destination</label>
                  <select value={storageDest} onChange={(e) => setStorageDest(e.target.value)}>
                    <option value="Local Server">Local Server (/var/lib/serverdesk/backups)</option>
                    {storages.map((s) => <option key={s.id} value={s.name}>S3: {s.name} ({s.bucket})</option>)}
                  </select>
                </div>
              </div>
              <div className="form-actions">
                <button type="submit" className="btn"><i className="fa-solid fa-box-archive fa-fw" /> RUN BACKUP NOW</button>
              </div>
            </form>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">RESTORE BACKUP (IMPORT BACKUP FILE)</h3></div>
          <div className="panel-body">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAuditEntries((a) => [
                  { id: `ba-${Date.now()}`, time: 'Just now', actor: 'root', action: 'backup.import_restored', target: `${restoreTargetType.toUpperCase()} // ${restoreTarget}`, detail: `Imported ${restoreFileName}` },
                  ...a,
                ]);
                props.setToast(`Restored ${restoreTarget} from imported backup ${restoreFileName}`);
                setRestoreFileName('');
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
                  <label>{restoreTargetType === 'app' ? 'Target Web App' : 'Target Database'}</label>
                  <select value={restoreTarget} onChange={(e) => setRestoreTarget(e.target.value)}>
                    {restoreTargetType === 'app'
                      ? props.apps.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)
                      : <option value="acme_prod">acme_prod (PostgreSQL)</option>}
                  </select>
                </div>
                <div>
                  <label>Import Backup File (.tar.gz, .zip, .sql)</label>
                  <input
                    type="file"
                    required
                    accept=".tar.gz,.tgz,.zip,.sql,.gz"
                    onChange={(e) => setRestoreFileName(e.target.files?.[0]?.name ?? '')}
                  />
                </div>
              </div>
              <div className="form-actions">
                <button type="submit" className="btn"><i className="fa-solid fa-upload fa-fw" /> IMPORT &amp; RESTORE BACKUP</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">BACKUP ARCHIVES</h3></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>ARCHIVE</th><th>SCOPE</th><th>TARGET</th><th>DESTINATION</th><th>SIZE</th><th>STATUS</th><th>ACTION</th></tr></thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.id}>
                  <td><code>{b.archive}</code></td>
                  <td><span className="tag">{b.scope}</span></td>
                  <td>{b.target}</td>
                  <td>{b.dest}</td>
                  <td>{b.size}</td>
                  <td><span className="tag ok">{b.status}</span></td>
                  <td>
                    <button
                      className="btn secondary"
                      onClick={() => {
                        setAuditEntries((a) => [
                          { id: `ba-${Date.now()}`, time: 'Just now', actor: 'root', action: 'backup.restored', target: b.target, detail: `Restored ${b.archive}` },
                          ...a,
                        ]);
                        props.setToast(`Restored ${b.target} from ${b.archive}`);
                      }}
                    >
                      <i className="fa-solid fa-rotate-left fa-fw" /> RESTORE
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
