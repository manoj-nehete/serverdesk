import React, { useState } from 'react';

interface DemoDb {
  id: string;
  dbName: string;
  dbUser: string;
  tenant: string;
  connectedApp: string | null;
  sizeMb: number;
}

interface DemoTable {
  name: string;
  columns: string[];
  rows: Record<string, string | number>[];
}

const INITIAL_DBS: DemoDb[] = [
  { id: 'db-1', dbName: 'acme_store_prod', dbUser: 'acme_app', tenant: 'acme-corp', connectedApp: 'acme-api', sizeMb: 48 },
  { id: 'db-2', dbName: 'northstar_analytics', dbUser: 'ns_reader', tenant: 'northstar', connectedApp: null, sizeMb: 12 },
];

const INITIAL_TABLES: DemoTable[] = [
  {
    name: 'users',
    columns: ['id', 'email', 'role', 'status'],
    rows: [
      { id: 1, email: 'alice@acme.com', role: 'admin', status: 'active' },
      { id: 2, email: 'bob@acme.com', role: 'member', status: 'active' },
      { id: 3, email: 'carol@acme.com', role: 'member', status: 'suspended' },
    ],
  },
  {
    name: 'orders',
    columns: ['id', 'user_id', 'total_usd', 'state'],
    rows: [
      { id: 101, user_id: 1, total_usd: '149.00', state: 'paid' },
      { id: 102, user_id: 2, total_usd: '49.00', state: 'pending' },
    ],
  },
];

