import React, { useState } from 'react';

export type PackageSection = 'pkg-add' | 'pkg-delete' | 'pkg-edit' | 'pkg-features';

export interface DemoPackage {
  id: string;
  name: string;
  targetRole: 'user' | 'reseller';
  ramMb: number;
  cpuMillicores: number;
  diskMb: number;
  bandwidthGb: number;
  maxDomains: number;
  maxApps: number;
  maxDatabases: number;
  maxEmailAccounts: number;
  maxHourlyEmails: number;
  maxResellerUsers: number;
  features: string[];
}

const ALL_FEATURES = [
  { id: 'file_manager', label: 'File Manager (New Tab)' },
  { id: 'code_editor', label: 'Syntax-Checked Code Editor' },
  { id: 'databases', label: 'PostgreSQL / Multi-Engine DBs' },
  { id: 'roundcube_email', label: 'Roundcube Webmail & Mailboxes' },
  { id: 'ssl_tls', label: "Let's Encrypt SSL / HTTPS" },
  { id: 'one_click_services', label: 'One-Click Services & Compose' },
  { id: 'cron_jobs', label: 'Scheduled Cron Jobs' },
  { id: 'backups_restore', label: 'Backups & File Restoration' },
  { id: 'api_tokens', label: 'API Tokens & Webhooks' },
  { id: 'web_terminal', label: 'Web Terminal' },
];

