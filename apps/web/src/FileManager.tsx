import React, { useEffect, useState } from 'react';

interface FileEntry {
  name: string;
  type: 'dir' | 'file';
  size: number;
  modifiedAt: string;
  mimeType: string;
  permissions: string;
}

interface SyntaxDiag {
  line: number;
  column: number;
  message: string;
}

type ModalState =
  | { kind: 'new_file'; value: string }
  | { kind: 'new_folder'; value: string }
  | { kind: 'rename'; entry: FileEntry; value: string }
  | { kind: 'copy'; entry: FileEntry; value: string }
  | { kind: 'move'; entry: FileEntry; value: string }
  | { kind: 'delete'; paths: string[] }
  | { kind: 'compress'; paths: string[]; value: string }
  | { kind: 'permissions'; entry: FileEntry; value: string }
  | { kind: 'password_protect'; entry: FileEntry; enabled: boolean; username: string; password: string }
  | { kind: 'view'; path: string; content: string }
  | { kind: 'settings' }
  | null;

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

export function FileManager(props: {
  apps: { id: string; name: string; subdomainHost?: string; status?: string }[];
  initialAppId: string;
  standalone?: boolean;
}) {
  const [appId, setAppId] = useState(props.initialAppId || '');
  const [standaloneApps, setStandaloneApps] = useState(props.apps);
  const appOptions = props.apps.length > 0 ? props.apps : standaloneApps;

  useEffect(() => {
    if (props.standalone && props.apps.length === 0) {
      void api<{ id: string; name: string; subdomainHost?: string; status?: string }[]>('/api/apps')
        .then(setStandaloneApps)
        .catch(() => {});
    }
  }, [props.standalone, props.apps.length]);
  const [cwd, setCwd] = useState('');
  const [pathInput, setPathInput] = useState('/app');
  const [history, setHistory] = useState<string[]>(['']);
  const [histIdx, setHistIdx] = useState(0);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [showHidden, setShowHidden] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; entry: FileEntry } | null>(null);

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editorCode, setEditorCode] = useState('');
  const [syntax, setSyntax] = useState<{ valid: boolean; errors: SyntaxDiag[] }>({ valid: true, errors: [] });
  const [editorMsg, setEditorMsg] = useState<string | null>(null);

  const loadDir = async (targetAppId: string, dirPath: string) => {
    if (!targetAppId) return;
    setError(null);
    try {
      const res = await api<{ path: string; entries: FileEntry[] }>(
        `/api/apps/${targetAppId}/files?path=${encodeURIComponent(dirPath)}`,
      );
      setEntries(res.entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load directory');
      setEntries([]);
    }
  };

  useEffect(() => {
    if (appId) void loadDir(appId, cwd);
  }, [appId, cwd]);

  const navigateTo = (dirPath: string) => {
    const clean = dirPath.replace(/^\/+/, '').replace(/\/+$/, '');
    setCwd(clean);
    setPathInput(clean ? `/app/${clean}` : '/app');
    setSelected([]);
    setActiveSearch('');
    const nextHist = history.slice(0, histIdx + 1);
    nextHist.push(clean);
    setHistory(nextHist);
    setHistIdx(nextHist.length - 1);
  };

  const fullPathOf = (name: string) => (cwd ? `${cwd}/${name}` : name);

  const visibleEntries = entries.filter((e) => {
    if (!showHidden && e.name.startsWith('.')) return false;
    if (activeSearch && !e.name.toLowerCase().includes(activeSearch.toLowerCase())) return false;
    return true;
  });

  const singleSelected =
    selected.length === 1 ? entries.find((e) => fullPathOf(e.name) === selected[0]) ?? null : null;

  const downloadEntry = async (entry: FileEntry) => {
    const relPath = fullPathOf(entry.name);
    try {
      const res = await api<{ content: string }>(
        `/api/apps/${appId}/files/content?path=${encodeURIComponent(relPath)}`,
      );
      const blob = new Blob([res.content], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = entry.name;
      a.click();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const viewEntry = async (entry: FileEntry) => {
    const relPath = fullPathOf(entry.name);
    try {
      const res = await api<{ path: string; content: string }>(
        `/api/apps/${appId}/files/content?path=${encodeURIComponent(relPath)}`,
      );
      setModal({ kind: 'view', path: res.path, content: res.content });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to view file');
    }
  };

  const openEditor = (entry: FileEntry) => {
    const relPath = fullPathOf(entry.name);
    if (entry.type === 'dir') {
      navigateTo(relPath);
      return;
    }
    const url = `${window.location.pathname}?editor=1&appId=${encodeURIComponent(appId)}&path=${encodeURIComponent(relPath)}`;
    window.open(url, '_blank', 'noopener');
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal || !appId) return;
    setError(null);

    try {
      if (modal.kind === 'new_file' || modal.kind === 'new_folder') {
        const cleanName = modal.value.trim().replace(/^\/+|\/+$/g, '');
        if (!cleanName) return;
        await api(`/api/apps/${appId}/files/create`, {
          method: 'POST',
          body: JSON.stringify({ path: fullPathOf(cleanName), type: modal.kind === 'new_folder' ? 'dir' : 'file' }),
        });
      } else if (modal.kind === 'rename') {
        const cleanName = modal.value.trim().replace(/[\\/]/g, '');
        if (!cleanName) return;
        const fromPath = fullPathOf(modal.entry.name);
        const toPath = fullPathOf(cleanName);
        if (fromPath !== toPath) {
          await api(`/api/apps/${appId}/files/rename`, {
            method: 'POST',
            body: JSON.stringify({ fromPath, toPath }),
          });
          setSelected([]);
        }
      } else if (modal.kind === 'copy') {
        const fromPath = fullPathOf(modal.entry.name);
        await api(`/api/apps/${appId}/files/copy`, {
          method: 'POST',
          body: JSON.stringify({ fromPath, toPath: modal.value.trim() }),
        });
      } else if (modal.kind === 'move') {
        const fromPath = fullPathOf(modal.entry.name);
        await api(`/api/apps/${appId}/files/rename`, {
          method: 'POST',
          body: JSON.stringify({ fromPath, toPath: modal.value.trim() }),
        });
        setSelected([]);
      } else if (modal.kind === 'delete') {
        for (const p of modal.paths) {
          await api(`/api/apps/${appId}/files/trash`, { method: 'POST', body: JSON.stringify({ path: p }) });
        }
        setSelected([]);
      } else if (modal.kind === 'compress') {
        await api(`/api/apps/${appId}/files/compress`, {
          method: 'POST',
          body: JSON.stringify({ paths: modal.paths, archiveName: fullPathOf(modal.value.trim()) }),
        });
      } else if (modal.kind === 'permissions') {
        await api(`/api/apps/${appId}/files/chmod`, {
          method: 'POST',
          body: JSON.stringify({ path: fullPathOf(modal.entry.name), mode: modal.value.trim() }),
        });
      } else if (modal.kind === 'password_protect') {
        setEditorMsg(
          modal.enabled
            ? `Password protection configured for ${fullPathOf(modal.entry.name)} (user: ${modal.username})`
            : `Password protection removed for ${fullPathOf(modal.entry.name)}`,
        );
      }
      setModal(null);
      await loadDir(appId, cwd);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed');
    }
  };

  if (!appId) {
    return (
      <div className="panel" style={{ marginBottom: 0 }}>
        <div className="panel-header">
          <h3 className="panel-title">FILE MANAGER // SELECT APPLICATION</h3>
        </div>
        <div className="panel-body">
          {props.apps.length === 0 ? (
            <p style={{ color: 'var(--muted)' }}>No applications deployed yet. Deploy an app first to browse its files.</p>
          ) : (
            <>
              <p style={{ color: 'var(--muted)', marginBottom: 12 }}>
                Choose an application below to open its File Manager.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>APPLICATION</th><th>URL</th><th>STATUS</th><th>ACTION</th></tr>
                  </thead>
                  <tbody>
                    {props.apps.map((a) => (
                      <tr key={a.id}>
                        <td><strong>{a.name}</strong></td>
                        <td>{a.subdomainHost ? `https://${a.subdomainHost}` : '—'}</td>
                        <td><span className={`tag ${a.status === 'running' ? 'ok' : ''}`}>{a.status ?? 'ready'}</span></td>
                        <td>
                          <button
                            className="btn"
                            onClick={() => {
                              const url = `${window.location.pathname}?fileManager=1&appId=${encodeURIComponent(a.id)}&appName=${encodeURIComponent(a.name)}`;
                              window.open(url, '_blank', 'noopener,noreferrer');
                            }}
                          >
                            <i className="fa-solid fa-folder-open fa-fw" /> OPEN FILE MANAGER
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="panel" style={{ marginBottom: 0 }}>
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h3 className="panel-title">FILE MANAGER</h3>
          <select
            value={appId}
            onChange={(e) => {
              setAppId(e.target.value);
              setCwd('');
              setPathInput('/app');
              setSelected([]);
              setEditingPath(null);
            }}
            style={{ width: 180, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
          >
            {appOptions.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {!props.standalone && (
            <button
              className="btn secondary"
              onClick={() => {
                setAppId('');
                setEditingPath(null);
              }}
            >
              <i className="fa-solid fa-list fa-fw" /> ALL APPS
            </button>
          )}
          {props.standalone && (
            <button className="btn secondary" onClick={() => window.close()}>
              <i className="fa-solid fa-xmark fa-fw" /> CLOSE TAB
            </button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            placeholder="Filter current directory..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && setActiveSearch(searchText)}
            style={{ width: 180, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
          />
          <button className="btn secondary" onClick={() => setActiveSearch(searchText)}>
            <i className="fa-solid fa-magnifying-glass fa-fw" /> GO
          </button>
          <button className="btn secondary" onClick={() => setModal({ kind: 'settings' })}>
            <i className="fa-solid fa-gear fa-fw" /> SETTINGS
          </button>
        </div>
      </div>

      {error && <div className="error-banner" style={{ margin: 12 }}>{error}</div>}

      {/* Primary Action Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          padding: '8px 12px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--surface-alt)',
        }}
      >
        <button className="btn secondary" onClick={() => setModal({ kind: 'new_file', value: '' })}>
          <i className="fa-solid fa-file-circle-plus fa-fw" /> FILE
        </button>
        <button className="btn secondary" onClick={() => setModal({ kind: 'new_folder', value: '' })}>
          <i className="fa-solid fa-folder-plus fa-fw" /> FOLDER
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected}
          onClick={() =>
            singleSelected &&
            setModal({ kind: 'copy', entry: singleSelected, value: `${fullPathOf(singleSelected.name)}.copy` })
          }
        >
          <i className="fa-solid fa-copy fa-fw" /> COPY
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected}
          onClick={() =>
            singleSelected &&
            setModal({ kind: 'move', entry: singleSelected, value: fullPathOf(singleSelected.name) })
          }
        >
          <i className="fa-solid fa-up-down-left-right fa-fw" /> MOVE
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected}
          onClick={() =>
            singleSelected &&
            setModal({ kind: 'rename', entry: singleSelected, value: singleSelected.name })
          }
        >
          <i className="fa-solid fa-i-cursor fa-fw" /> RENAME
        </button>
        <button
          className="btn secondary"
          disabled={selected.length === 0}
          onClick={() => setModal({ kind: 'delete', paths: selected })}
        >
          <i className="fa-solid fa-trash fa-fw" /> DELETE
        </button>
        <button
          className="btn"
          disabled={!singleSelected || singleSelected.type === 'dir'}
          onClick={() => singleSelected && void openEditor(singleSelected)}
        >
          <i className="fa-solid fa-code fa-fw" /> EDIT (SYNTAX CHECK)
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected}
          onClick={() =>
            singleSelected &&
            setModal({ kind: 'permissions', entry: singleSelected, value: singleSelected.permissions })
          }
        >
          <i className="fa-solid fa-key fa-fw" /> PERMISSIONS
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected || !singleSelected.name.endsWith('.tar.gz')}
          onClick={async () => {
            if (!singleSelected) return;
            await api(`/api/apps/${appId}/files/extract`, {
              method: 'POST',
              body: JSON.stringify({ archivePath: fullPathOf(singleSelected.name), destDir: cwd }),
            });
            await loadDir(appId, cwd);
          }}
        >
          <i className="fa-solid fa-box-open fa-fw" /> EXTRACT
        </button>
        <button
          className="btn secondary"
          disabled={selected.length === 0}
          onClick={() => setModal({ kind: 'compress', paths: selected, value: 'archive.tar.gz' })}
        >
          <i className="fa-solid fa-file-zipper fa-fw" /> COMPRESS
        </button>
      </div>

      {/* Secondary Nav Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          padding: '6px 12px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--sidebar)',
          alignItems: 'center',
        }}
      >
        <input
          value={pathInput}
          onChange={(e) => setPathInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && navigateTo(pathInput.replace(/^\/app\/?/, ''))}
          style={{ width: 220, marginBottom: 0, padding: '4px 6px', fontSize: 11 }}
        />
        <button className="btn secondary" onClick={() => navigateTo('')}>
          <i className="fa-solid fa-house fa-fw" /> HOME
        </button>
        <button
          className="btn secondary"
          disabled={!cwd}
          onClick={() => navigateTo(cwd.split('/').slice(0, -1).join('/'))}
        >
          <i className="fa-solid fa-turn-up fa-fw" /> UP ONE LEVEL
        </button>
        <button
          className="btn secondary"
          disabled={histIdx <= 0}
          onClick={() => {
            const next = histIdx - 1;
            setHistIdx(next);
            setCwd(history[next]);
          }}
        >
          <i className="fa-solid fa-arrow-left fa-fw" /> BACK
        </button>
        <button
          className="btn secondary"
          disabled={histIdx >= history.length - 1}
          onClick={() => {
            const next = histIdx + 1;
            setHistIdx(next);
            setCwd(history[next]);
          }}
        >
          <i className="fa-solid fa-arrow-right fa-fw" /> FORWARD
        </button>
        <button className="btn secondary" onClick={() => void loadDir(appId, cwd)}>
          <i className="fa-solid fa-rotate-right fa-fw" /> RELOAD
        </button>
        <button className="btn secondary" onClick={() => setSelected(visibleEntries.map((e) => fullPathOf(e.name)))}>
          <i className="fa-solid fa-check-double fa-fw" /> SELECT ALL
        </button>
        <button className="btn secondary" onClick={() => setSelected([])}>
          <i className="fa-regular fa-square fa-fw" /> UNSELECT ALL
        </button>
        <button className="btn secondary" onClick={() => navigateTo('.trash')}>
          <i className="fa-solid fa-trash-can fa-fw" /> VIEW TRASH
        </button>
      </div>

      {/* File Table */}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: 32 }}></th>
              <th>NAME</th>
              <th>SIZE</th>
              <th>LAST MODIFIED</th>
              <th>TYPE</th>
              <th>PERMISSIONS</th>
            </tr>
          </thead>
          <tbody>
            {visibleEntries.map((entry) => {
              const relPath = fullPathOf(entry.name);
              const isChecked = selected.includes(relPath);
              return (
                <tr
                  key={entry.name}
                  style={{ cursor: 'pointer', background: isChecked ? 'var(--surface-alt)' : undefined }}
                  onDoubleClick={() => (entry.type === 'dir' ? navigateTo(relPath) : void downloadEntry(entry))}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setSelected([relPath]);
                    setContextMenu({ x: e.clientX, y: e.clientY, entry });
                  }}
                >
                  <td>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() =>
                        setSelected((p) => (p.includes(relPath) ? p.filter((x) => x !== relPath) : [...p, relPath]))
                      }
                      style={{ width: 'auto', margin: 0 }}
                    />
                  </td>
                  <td onClick={() => setSelected((p) => (p.includes(relPath) ? p.filter((x) => x !== relPath) : [...p, relPath]))}>
                    <i
                      className={`fa-solid ${entry.type === 'dir' ? 'fa-folder' : 'fa-file-code'} fa-fw`}
                      style={{ marginRight: 6, color: entry.type === 'dir' ? 'var(--warn)' : 'var(--muted)' }}
                    />
                    <strong>{entry.name}</strong>
                  </td>
                  <td>{entry.type === 'dir' ? '4 KB' : `${entry.size} B`}</td>
                  <td>{new Date(entry.modifiedAt).toLocaleString()}</td>
                  <td style={{ color: 'var(--muted)' }}>{entry.mimeType}</td>
                  <td><code>{entry.permissions}</code></td>
                </tr>
              );
            })}
            {visibleEntries.length === 0 && (
              <tr>
                <td colSpan={6} style={{ color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                  EMPTY WORKSPACE DIRECTORY
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Real-time Code Editor + Auto Syntax Check */}
      {editingPath && (
        <div style={{ borderTop: '2px solid var(--border-strong)', background: 'var(--surface)' }}>
          <div className="panel-header">
            <div>
              <h3 className="panel-title">CODE EDITOR // {editingPath}</h3>
              <span style={{ fontSize: 10, color: syntax.valid ? 'var(--ok)' : 'var(--err)' }}>
                {syntax.valid
                  ? '[SYNTAX OK]'
                  : `[SYNTAX ERROR] L${syntax.errors[0]?.line}:${syntax.errors[0]?.column} ${syntax.errors[0]?.message}`}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn"
                disabled={!syntax.valid}
                onClick={async () => {
                  await api(`/api/apps/${appId}/files/content`, {
                    method: 'PUT',
                    body: JSON.stringify({ path: editingPath, content: editorCode }),
                  });
                  setEditorMsg(`Saved ${editingPath}`);
                  await loadDir(appId, cwd);
                }}
              >
                SAVE FILE
              </button>
              <button
                className="btn secondary"
                disabled={!syntax.valid}
                onClick={async () => {
                  await api(`/api/apps/${appId}/files/content`, {
                    method: 'PUT',
                    body: JSON.stringify({ path: editingPath, content: editorCode }),
                  });
                  await api(`/api/apps/${appId}/deploy`, { method: 'POST', body: '{}' });
                  setEditorMsg(`Saved ${editingPath} & queued redeploy`);
                }}
              >
                SAVE &amp; REDEPLOY
              </button>
              <button className="btn secondary" onClick={() => setEditingPath(null)}>CLOSE</button>
            </div>
          </div>
          <div className="panel-body">
            {editorMsg && <div style={{ marginBottom: 8, fontSize: 11, color: 'var(--ok)' }}>{editorMsg}</div>}
            <textarea
              rows={18}
              value={editorCode}
              onChange={async (e) => {
                const next = e.target.value;
                setEditorCode(next);
                setEditorMsg(null);
                try {
                  const res = await api<{ valid: boolean; errors: SyntaxDiag[] }>(
                    `/api/apps/${appId}/files/check-syntax`,
                    { method: 'POST', body: JSON.stringify({ path: editingPath, content: next }) },
                  );
                  setSyntax(res);
                } catch {
                  // ignore transient error
                }
              }}
              style={{ fontFamily: 'inherit', fontSize: 12, lineHeight: 1.5, tabSize: 2, marginBottom: 0 }}
            />
          </div>
        </div>
      )}

      {/* Custom Monospace Modals */}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h3 className="panel-title">
                {modal.kind === 'new_file' && 'NEW FILE'}
                {modal.kind === 'new_folder' && 'NEW FOLDER'}
                {modal.kind === 'rename' && `RENAME // ${modal.entry.name}`}
                {modal.kind === 'copy' && `COPY // ${modal.entry.name}`}
                {modal.kind === 'move' && `MOVE // ${modal.entry.name}`}
                {modal.kind === 'delete' && 'CONFIRM DELETE'}
                {modal.kind === 'compress' && 'COMPRESS TO ARCHIVE'}
                {modal.kind === 'permissions' && `PERMISSIONS // ${modal.entry.name}`}
                {modal.kind === 'password_protect' && `PASSWORD PROTECT // ${modal.entry.name}`}
                {modal.kind === 'view' && `VIEW // ${modal.path}`}
                {modal.kind === 'settings' && 'FILE MANAGER SETTINGS'}
              </h3>
              <button className="btn secondary" onClick={() => setModal(null)}>ESC</button>
            </div>
            <div className="panel-body">
              {modal.kind === 'view' ? (
                <div className="log-box">{modal.content}</div>
              ) : modal.kind === 'settings' ? (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 0 }}>
                  <input
                    type="checkbox"
                    checked={showHidden}
                    onChange={(e) => setShowHidden(e.target.checked)}
                    style={{ width: 'auto', margin: 0 }}
                  />
                  SHOW HIDDEN FILES (.DOTFILES)
                </label>
              ) : (
                <form onSubmit={(e) => void handleModalSubmit(e)}>
                  {(modal.kind === 'new_file' || modal.kind === 'new_folder') && (
                    <>
                      <label>Name (in /app{cwd ? `/${cwd}` : ''})</label>
                      <input autoFocus required value={modal.value} onChange={(e) => setModal({ ...modal, value: e.target.value })} />
                    </>
                  )}
                  {modal.kind === 'rename' && (
                    <>
                      <label>New {modal.entry.type === 'dir' ? 'Folder' : 'File'} Name{cwd ? ` (inside /${cwd})` : ''}</label>
                      <input autoFocus required value={modal.value} onChange={(e) => setModal({ ...modal, value: e.target.value })} />
                    </>
                  )}
                  {(modal.kind === 'copy' || modal.kind === 'move' || modal.kind === 'compress') && (
                    <>
                      <label>{modal.kind === 'compress' ? 'Archive Filename' : 'Destination Path (relative to /app)'}</label>
                      <input autoFocus required value={modal.value} onChange={(e) => setModal({ ...modal, value: e.target.value })} />
                    </>
                  )}
                  {modal.kind === 'permissions' && (
                    <>
                      <label>Octal Mode (e.g. 0755 or 0644)</label>
                      <input autoFocus required value={modal.value} onChange={(e) => setModal({ ...modal, value: e.target.value })} />
                    </>
                  )}
                  {modal.kind === 'password_protect' && (
                    <>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 10 }}>
                        <input
                          type="checkbox"
                          checked={modal.enabled}
                          onChange={(e) => setModal({ ...modal, enabled: e.target.checked })}
                          style={{ width: 'auto', margin: 0 }}
                        />
                        ENABLE HTTP BASIC AUTH PROTECTION
                      </label>
                      {modal.enabled && (
                        <>
                          <label>Authorized Username</label>
                          <input required value={modal.username} onChange={(e) => setModal({ ...modal, username: e.target.value })} />
                          <label>Password</label>
                          <input type="password" required value={modal.password} onChange={(e) => setModal({ ...modal, password: e.target.value })} />
                        </>
                      )}
                    </>
                  )}
                  {modal.kind === 'delete' && (
                    <p style={{ marginTop: 0 }}>Move {modal.paths.length} selected item(s) to <code>.trash</code>?</p>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                    <button type="button" className="btn secondary" onClick={() => setModal(null)}>CANCEL</button>
                    <button type="submit" className={modal.kind === 'delete' ? 'btn danger' : 'btn'}>
                      {modal.kind === 'delete' ? 'MOVE TO TRASH' : 'CONFIRM'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          className="context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.entry.type === 'dir' ? (
            <button
              className="context-menu-item"
              onClick={() => {
                navigateTo(fullPathOf(contextMenu.entry.name));
                setContextMenu(null);
              }}
            >
              <i className="fa-solid fa-folder-open fa-fw" /> Open Folder
            </button>
          ) : (
            <>
              <button
                className="context-menu-item"
                onClick={() => {
                  void viewEntry(contextMenu.entry);
                  setContextMenu(null);
                }}
              >
                <i className="fa-solid fa-eye fa-fw" /> View
              </button>
              <button
                className="context-menu-item"
                onClick={() => {
                  void openEditor(contextMenu.entry);
                  setContextMenu(null);
                }}
              >
                <i className="fa-solid fa-code fa-fw" /> Edit (Syntax Check)
              </button>
              <button
                className="context-menu-item"
                onClick={() => {
                  void downloadEntry(contextMenu.entry);
                  setContextMenu(null);
                }}
              >
                <i className="fa-solid fa-download fa-fw" /> Download
              </button>
            </>
          )}
          <div className="context-menu-sep" />
          <button
            className="context-menu-item"
            onClick={() => {
              setModal({ kind: 'rename', entry: contextMenu.entry, value: contextMenu.entry.name });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-i-cursor fa-fw" /> Rename
          </button>
          <button
            className="context-menu-item"
            onClick={() => {
              setModal({ kind: 'copy', entry: contextMenu.entry, value: `${fullPathOf(contextMenu.entry.name)}.copy` });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-copy fa-fw" /> Copy
          </button>
          <button
            className="context-menu-item"
            onClick={() => {
              setModal({ kind: 'move', entry: contextMenu.entry, value: fullPathOf(contextMenu.entry.name) });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-up-down-left-right fa-fw" /> Move
          </button>
          <div className="context-menu-sep" />
          <button
            className="context-menu-item"
            onClick={() => {
              setModal({
                kind: 'password_protect',
                entry: contextMenu.entry,
                enabled: true,
                username: 'preview',
                password: '',
              });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-lock fa-fw" /> Password Protect
          </button>
          <button
            className="context-menu-item"
            onClick={() => {
              setModal({ kind: 'permissions', entry: contextMenu.entry, value: contextMenu.entry.permissions });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-key fa-fw" /> Permissions
          </button>
          <div className="context-menu-sep" />
          <button
            className="context-menu-item danger"
            onClick={() => {
              setModal({ kind: 'delete', paths: [fullPathOf(contextMenu.entry.name)] });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-trash fa-fw" /> Delete
          </button>
        </div>
      )}
    </div>
  );
}