export function DatabaseManager(props: { apps: { id: string; name: string }[] }) {
  const [dbs, setDbs] = useState<DemoDb[]>(INITIAL_DBS);
  const [selectedDbId, setSelectedDbId] = useState<string>(INITIAL_DBS[0].id);
  const [tables, setTables] = useState<DemoTable[]>(INITIAL_TABLES);
  const [selectedTable, setSelectedTable] = useState<string>('users');
  const [editingCell, setEditingCell] = useState<{ rowIdx: number; col: string; value: string } | null>(null);
  const [sql, setSql] = useState('SELECT id, email, role, status FROM users LIMIT 20;');
  const [sqlResult, setSqlResult] = useState<{ columns: string[]; rows: Record<string, unknown>[]; durationMs: number } | null>(null);
  const [form, setForm] = useState({ dbName: '', dbUser: '', password: '' });
  const [attachApp, setAttachApp] = useState(props.apps[0]?.name ?? 'acme-api');
  const [toast, setToast] = useState<string | null>(null);

  const activeDb = dbs.find((d) => d.id === selectedDbId) ?? dbs[0];
  const activeTable = tables.find((t) => t.name === selectedTable) ?? tables[0];

  const runDemoSql = () => {
    const start = performance.now();
    const targetTable = tables.find((t) => sql.toLowerCase().includes(t.name)) ?? activeTable;
    setSqlResult({
      columns: targetTable.columns,
      rows: targetTable.rows,
      durationMs: Number((performance.now() - start + 2.4).toFixed(2)),
    });
  };

  return (
    <>
      {toast && (
        <div className="toast-bar" style={{ marginBottom: 16, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
          <span>{toast}</span>
          <button className="btn secondary" onClick={() => setToast(null)}>DISMISS</button>
        </div>
      )}

      {/* Create PostgreSQL Database & User */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title"><i className="fa-solid fa-database fa-fw" /> SELF-HOSTED POSTGRESQL // CREATE DATABASE &amp; USER</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="tag ok">PG 16 LOCALHOST:5432</span>
            <button
              type="button"
              className="btn secondary"
              onClick={() => setToast('Opens self-hosted pgAdmin 4 GUI at /pgadmin/ in a new tab')}
            >
              <i className="fa-solid fa-up-right-from-square fa-fw" /> OPEN PGADMIN 4
            </button>
          </div>
        </div>
        <div className="panel-body">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const newDb: DemoDb = {
                id: `db-${Date.now()}`,
                dbName: form.dbName,
                dbUser: form.dbUser,
                tenant: 'acme-corp',
                connectedApp: null,
                sizeMb: 8,
              };
              setDbs((prev) => [newDb, ...prev]);
              setSelectedDbId(newDb.id);
              setForm({ dbName: '', dbUser: '', password: '' });
              setToast(`Created PostgreSQL database "${newDb.dbName}" & user "${newDb.dbUser}"`);
            }}
          >
            <div className="grid-2">
              <div><label>Database Name</label><input required placeholder="my_app_db" value={form.dbName} onChange={(e) => setForm({ ...form, dbName: e.target.value })} /></div>
              <div><label>Database User</label><input required placeholder="my_app_user" value={form.dbUser} onChange={(e) => setForm({ ...form, dbUser: e.target.value })} /></div>
              <div><label>Password (min 12 chars)</label><input type="password" required minLength={12} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
            </div>
            <div className="form-actions">
              <button type="submit" className="btn"><i className="fa-solid fa-plus fa-fw" /> CREATE DATABASE &amp; USER</button>
            </div>
          </form>

          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table>
              <thead>
                <tr><th>DATABASE</th><th>USER</th><th>CONNECTION STRING</th><th>CONNECTED APP</th><th>ACTIONS</th></tr>
              </thead>
              <tbody>
                {dbs.map((d) => (
                  <tr key={d.id} style={{ background: d.id === selectedDbId ? 'var(--surface-alt)' : undefined }}>
                    <td><strong>{d.dbName}</strong> ({d.sizeMb} MB)</td>
                    <td><code>{d.dbUser}</code></td>
                    <td><code>postgres://{d.dbUser}:••••@127.0.0.1:5432/{d.dbName}</code></td>
                    <td>{d.connectedApp ? <span className="tag ok">{d.connectedApp}</span> : <span className="tag">UNLINKED</span>}</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button className="btn secondary" onClick={() => setSelectedDbId(d.id)}>
                        <i className="fa-solid fa-table fa-fw" /> BROWSE TABLES
                      </button>
                      <button
                        className="btn secondary"
                        onClick={() => {
                          setDbs((prev) => prev.map((x) => (x.id === d.id ? { ...x, connectedApp: attachApp } : x)));
                          setToast(`Injected DATABASE_URL for ${d.dbName} into ${attachApp}`);
                        }}
                      >
                        <i className="fa-solid fa-link fa-fw" /> CONNECT TO {attachApp.toUpperCase()}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
            <span style={{ fontSize: 10, color: 'var(--muted)' }}>TARGET APP FOR 1-CLICK DATABASE_URL:</span>
            <select
              value={attachApp}
              onChange={(e) => setAttachApp(e.target.value)}
              style={{ width: 200, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
            >
              {props.apps.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* phpPgAdmin-style Table Browser & Real-Time Row Editor */}
      <div className="split-sidebar-pane" style={{ minHeight: 'auto', gap: 16 }}>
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
                  <td style={{ color: 'var(--muted)' }}>{t.rows.length} rows</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">LIVE DATA EDITOR // {selectedTable} (CLICK ANY CELL TO EDIT)</h3>
            <span className="tag ok">REAL-TIME SYNC</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>{activeTable.columns.map((c) => <th key={c}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {activeTable.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {activeTable.columns.map((col) => {
                      const isEditing = editingCell?.rowIdx === rIdx && editingCell?.col === col;
                      return (
                        <td
                          key={col}
                          style={{ cursor: col === 'id' ? 'default' : 'pointer' }}
                          onClick={() => {
                            if (col === 'id') return;
                            setEditingCell({ rowIdx: rIdx, col, value: String(row[col] ?? '') });
                          }}
                        >
                          {isEditing ? (
                            <input
                              autoFocus
                              value={editingCell.value}
                              onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
                              onBlur={() => {
                                setTables((prev) =>
                                  prev.map((t) =>
                                    t.name === selectedTable
                                      ? {
                                          ...t,
                                          rows: t.rows.map((r, idx) =>
                                            idx === rIdx ? { ...r, [col]: editingCell.value } : r,
                                          ),
                                        }
                                      : t,
                                  ),
                                );
                                setEditingCell(null);
                                setToast(`Updated ${selectedTable}.${col} in real-time`);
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
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SQL Query Console */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title"><i className="fa-solid fa-terminal fa-fw" /> SQL QUERY CONSOLE // {activeDb?.dbName}</h3>
          <button className="btn" onClick={runDemoSql}>
            <i className="fa-solid fa-play fa-fw" /> RUN SQL QUERY
          </button>
        </div>
        <div className="panel-body">
          <textarea
            rows={4}
            value={sql}
            onChange={(e) => setSql(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                runDemoSql();
              }
            }}
            style={{ fontFamily: 'inherit', fontSize: 12 }}
          />
          {sqlResult && (
            <>
              <div style={{ fontSize: 11, color: 'var(--ok)', marginBottom: 8 }}>
                [OK] {sqlResult.rows.length} row(s) returned in {sqlResult.durationMs} ms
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
  );
}
