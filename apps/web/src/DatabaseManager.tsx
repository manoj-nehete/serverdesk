import React, { useEffect, useState } from 'react';

interface CustomerDb {
  id: string;
  tenantId: string;
  tenantSlug: string;
  dbName: string;
  dbUser: string;
  host: string;
  port: number;
  status: string;
}

interface TableSummary {
  name: string;
  approxRows: number;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export function DatabaseManager(props: {
  tenants: { id: string; name: string; slug: string }[];
  apps: { id: string; name: string }[];
}) {
  const [dbs, setDbs] = useState<CustomerDb[]>([]);
  const [selectedDbId, setSelectedDbId] = useState('');
  const [tables, setTables] = useState<TableSummary[]>([]);
  const [selectedTable, setSelectedTable] = useState('');
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [editingCell, setEditingCell] = useState<{ ctid: string; col: string; value: string } | null>(null);

  const [sql, setSql] = useState("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';");
  const [sqlResult, setSqlResult] = useState<{ columns: string[]; rows: Record<string, unknown>[]; rowCount: number; durationMs: number } | null>(null);
  const [form, setForm] = useState({ tenantId: props.tenants[0]?.id ?? '', dbName: '', dbUser: '', password: '' });
  const [attachAppId, setAttachAppId] = useState(props.apps[0]?.id ?? '');
  const [createdConnStr, setCreatedConnStr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDbs = async () => {
    try {
      const list = await api<CustomerDb[]>('/api/databases');
      setDbs(list);
      if (list.length > 0 && !selectedDbId) {
        setSelectedDbId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load databases');
    }
  };

  const loadTables = async (dbId: string) => {
    if (!dbId) return;
    setError(null);
    try {
      const list = await api<TableSummary[]>(`/api/databases/${dbId}/tables`);
      setTables(list);
      if (list.length > 0) {
        setSelectedTable(list[0].name);
      } else {
        setSelectedTable('');
        setColumns([]);
        setRows([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list tables');
    }
  };

  const loadRows = async (dbId: string, table: string) => {
    if (!dbId || !table) return;
    setError(null);
    try {
      const res = await api<{ columns: string[]; rows: Record<string, unknown>[] }>(
        `/api/databases/${dbId}/tables/${encodeURIComponent(table)}/rows`,
      );
      setColumns(res.columns);
      setRows(res.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rows');
    }
  };

  useEffect(() => {
    void loadDbs();
  }, []);

  useEffect(() => {
    if (selectedDbId) void loadTables(selectedDbId);
  }, [selectedDbId]);

  useEffect(() => {
    if (selectedDbId && selectedTable) void loadRows(selectedDbId, selectedTable);
  }, [selectedDbId, selectedTable]);

  const activeDb = dbs.find((d) => d.id === selectedDbId);

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      {msg && (
        <div className="toast-bar" style={{ marginBottom: 16, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
          <span>{msg}</span>
          <button className="btn secondary" onClick={() => setMsg(null)}>DISMISS</button>
        </div>
      )}

      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title"><i className="fa-solid fa-database fa-fw" /> SELF-HOSTED POSTGRESQL // CREATE DATABASE &amp; USER</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="tag ok">LOCALHOST:5432</span>
            <a
              href="/pgadmin/"
              target="_blank"
              rel="noreferrer"
              className="btn secondary"
              style={{ textDecoration: 'none' }}
            >
              <i className="fa-solid fa-up-right-from-square fa-fw" /> OPEN PGADMIN 4
            </a>
          </div>
        </div>
        <div className="panel-body">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              try {
                const res = await api<{ database: CustomerDb; connectionString: string }>('/api/databases', {
                  method: 'POST',
                  body: JSON.stringify(form),
                });
                setCreatedConnStr(res.connectionString);
                setForm({ ...form, dbName: '', dbUser: '', password: '' });
                setMsg(`Created database ${res.database.dbName}`);
                await loadDbs();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Database creation failed');
              }
            }}
          >
            <div className="grid-2">
              <div>
                <label>Tenant</label>
                <select required value={form.tenantId} onChange={(e) => setForm({ ...form, tenantId: e.target.value })}>
                  {props.tenants.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.slug})</option>)}
                </select>
              </div>
              <div><label>Database Name</label><input required placeholder="app_prod" value={form.dbName} onChange={(e) => setForm({ ...form, dbName: e.target.value })} /></div>
              <div><label>Database User</label><input required placeholder="app_user" value={form.dbUser} onChange={(e) => setForm({ ...form, dbUser: e.target.value })} /></div>
              <div><label>Password (min 12 chars)</label><input type="password" required minLength={12} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
            </div>
            <div className="form-actions"><button type="submit" className="btn"><i className="fa-solid fa-plus fa-fw" /> CREATE DATABASE &amp; USER</button></div>
          </form>

          {createdConnStr && (
            <div className="log-box" style={{ marginTop: 12 }}>
              SAVE CONNECTION STRING (SHOWN ONCE): {createdConnStr}
            </div>
          )}

          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table>
              <thead>
                <tr><th>DATABASE</th><th>USER</th><th>HOST</th><th>STATUS</th><th>ACTIONS</th></tr>
              </thead>
              <tbody>
                {dbs.map((d) => (
                  <tr key={d.id} style={{ background: d.id === selectedDbId ? 'var(--surface-alt)' : undefined }}>
                    <td><strong>{d.dbName}</strong></td>
                    <td><code>{d.dbUser}</code></td>
                    <td>{d.host}:{d.port}</td>
                    <td><span className="tag ok">{d.status}</span></td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button className="btn secondary" onClick={() => setSelectedDbId(d.id)}>
                        <i className="fa-solid fa-table fa-fw" /> BROWSE
                      </button>
                      {attachAppId && (
                        <button
                          className="btn secondary"
                          onClick={async () => {
                            await api(`/api/databases/${d.id}/attach`, {
                              method: 'POST',
                              body: JSON.stringify({ appId: attachAppId }),
                            });
                            setMsg(`Attached DATABASE_URL for ${d.dbName} to selected app`);
                          }}
                        >
                          <i className="fa-solid fa-link fa-fw" /> CONNECT TO APP
                        </button>
                      )}
                      <button
                        className="btn danger"
                        onClick={async () => {
                          await api(`/api/databases/${d.id}`, { method: 'DELETE' });
                          await loadDbs();
                        }}
                      >
                        DROP
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {props.apps.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
              <span style={{ fontSize: 10, color: 'var(--muted)' }}>TARGET APP FOR DATABASE_URL:</span>
              <select
                value={attachAppId}
                onChange={(e) => setAttachAppId(e.target.value)}
                style={{ width: 220, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
              >
                {props.apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          )}
        </div>
      </div>

      {selectedDbId && (
        <>
          <div className="grid-2" style={{ gridTemplateColumns: '240px 1fr', alignItems: 'start' }}>
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">TABLES // {activeDb?.dbName}</h3></div>
              <table>
                <tbody>
                  {tables.map((t) => (
                    <tr
                      key={t.name}
                      style={{ cursor: 'pointer', background: selectedTable === t.name ? 'var(--surface-alt)' : undefined }}
                      onClick={() => {
                        setSelectedTable(t.name);
                        setEditingCell(null);
                      }}
                    >
                      <td><i className="fa-solid fa-table-cells fa-fw" /> <strong>{t.name}</strong></td>
                      <td style={{ color: 'var(--muted)' }}>~{t.approxRows}</td>
                    </tr>
                  ))}
                  {tables.length === 0 && (
                    <tr><td style={{ color: 'var(--muted)' }}>No public tables</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="panel">
              <div className="panel-header">
                <h3 className="panel-title">LIVE DATA EDITOR // {selectedTable || 'SELECT TABLE'}</h3>
                <button className="btn secondary" onClick={() => selectedTable && void loadRows(selectedDbId, selectedTable)}>
                  <i className="fa-solid fa-rotate-right fa-fw" /> REFRESH
                </button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map((row, idx) => {
                      const ctid = String(row._ctid ?? idx);
                      return (
                        <tr key={ctid}>
                          {columns.map((col) => {
                            const isEditing = editingCell?.ctid === ctid && editingCell?.col === col;
                            return (
                              <td
                                key={col}
                                style={{ cursor: col === 'id' ? 'default' : 'pointer' }}
                                onClick={() => {
                                  if (col === 'id') return;
                                  setEditingCell({ ctid, col, value: String(row[col] ?? '') });
                                }}
                              >
                                {isEditing ? (
                                  <input
                                    autoFocus
                                    value={editingCell.value}
                                    onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
                                    onBlur={async () => {
                                      try {
                                        await api(`/api/databases/${selectedDbId}/tables/${encodeURIComponent(selectedTable)}/rows`, {
                                          method: 'PUT',
                                          body: JSON.stringify({ ctid, column: col, value: editingCell.value }),
                                        });
                                        setEditingCell(null);
                                        setMsg(`Updated ${selectedTable}.${col}`);
                                        await loadRows(selectedDbId, selectedTable);
                                      } catch (err) {
                                        setError(err instanceof Error ? err.message : 'Update failed');
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                      if (e.key === 'Escape') setEditingCell(null);
                                    }}
                                    style={{ margin: 0, padding: '2px 6px', fontSize: 12 }}
                                  />
                                ) : (
                                  String(row[col] ?? '')
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title"><i className="fa-solid fa-terminal fa-fw" /> SQL QUERY CONSOLE // {activeDb?.dbName}</h3>
              <button
                className="btn"
                onClick={async () => {
                  setError(null);
                  try {
                    const res = await api<typeof sqlResult>(`/api/databases/${selectedDbId}/sql`, {
                      method: 'POST',
                      body: JSON.stringify({ sql }),
                    });
                    setSqlResult(res);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'SQL error');
                  }
                }}
              >
                <i className="fa-solid fa-play fa-fw" /> RUN SQL QUERY
              </button>
            </div>
            <div className="panel-body">
              <textarea
                rows={4}
                value={sql}
                onChange={(e) => setSql(e.target.value)}
                style={{ fontFamily: 'inherit', fontSize: 12 }}
              />
              {sqlResult && (
                <>
                  <div style={{ fontSize: 11, color: 'var(--ok)', marginBottom: 8 }}>
                    [OK] {sqlResult.rowCount} row(s) in {sqlResult.durationMs} ms
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>{sqlResult.columns.map((c) => <th key={c}>{c}</th>)}</tr>
                      </thead>
                      <tbody>
                        {sqlResult.rows.map((r, i) => (
                          <tr key={i}>
                            {sqlResult.columns.map((c) => <td key={c}>{String(r[c] ?? '')}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
