import React, { useState } from 'react';

const DEMO_BROWSE_ITEMS = [
  { path: 'src/', type: 'dir' },
  { path: 'src/index.js', type: 'file' },
  { path: 'src/routes/health.js', type: 'file' },
  { path: 'public/', type: 'dir' },
  { path: 'public/robots.txt', type: 'file' },
  { path: 'package.json', type: 'file' },
  { path: '.env.production', type: 'file' },
];

export function DemoFileRestoration(props: {
  apps: { id: string; name: string }[];
  setToast: (m: string) => void;
}) {
  const [appId, setAppId] = useState(props.apps[0]?.id ?? '');
  const [mode, setMode] = useState<'path' | 'browse'>('path');
  const [targetPath, setTargetPath] = useState('');
  const [backups, setBackups] = useState<{ id: string; label: string; date: string; archive: string; size: string }[] | null>(null);

  const selectedApp = props.apps.find((a) => a.id === appId);

  const showBackups = () => {
    const clean = targetPath.trim().replace(/^\/+/, '');
    if (!clean) {
      props.setToast('Enter or select a valid file or directory path first.');
      return;
    }
    setBackups([
      {
        id: 'snap-today',
        label: 'Hourly Snapshot (Verified)',
        date: 'Dec 28, 2026 — 14:00 UTC',
        archive: `sd-${selectedApp?.name ?? 'app'}-hourly.tar.gz`,
        size: clean.endsWith('/') ? '1.4 MB (directory)' : '4.2 KB',
      },
      {
        id: 'snap-daily',
        label: 'Daily Automated Backup',
        date: 'Dec 27, 2026 — 02:00 UTC',
        archive: `sd-${selectedApp?.name ?? 'app'}-daily.tar.gz`,
        size: clean.endsWith('/') ? '1.4 MB (directory)' : '4.1 KB',
      },
      {
        id: 'snap-weekly',
        label: 'Weekly Offsite Backup (S3)',
        date: 'Dec 21, 2026 — 02:00 UTC',
        archive: `sd-${selectedApp?.name ?? 'app'}-weekly.tar.gz`,
        size: clean.endsWith('/') ? '1.2 MB (directory)' : '3.8 KB',
      },
    ]);
  };

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">FILE AND DIRECTORY RESTORATION</h3>
        </div>
        <div className="panel-body">
          <p style={{ color: 'var(--muted)', marginBottom: 14 }}>
            Use this interface to restore individual files and directories from their backups.
          </p>

          <div style={{ maxWidth: 360, marginBottom: 14 }}>
            <label>Application</label>
            <select
              value={appId}
              onChange={(e) => {
                setAppId(e.target.value);
                setBackups(null);
              }}
            >
              {props.apps.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>

          <div className="grid-2">
            {/* Left: Files and Directories */}
            <div className="panel" style={{ marginBottom: 0 }}>
              <div className="panel-header"><h3 className="panel-title">FILES AND DIRECTORIES</h3></div>
              <div className="panel-body">
                <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                  Enter a path or browse files and directories to restore backups.
                </p>

                <div style={{ display: 'flex', gap: 16, marginBottom: 12, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="restoreMode"
                      style={{ width: 'auto', margin: 0 }}
                      checked={mode === 'path'}
                      onChange={() => setMode('path')}
                    />
                    ENTER A PATH
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="restoreMode"
                      style={{ width: 'auto', margin: 0 }}
                      checked={mode === 'browse'}
                      onChange={() => setMode('browse')}
                    />
                    BROWSE FILES AND DIRECTORIES
                  </label>
                </div>

                {mode === 'path' ? (
                  <div style={{ display: 'flex', alignItems: 'stretch', marginBottom: 12 }}>
                    <span
                      style={{
                        padding: '7px 10px',
                        border: '1px solid var(--border)',
                        borderRight: 'none',
                        background: 'var(--surface-alt)',
                        color: 'var(--muted)',
                        fontSize: 12,
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                    >
                      /app/
                    </span>
                    <input
                      placeholder="Enter a valid path (e.g. src/index.js or public/)"
                      value={targetPath}
                      onChange={(e) => setTargetPath(e.target.value)}
                      style={{ marginBottom: 0, flex: 1 }}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      border: '1px solid var(--border)',
                      maxHeight: 190,
                      overflowY: 'auto',
                      marginBottom: 12,
                    }}
                  >
                    {DEMO_BROWSE_ITEMS.map((item) => (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => setTargetPath(item.path)}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '7px 10px',
                          background: targetPath === item.path ? 'var(--surface-alt)' : 'transparent',
                          color: 'var(--text)',
                          border: 'none',
                          borderBottom: '1px solid var(--border)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <i className={`fa-solid ${item.type === 'dir' ? 'fa-folder' : 'fa-file-code'} fa-fw`} />
                        <code>/app/{item.path}</code>
                      </button>
                    ))}
                  </div>
                )}

                <div className="form-actions">
                  <button type="button" className="btn" onClick={showBackups}>
                    <i className="fa-solid fa-clock-rotate-left fa-fw" /> SHOW BACKUPS
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      setTargetPath('');
                      setBackups(null);
                    }}
                  >
                    CLEAR BACKUPS
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Backups */}
            <div className="panel" style={{ marginBottom: 0 }}>
              <div className="panel-header"><h3 className="panel-title">BACKUPS</h3></div>
              <div className="panel-body">
                <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>
                  Click <em>Restore</em> to restore an item from its backup.
                </p>
                <div style={{ fontWeight: 600, marginBottom: 12 }}>
                  Name: <code>{targetPath ? `/app/${targetPath.replace(/^\/+/, '')}` : '—'}</code>
                </div>

                {!backups ? (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderLeft: '3px solid var(--text)',
                      background: 'var(--surface-alt)',
                      fontSize: 12,
                      color: 'var(--muted)',
                    }}
                  >
                    Click <strong>Show Backups</strong> to list backups in this section.
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr><th>SNAPSHOT</th><th>DATE</th><th>SIZE</th><th>ACTION</th></tr>
                      </thead>
                      <tbody>
                        {backups.map((b) => (
                          <tr key={b.id}>
                            <td>
                              <strong>{b.label}</strong>
                              <div style={{ fontSize: 10, color: 'var(--muted)' }}>{b.archive}</div>
                            </td>
                            <td>{b.date}</td>
                            <td>{b.size}</td>
                            <td>
                              <button
                                className="btn"
                                onClick={() =>
                                  props.setToast(
                                    `Restored /app/${targetPath.replace(/^\/+/, '')} from ${b.archive}`,
                                  )
                                }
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
    </div>
  );
}
