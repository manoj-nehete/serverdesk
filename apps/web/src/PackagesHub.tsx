import React, { useEffect, useState } from 'react';

export type PackageTab = 'pkg-add' | 'pkg-delete' | 'pkg-edit' | 'pkg-features';

export interface HostingPackageItem {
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

export function PackagesHub(props: {
  tab: PackageTab;
  isAdmin: boolean;
  resellers: { id: string; companyName: string }[];
  tenants: { id: string; slug: string; ownerEmail?: string }[];
  onRefreshDashboard: () => Promise<void>;
}) {
  const [packages, setPackages] = useState<HostingPackageItem[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [addForm, setAddForm] = useState({
    name: '',
    targetRole: 'user' as 'user' | 'reseller',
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

  const [editId, setEditId] = useState('');
  const [editDraft, setEditDraft] = useState<HostingPackageItem | null>(null);

  const [assignPkgId, setAssignPkgId] = useState('');
  const [assignType, setAssignType] = useState<'user' | 'reseller'>('user');
  const [assignTargetId, setAssignTargetId] = useState('');

  const loadPackages = async () => {
    try {
      const list = await api<HostingPackageItem[]>('/api/packages');
      setPackages(list);
      if (list.length > 0 && !editId) {
        setEditId(list[0].id);
        setEditDraft(list[0]);
      }
      if (list.length > 0 && !assignPkgId) setAssignPkgId(list[0].id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load packages');
    }
  };

  useEffect(() => {
    void loadPackages();
  }, [props.tab]);

  useEffect(() => {
    const found = packages.find((p) => p.id === editId) ?? null;
    if (found) setEditDraft(found);
  }, [editId, packages]);

  useEffect(() => {
    if (!assignTargetId) {
      if (assignType === 'user' && props.tenants[0]?.id) setAssignTargetId(props.tenants[0].id);
      if (assignType === 'reseller' && props.resellers[0]?.id) setAssignTargetId(props.resellers[0].id);
    }
  }, [assignType, props.tenants, props.resellers]);

  return (
    <>
      {msg && (
        <div className="toast-bar" style={{ marginBottom: 14, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
          <span>{msg}</span>
          <button className="secondary" onClick={() => setMsg(null)}>DISMISS</button>
        </div>
      )}
      {err && <div className="error-banner" style={{ marginBottom: 14 }}>{err}</div>}

      {props.tab === 'pkg-delete' && (
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">DELETE A PACKAGE</h3></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>PACKAGE</th><th>TARGET</th><th>RAM / CPU</th><th>STORAGE</th><th>DOMAINS / APPS</th><th>DBS / EMAILS / HR</th><th>ACTION</th></tr>
              </thead>
              <tbody>
                {packages.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.name}</strong></td>
                    <td><span className="tag">{p.targetRole.toUpperCase()}</span></td>
                    <td>{p.ramMb} MB / {p.cpuMillicores}m</td>
                    <td>{Math.round(p.diskMb / 1024)} GB</td>
                    <td>{p.maxDomains} / {p.maxApps}</td>
                    <td>{p.maxDatabases} DB / {p.maxEmailAccounts} Mail / {p.maxHourlyEmails}/hr</td>
                    <td>
                      <button
                        className="danger"
                        onClick={async () => {
                          await api(`/api/packages/${p.id}`, { method: 'DELETE' });
                          setMsg(`Deleted package ${p.name}`);
                          await loadPackages();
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
      )}

      {props.tab === 'pkg-edit' && (
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">EDIT A PACKAGE</h3>
            <select value={editId} onChange={(e) => setEditId(e.target.value)} style={{ width: 220, marginBottom: 0 }}>
              {packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.targetRole})</option>)}
            </select>
          </div>
          <div className="panel-body">
            {!editDraft ? (
              <p style={{ color: 'var(--muted)' }}>Create a package first to edit its limits.</p>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api(`/api/packages/${editDraft.id}`, { method: 'PUT', body: JSON.stringify(editDraft) });
                  setMsg(`Updated package ${editDraft.name}`);
                  await loadPackages();
                }}
              >
                <div className="grid-2">
                  <div><label>Package Name</label><input required value={editDraft.name} onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })} /></div>
                  <div><label>RAM Limit (MB)</label><input type="number" value={editDraft.ramMb} onChange={(e) => setEditDraft({ ...editDraft, ramMb: Number(e.target.value) })} /></div>
                  <div><label>CPU (millicores)</label><input type="number" value={editDraft.cpuMillicores} onChange={(e) => setEditDraft({ ...editDraft, cpuMillicores: Number(e.target.value) })} /></div>
                  <div><label>Storage Quota (MB)</label><input type="number" value={editDraft.diskMb} onChange={(e) => setEditDraft({ ...editDraft, diskMb: Number(e.target.value) })} /></div>
                  <div><label>Bandwidth (GB)</label><input type="number" value={editDraft.bandwidthGb} onChange={(e) => setEditDraft({ ...editDraft, bandwidthGb: Number(e.target.value) })} /></div>
                  <div><label>Max Domains</label><input type="number" value={editDraft.maxDomains} onChange={(e) => setEditDraft({ ...editDraft, maxDomains: Number(e.target.value) })} /></div>
                  <div><label>Max Web Apps</label><input type="number" value={editDraft.maxApps} onChange={(e) => setEditDraft({ ...editDraft, maxApps: Number(e.target.value) })} /></div>
                  <div><label>Max Databases</label><input type="number" value={editDraft.maxDatabases} onChange={(e) => setEditDraft({ ...editDraft, maxDatabases: Number(e.target.value) })} /></div>
                  <div><label>Max Email Accounts</label><input type="number" value={editDraft.maxEmailAccounts} onChange={(e) => setEditDraft({ ...editDraft, maxEmailAccounts: Number(e.target.value) })} /></div>
                  <div><label>Max Hourly Emails</label><input type="number" value={editDraft.maxHourlyEmails} onChange={(e) => setEditDraft({ ...editDraft, maxHourlyEmails: Number(e.target.value) })} /></div>
                </div>
                <div className="form-actions"><button type="submit">SAVE PACKAGE CHANGES</button></div>
              </form>
            )}
          </div>
        </div>
      )}

      {props.tab === 'pkg-features' && (
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">FEATURE MANAGER // PER-PACKAGE CAPABILITIES</h3>
            <select value={editId} onChange={(e) => setEditId(e.target.value)} style={{ width: 220, marginBottom: 0 }}>
              {packages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="panel-body">
            {!editDraft ? (
              <p style={{ color: 'var(--muted)' }}>Create a package first to manage its feature list.</p>
            ) : (
              <>
                <div className="grid-2">
                  {ALL_FEATURES.map((f) => {
                    const checked = editDraft.features.includes(f.id);
                    return (
                      <label key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', border: '1px solid var(--border)', margin: 0, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          style={{ width: 'auto', margin: 0 }}
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...editDraft.features, f.id]
                              : editDraft.features.filter((x) => x !== f.id);
                            setEditDraft({ ...editDraft, features: next });
                          }}
                        />
                        <span>{f.label}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="form-actions" style={{ marginTop: 12 }}>
                  <button
                    onClick={async () => {
                      await api(`/api/packages/${editDraft.id}`, { method: 'PUT', body: JSON.stringify(editDraft) });
                      setMsg(`Saved Feature Manager list for ${editDraft.name}`);
                      await loadPackages();
                    }}
                  >
                    SAVE FEATURE LIST
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {props.tab === 'pkg-add' && (
        <>
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">ADD A PACKAGE (RESOURCE LIMITS)</h3></div>
            <div className="panel-body">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api('/api/packages', { method: 'POST', body: JSON.stringify(addForm) });
                  setAddForm({ ...addForm, name: '' });
                  setMsg('Created package');
                  await loadPackages();
                }}
              >
                <div className="grid-2">
                  <div><label>Package Name</label><input required placeholder="Business-4G" value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} /></div>
                  {props.isAdmin && (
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
                  {props.isAdmin && addForm.targetRole === 'reseller' && (
                    <div><label>Max Reseller Sub-Users</label><input type="number" value={addForm.maxResellerUsers} onChange={(e) => setAddForm({ ...addForm, maxResellerUsers: Number(e.target.value) })} /></div>
                  )}
                </div>
                <div className="form-actions"><button type="submit">+ ADD PACKAGE</button></div>
              </form>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">ASSIGN PACKAGE TO USER OR RESELLER</h3></div>
            <div className="panel-body">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!assignPkgId || !assignTargetId) return;
                  await api(`/api/packages/${assignPkgId}/assign`, {
                    method: 'POST',
                    body: JSON.stringify({ targetType: assignType, targetId: assignTargetId }),
                  });
                  setMsg(`Assigned package quotas to ${assignType}`);
                  await props.onRefreshDashboard();
                }}
              >
                <div className="grid-2">
                  <div>
                    <label>Package</label>
                    <select required value={assignPkgId} onChange={(e) => setAssignPkgId(e.target.value)}>
                      {packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.ramMb}MB / {Math.round(p.diskMb / 1024)}GB)</option>)}
                    </select>
                  </div>
                  {props.isAdmin && (
                    <div>
                      <label>Target Account Type</label>
                      <select
                        value={assignType}
                        onChange={(e) => {
                          const next = e.target.value as 'user' | 'reseller';
                          setAssignType(next);
                          setAssignTargetId(next === 'reseller' ? (props.resellers[0]?.id ?? '') : (props.tenants[0]?.id ?? ''));
                        }}
                      >
                        <option value="user">User / Customer</option>
                        <option value="reseller">Reseller</option>
                      </select>
                    </div>
                  )}
                  <div>
                    <label>{assignType === 'reseller' ? 'Select Reseller' : 'Select User'}</label>
                    <select required value={assignTargetId} onChange={(e) => setAssignTargetId(e.target.value)}>
                      {assignType === 'reseller'
                        ? props.resellers.map((r) => <option key={r.id} value={r.id}>{r.companyName}</option>)
                        : props.tenants.map((t) => <option key={t.id} value={t.id}>{t.slug} ({t.ownerEmail ?? '-'})</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-actions"><button type="submit">ASSIGN PACKAGE QUOTAS</button></div>
              </form>
            </div>
          </div>
        </>
      )}
    </>
  );
}
