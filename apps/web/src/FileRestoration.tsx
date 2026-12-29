import React, { useEffect, useState } from 'react';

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

export function FileRestoration(props: { apps: { id: string; name: string }[] }) {
  const [appId, setAppId] = useState(props.apps[0]?.id ?? '');
  const [mode, setMode] = useState<'path' | 'browse'>('path');
  const [targetPath, setTargetPath] = useState('');
  const [browseEntries, setBrowseEntries] = useState<{ name: string; type: 'dir' | 'file' }[]>([]);
  const [snapshots, setSnapshots] = useState<{ id: string; label: string; createdAt: string; archive: string; size: string }[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!appId && props.apps[0]?.id) setAppId(props.apps[0].id);
  }, [props.apps, appId]);

  useEffect(() => {
    if (mode === 'browse' && appId) {
      void api<{ entries: { name: string; type: 'dir' | 'file' }[] }>(`/api/apps/${appId}/files?path=`)
        .then((res) => setBrowseEntries(res.entries))
        .catch(() => setBrowseEntries([]));
    }
  }, [mode, appId]);

  const showBackups = async () => {
    setErr(null);
    setMsg(null);
    if (!appId || !targetPath.trim()) {
      setErr('Select an app and enter or select a valid file/directory path.');
      return;
    }
    try {
      const res = await api<{ snapshots: { id: string; label: string; createdAt: string; archive: string; size: string }[] }>(
        `/api/apps/${appId}/file-backups?path=${encodeURIComponent(targetPath.trim())}`,
      );
      setSnapshots(res.snapshots);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load backups');
    }
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h3 className="panel-title">FILE AND DIRECTORY RESTORATION</h3>
      </div>
      <div className="panel-body">
        <p style={{ color: 'var(--muted)', marginBottom: 14 }}>
          Use this interface to restore individual files and directories from their backups.
        </p>

        {msg && (
          <div className="toast-bar" style={{ marginBottom: 12, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
            <span>{msg}</span>
            <button className="secondary" onClick={() => setMsg(null)}>DISMISS</button>
          </div>
        )}
        {err && <div className="error-banner" style={{ marginBottom: 12 }}>{err}</div>}

        <div style={{ maxWidth: 360, marginBottom: 14 }}>
          <label>Application</label>
          <select
            value={appId}
            onChange={(e) => {
              setAppId(e.target.value);
              setSnapshots(null);
            }}
          >
            {props.apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>

        <div className="grid-2">
          <div className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-header"><h3 className="panel-title">FILES AND DIRECTORIES</h3></div>
            <div className="panel-body">
              <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                Enter a path or browse files and directories to restore backups.
              </p>

              <div style={{ display: 'flex', gap: 16, marginBottom: 12, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer' }}>
                  <input type="radio" name="restoreModeMain" style={{ width: 'auto', margin: 0 }} checked={mode === 'path'} onChange={() => setMode('path')} />
                  ENTER A PATH
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer' }}>
                  <input type="radio" name="restoreModeMain" style={{ width: 'auto', margin: 0 }} checked={mode === 'browse'} onChange={() => setMode('browse')} />
                  BROWSE FILES AND DIRECTORIES
                </label>
              </div>

              {mode === 'path' ? (
                <div style={{ display: 'flex', alignItems: 'stretch', marginBottom: 12 }}>
                  <span style={{ padding: '7px 10px', border: '1px solid var(--border)', borderRight: 'none', background: 'var(--surface-alt)', color: 'var(--muted)', fontSize: 12, display: 'inline-flex', alignItems: 'center' }}>
                    /app/
                  </span>
                  <input
                    placeholder="Enter a valid path..."
                    value={targetPath}
                    onChange={(e) => setTargetPath(e.target.value)}
                    style={{ marginBottom: 0, flex: 1 }}
                  />
                </div>
              ) : (
                <div style={{ border: '1px solid var(--border)', maxHeight: 190, overflowY: 'auto', marginBottom: 12 }}>
                  {browseEntries.map((item) => {
                    const p = item.type === 'dir' ? `${item.name}/` : item.name;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setTargetPath(p)}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '7px 10px',
                          background: targetPath === p ? 'var(--surface-alt)' : 'transparent',
                          color: 'var(--text)',
                          border: 'none',
                          borderBottom: '1px solid var(--border)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <i className={`fa-solid ${item.type === 'dir' ? 'fa-folder' : 'fa-file-code'} fa-fw`} />
                        <code>/app/{p}</code>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="form-actions">
                <button type="button" onClick={() => void showBackups()}>
                  <i className="fa-solid fa-clock-rotate-left fa-fw" /> SHOW BACKUPS
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setTargetPath('');
                    setSnapshots(null);
                  }}
                >
                  CLEAR BACKUPS
                </button>
              </div>
            </div>
          </div>

          <div className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-header"><h3 className="panel-title">BACKUPS</h3></div>
            <div className="panel-body">
              <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>
                Click <em>Restore</em> to restore an item from its backup.
              </p>
              <div style={{ fontWeight: 600, marginBottom: 12 }}>
                Name: <code>{targetPath ? `/app/${targetPath.replace(/^\/+/, '')}` : '—'}</code>
              </div>

              {!snapshots ? (
                <div style={{ padding: '12px 14px', borderLeft: '3px solid var(--text)', background: 'var(--surface-alt)', fontSize: 12, color: 'var(--muted)' }}>
                  Click <strong>Show Backups</strong> to list backups in this section.
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>SNAPSHOT</th><th>DATE</th><th>SIZE</th><th>ACTION</th></tr></thead>
                    <tbody>
                      {snapshots.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <strong>{s.label}</strong>
                            <div style={{ fontSize: 10, color: 'var(--muted)' }}>{s.archive}</div>
                          </td>
                          <td>{new Date(s.createdAt).toLocaleString()}</td>
                          <td>{s.size}</td>
                          <td>
                            <button
                              onClick={async () => {
                                await api(`/api/apps/${appId}/file-restore`, {
                                  method: 'POST',
                                  body: JSON.stringify({ path: targetPath, snapshotId: s.id }),
                                });
                                setMsg(`Restored /app/${targetPath.replace(/^\/+/, '')} from ${s.archive}`);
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
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