export function DemoPackagesHub(props: {
  section: PackageSection;
  roleView: 'owner' | 'reseller' | 'customer';
  resellers: { id: string; company: string }[];
  users: { slug: string; email: string }[];
  setToast: (m: string) => void;
}) {
  const [packages, setPackages] = useState<DemoPackage[]>([
    {
      id: 'pkg-1',
      name: 'Starter-2G',
      targetRole: 'user',
      ramMb: 2048,
      cpuMillicores: 1000,
      diskMb: 20480,
      bandwidthGb: 500,
      maxDomains: 5,
      maxApps: 3,
      maxDatabases: 5,
      maxEmailAccounts: 10,
      maxHourlyEmails: 100,
      maxResellerUsers: 0,
      features: ['file_manager', 'code_editor', 'databases', 'roundcube_email', 'ssl_tls', 'backups_restore'],
    },
    {
      id: 'pkg-2',
      name: 'Pro-8G',
      targetRole: 'user',
      ramMb: 8192,
      cpuMillicores: 4000,
      diskMb: 102400,
      bandwidthGb: 2000,
      maxDomains: 25,
      maxApps: 15,
      maxDatabases: 25,
      maxEmailAccounts: 50,
      maxHourlyEmails: 500,
      maxResellerUsers: 0,
      features: ALL_FEATURES.map((f) => f.id),
    },
    {
      id: 'pkg-3',
      name: 'Agency-Reseller-20',
      targetRole: 'reseller',
      ramMb: 16384,
      cpuMillicores: 4000,
      diskMb: 256000,
      bandwidthGb: 5000,
      maxDomains: 100,
      maxApps: 50,
      maxDatabases: 50,
      maxEmailAccounts: 200,
      maxHourlyEmails: 1000,
      maxResellerUsers: 20,
      features: ALL_FEATURES.map((f) => f.id),
    },
  ]);

  const [addForm, setAddForm] = useState<Omit<DemoPackage, 'id'>>({
    name: '',
    targetRole: 'user',
    ramMb: 2048,
    cpuMillicores: 1000,
    diskMb: 20480,
    bandwidthGb: 500,
    maxDomains: 5,
    maxApps: 5,
    maxDatabases: 5,
    maxEmailAccounts: 10,
    maxHourlyEmails: 100,
    maxResellerUsers: 10,
    features: ['file_manager', 'code_editor', 'databases', 'roundcube_email', 'ssl_tls', 'backups_restore'],
  });

  const [editId, setEditId] = useState('pkg-1');
  const editingPkg = packages.find((p) => p.id === editId) ?? packages[0];

  const [assignPkgId, setAssignPkgId] = useState('pkg-1');
  const [assignType, setAssignType] = useState<'user' | 'reseller'>('user');
  const [assignTarget, setAssignTarget] = useState(props.users[0]?.slug ?? 'acme-corp');

  const visiblePackages = props.roleView === 'reseller' ? packages.filter((p) => p.targetRole === 'user') : packages;

  if (props.section === 'pkg-delete') {
    return (
      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">DELETE A PACKAGE</h3></div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>PACKAGE</th><th>TARGET</th><th>RAM / CPU</th><th>STORAGE</th><th>DOMAINS / APPS</th><th>DBS / EMAILS / HR</th><th>ACTION</th></tr>
            </thead>
            <tbody>
              {visiblePackages.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong></td>
                  <td><span className="tag">{p.targetRole.toUpperCase()}</span></td>
                  <td>{p.ramMb} MB / {p.cpuMillicores}m</td>
                  <td>{Math.round(p.diskMb / 1024)} GB</td>
                  <td>{p.maxDomains} / {p.maxApps}</td>
                  <td>{p.maxDatabases} DB / {p.maxEmailAccounts} Mail / {p.maxHourlyEmails}/hr</td>
                  <td>
                    <button
                      className="btn danger"
                      onClick={() => {
                        setPackages((prev) => prev.filter((x) => x.id !== p.id));
                        props.setToast(`Deleted package ${p.name}`);
                      }}
                    >
                      DELETE
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (props.section === 'pkg-edit' && editingPkg) {
    return (
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">EDIT A PACKAGE</h3>
          <select value={editingPkg.id} onChange={(e) => setEditId(e.target.value)} style={{ width: 220, marginBottom: 0 }}>
            {visiblePackages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.targetRole})</option>)}
          </select>
        </div>
        <div className="panel-body">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              props.setToast(`Updated resource limits for package ${editingPkg.name}`);
            }}
          >
            <div className="grid-2">
              <div><label>Package Name</label><input required value={editingPkg.name} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, name: e.target.value } : x)))} /></div>
              <div><label>RAM Limit (MB)</label><input type="number" value={editingPkg.ramMb} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, ramMb: Number(e.target.value) } : x)))} /></div>
              <div><label>CPU (millicores)</label><input type="number" value={editingPkg.cpuMillicores} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, cpuMillicores: Number(e.target.value) } : x)))} /></div>
              <div><label>Storage Quota (MB)</label><input type="number" value={editingPkg.diskMb} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, diskMb: Number(e.target.value) } : x)))} /></div>
              <div><label>Monthly Bandwidth (GB)</label><input type="number" value={editingPkg.bandwidthGb} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, bandwidthGb: Number(e.target.value) } : x)))} /></div>
              <div><label>Max Domains</label><input type="number" value={editingPkg.maxDomains} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, maxDomains: Number(e.target.value) } : x)))} /></div>
              <div><label>Max Web Apps</label><input type="number" value={editingPkg.maxApps} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, maxApps: Number(e.target.value) } : x)))} /></div>
              <div><label>Max Databases</label><input type="number" value={editingPkg.maxDatabases} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, maxDatabases: Number(e.target.value) } : x)))} /></div>
              <div><label>Max Email Accounts</label><input type="number" value={editingPkg.maxEmailAccounts} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, maxEmailAccounts: Number(e.target.value) } : x)))} /></div>
              <div><label>Max Hourly Emails</label><input type="number" value={editingPkg.maxHourlyEmails} onChange={(e) => setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, maxHourlyEmails: Number(e.target.value) } : x)))} /></div>
            </div>
            <div className="form-actions"><button type="submit" className="btn">SAVE PACKAGE CHANGES</button></div>
          </form>
        </div>
      </div>
    );
  }

  if (props.section === 'pkg-features' && editingPkg) {
    return (
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">FEATURE MANAGER // PER-PACKAGE CAPABILITIES</h3>
          <select value={editingPkg.id} onChange={(e) => setEditId(e.target.value)} style={{ width: 220, marginBottom: 0 }}>
            {visiblePackages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="panel-body">
          <div className="grid-2">
            {ALL_FEATURES.map((f) => {
              const checked = editingPkg.features.includes(f.id);
              return (
                <label key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', border: '1px solid var(--border)', margin: 0, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    style={{ width: 'auto', margin: 0 }}
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...editingPkg.features, f.id]
                        : editingPkg.features.filter((x) => x !== f.id);
                      setPackages((prev) => prev.map((x) => (x.id === editingPkg.id ? { ...x, features: next } : x)));
                    }}
                  />
                  <span>{f.label}</span>
                </label>
              );
            })}
          </div>
          <div className="form-actions" style={{ marginTop: 12 }}>
            <button className="btn" onClick={() => props.setToast(`Saved Feature Manager list for ${editingPkg.name}`)}>SAVE FEATURE LIST</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">ADD A PACKAGE (RESOURCE LIMITS)</h3></div>
        <div className="panel-body">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const created: DemoPackage = { id: `pkg-${Date.now()}`, ...addForm };
              setPackages((p) => [created, ...p]);
              setAddForm({ ...addForm, name: '' });
              props.setToast(`Created package "${created.name}"`);
            }}
          >
            <div className="grid-2">
              <div><label>Package Name</label><input required placeholder="Business-4G" value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} /></div>
              {props.roleView === 'owner' && (
                <div>
                  <label>Package Type</label>
                  <select value={addForm.targetRole} onChange={(e) => setAddForm({ ...addForm, targetRole: e.target.value as 'user' | 'reseller' })}>
                    <option value="user">User / Customer Package</option>
                    <option value="reseller">Reseller Package</option>
                  </select>
                </div>
              )}
              <div><label>RAM Limit (MB)</label><input type="number" required value={addForm.ramMb} onChange={(e) => setAddForm({ ...addForm, ramMb: Number(e.target.value) })} /></div>
              <div><label>CPU Limit (millicores)</label><input type="number" required value={addForm.cpuMillicores} onChange={(e) => setAddForm({ ...addForm, cpuMillicores: Number(e.target.value) })} /></div>
              <div><label>Storage / Disk Quota (MB)</label><input type="number" required value={addForm.diskMb} onChange={(e) => setAddForm({ ...addForm, diskMb: Number(e.target.value) })} /></div>
              <div><label>Monthly Bandwidth (GB)</label><input type="number" required value={addForm.bandwidthGb} onChange={(e) => setAddForm({ ...addForm, bandwidthGb: Number(e.target.value) })} /></div>
              <div><label>Max Domains</label><input type="number" required value={addForm.maxDomains} onChange={(e) => setAddForm({ ...addForm, maxDomains: Number(e.target.value) })} /></div>
              <div><label>Max Web Apps</label><input type="number" required value={addForm.maxApps} onChange={(e) => setAddForm({ ...addForm, maxApps: Number(e.target.value) })} /></div>
              <div><label>Max Databases</label><input type="number" required value={addForm.maxDatabases} onChange={(e) => setAddForm({ ...addForm, maxDatabases: Number(e.target.value) })} /></div>
              <div><label>Max Email Accounts</label><input type="number" required value={addForm.maxEmailAccounts} onChange={(e) => setAddForm({ ...addForm, maxEmailAccounts: Number(e.target.value) })} /></div>
              <div><label>Max Hourly Email Limit</label><input type="number" required value={addForm.maxHourlyEmails} onChange={(e) => setAddForm({ ...addForm, maxHourlyEmails: Number(e.target.value) })} /></div>
              {props.roleView === 'owner' && addForm.targetRole === 'reseller' && (
                <div><label>Max Reseller Sub-Users</label><input type="number" value={addForm.maxResellerUsers} onChange={(e) => setAddForm({ ...addForm, maxResellerUsers: Number(e.target.value) })} /></div>
              )}
            </div>
            <div className="form-actions"><button type="submit" className="btn">+ ADD PACKAGE</button></div>
          </form>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">ASSIGN PACKAGE TO USER OR RESELLER</h3></div>
        <div className="panel-body">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const pkg = packages.find((p) => p.id === assignPkgId);
              props.setToast(`Assigned package "${pkg?.name}" to ${assignType}: ${assignTarget}`);
            }}
          >
            <div className="grid-2">
              <div>
                <label>Package</label>
                <select value={assignPkgId} onChange={(e) => setAssignPkgId(e.target.value)}>
                  {visiblePackages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.ramMb}MB / {Math.round(p.diskMb / 1024)}GB)</option>)}
                </select>
              </div>
              {props.roleView === 'owner' && (
                <div>
                  <label>Target Account Type</label>
                  <select
                    value={assignType}
                    onChange={(e) => {
                      const next = e.target.value as 'user' | 'reseller';
                      setAssignType(next);
                      setAssignTarget(next === 'reseller' ? (props.resellers[0]?.company ?? '') : (props.users[0]?.slug ?? ''));
                    }}
                  >
                    <option value="user">User / Customer</option>
                    <option value="reseller">Reseller</option>
                  </select>
                </div>
              )}
              <div>
                <label>{assignType === 'reseller' ? 'Select Reseller' : 'Select User'}</label>
                <select value={assignTarget} onChange={(e) => setAssignTarget(e.target.value)}>
                  {assignType === 'reseller'
                    ? props.resellers.map((r) => <option key={r.id} value={r.company}>{r.company}</option>)
                    : props.users.map((u) => <option key={u.slug} value={u.slug}>{u.slug} ({u.email})</option>)}
                </select>
              </div>
            </div>
            <div className="form-actions"><button type="submit" className="btn">ASSIGN PACKAGE QUOTAS</button></div>
          </form>
        </div>
      </div>
    </>
  );
}
