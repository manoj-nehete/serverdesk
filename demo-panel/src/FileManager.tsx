import React, { useEffect, useMemo, useState } from 'react';

interface DemoFileNode {
  path: string;
  type: 'dir' | 'file';
  size: number;
  modifiedAt: string;
  mimeType: string;
  permissions: string;
  passwordProtected?: boolean;
  content?: string;
}

type ModalState =
  | { kind: 'new_file'; value: string }
  | { kind: 'new_folder'; value: string }
  | { kind: 'rename'; node: DemoFileNode; value: string }
  | { kind: 'copy'; node: DemoFileNode; value: string }
  | { kind: 'move'; node: DemoFileNode; value: string }
  | { kind: 'delete'; paths: string[] }
  | { kind: 'empty_trash' }
  | { kind: 'compress'; paths: string[]; value: string }
  | { kind: 'permissions'; node: DemoFileNode; value: string }
  | { kind: 'password_protect'; node: DemoFileNode; enabled: boolean; username: string; password: string }
  | { kind: 'view'; node: DemoFileNode }
  | { kind: 'settings' }
  | null;

const INITIAL_NODES: DemoFileNode[] = [
  { path: '.trash', type: 'dir', size: 4096, modifiedAt: 'Dec 28, 10:12 AM', mimeType: 'httpd/unix-directory', permissions: '0700' },
  { path: '.trash/legacy-config.json', type: 'file', size: 128, modifiedAt: 'Dec 27, 4:15 PM', mimeType: 'application/json', permissions: '0644', content: '{\n  "legacy": true\n}\n' },
  { path: '.env.production', type: 'file', size: 142, modifiedAt: 'Dec 28, 11:20 AM', mimeType: 'text/plain', permissions: '0600', content: 'PORT=3000\nNODE_ENV=production\n' },
  { path: 'src', type: 'dir', size: 4096, modifiedAt: 'Dec 28, 1:40 PM', mimeType: 'httpd/unix-directory', permissions: '0755' },
  { path: 'src/routes', type: 'dir', size: 4096, modifiedAt: 'Dec 28, 1:15 PM', mimeType: 'httpd/unix-directory', permissions: '0755' },
  {
    path: 'src/routes/health.js',
    type: 'file',
    size: 210,
    modifiedAt: 'Dec 28, 1:15 PM',
    mimeType: 'application/javascript',
    permissions: '0644',
    content: `export function healthHandler(_req, res) {\n  res.json({ ok: true, uptime: process.uptime() });\n}\n`,
  },
  {
    path: 'src/index.js',
    type: 'file',
    size: 420,
    modifiedAt: 'Dec 28, 1:40 PM',
    mimeType: 'application/javascript',
    permissions: '0644',
    content: `import express from 'express';\nimport { healthHandler } from './routes/health.js';\n\nconst app = express();\nconst port = process.env.PORT || 3000;\n\napp.get('/health', healthHandler);\n\napp.listen(port, '0.0.0.0', () => {\n  console.log(\`Listening on \${port}\`);\n});\n`,
  },
  { path: 'public', type: 'dir', size: 4096, modifiedAt: 'Dec 26, 9:00 AM', mimeType: 'httpd/unix-directory', permissions: '0755' },
  { path: 'public/robots.txt', type: 'file', size: 44, modifiedAt: 'Dec 26, 9:00 AM', mimeType: 'text/plain', permissions: '0644', content: 'User-agent: *\nAllow: /\n' },
  {
    path: 'package.json',
    type: 'file',
    size: 280,
    modifiedAt: 'Dec 28, 12:00 PM',
    mimeType: 'application/json',
    permissions: '0644',
    content: `{\n  "name": "acme-api",\n  "version": "1.0.0",\n  "type": "module",\n  "scripts": {\n    "start": "node src/index.js"\n  },\n  "dependencies": {\n    "express": "^5.0.0"\n  }\n}\n`,
  },
  { path: 'logs', type: 'dir', size: 4096, modifiedAt: 'Dec 28, 1:44 PM', mimeType: 'httpd/unix-directory', permissions: '0750' },
];

function checkSyntax(path: string, code: string): { valid: boolean; error?: string } {
  if (path.endsWith('.json')) {
    try {
      JSON.parse(code);
      return { valid: true };
    } catch (err) {
      return { valid: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
    }
  }
  if (/\.(js|mjs|cjs)$/.test(path)) {
    try {
      const stripped = code
        .split('\n')
        .map((line) => (/^\s*(import|export)\b/.test(line) ? `// ${line}` : line))
        .join('\n');
      new Function(stripped);
      return { valid: true };
    } catch (err) {
      return { valid: false, error: err instanceof Error ? err.message : 'Syntax error' };
    }
  }
  return { valid: true };
}

function getParentDir(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

function getBaseName(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? path : path.slice(idx + 1);
}

export function FileManager(props: {
  apps: { id: string; name: string; url?: string; status?: string }[];
  initialAppId?: string;
  standalone?: boolean;
}) {
  const [selectedAppId, setSelectedAppId] = useState(props.initialAppId || '');
  const activeApp = props.apps.find((a) => a.id === selectedAppId) ?? null;
  const [nodes, setNodes] = useState<DemoFileNode[]>(INITIAL_NODES);
  const [cwd, setCwd] = useState('');
  const [pathInput, setPathInput] = useState('/app');
  const [history, setHistory] = useState<string[]>(['']);
  const [histIdx, setHistIdx] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({ '': true, src: true });
  const [showHidden, setShowHidden] = useState(true);
  const [searchScope, setSearchScope] = useState<'all' | 'cwd'>('all');
  const [searchText, setSearchText] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: DemoFileNode } | null>(null);

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editorCode, setEditorCode] = useState('');
  const [editorMsg, setEditorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'sd_demo_files_map' && e.newValue) {
        try {
          const map = JSON.parse(e.newValue) as Record<string, string>;
          setNodes((prev) =>
            prev.map((n) =>
              n.type === 'file' && typeof map[n.path] === 'string'
                ? { ...n, content: map[n.path], size: map[n.path].length }
                : n,
            ),
          );
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const notify = (msg: string) => {
    setToast(msg);
  };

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

  const visibleEntries = useMemo(() => {
    if (activeSearch.trim()) {
      const q = activeSearch.trim().toLowerCase();
      return nodes.filter((n) => {
        if (!showHidden && n.path.split('/').some((seg) => seg.startsWith('.'))) return false;
        if (searchScope === 'cwd' && cwd && !n.path.startsWith(`${cwd}/`)) return false;
        return n.path.toLowerCase().includes(q);
      });
    }

    return nodes
      .filter((n) => {
        const name = getBaseName(n.path);
        if (!showHidden && name.startsWith('.')) return false;
        return getParentDir(n.path) === cwd;
      })
      .sort((a, b) => (a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'dir' ? -1 : 1));
  }, [nodes, cwd, showHidden, activeSearch, searchScope]);

  const allDirs = useMemo(
    () =>
      nodes
        .filter((n) => n.type === 'dir' && (showHidden || !n.path.split('/').some((s) => s.startsWith('.'))))
        .sort((a, b) => a.path.localeCompare(b.path)),
    [nodes, showHidden],
  );

  const selectedNodes = nodes.filter((n) => selected.includes(n.path));
  const singleSelected = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const syntax = editingPath ? checkSyntax(editingPath, editorCode) : { valid: true };

  const toggleSelect = (path: string) => {
    setSelected((prev) => (prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]));
  };

  const downloadFile = (node: DemoFileNode) => {
    const blob = new Blob([node.content ?? ''], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = getBaseName(node.path);
    a.click();
    notify(`Downloaded ${getBaseName(node.path)}`);
  };

  const openEditor = (node: DemoFileNode) => {
    if (node.type === 'dir') {
      navigateTo(node.path);
      return;
    }
    const map: Record<string, string> = {};
    for (const n of nodes) {
      if (n.type === 'file') map[n.path] = n.content ?? '';
    }
    localStorage.setItem('sd_demo_files_map', JSON.stringify(map));
    const url = `${window.location.pathname}?editor=1&path=${encodeURIComponent(node.path)}`;
    window.open(url, '_blank', 'noopener');
  };

  const handleModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;

    if (modal.kind === 'new_file' || modal.kind === 'new_folder') {
      const cleanName = modal.value.trim().replace(/^\/+|\/+$/g, '');
      if (!cleanName) return;
      const fullPath = cwd ? `${cwd}/${cleanName}` : cleanName;
      if (nodes.some((n) => n.path === fullPath)) {
        notify(`Already exists: ${fullPath}`);
        return;
      }
      const isDir = modal.kind === 'new_folder';
      setNodes((prev) => [
        ...prev,
        {
          path: fullPath,
          type: isDir ? 'dir' : 'file',
          size: isDir ? 4096 : 0,
          modifiedAt: 'Just now',
          mimeType: isDir ? 'httpd/unix-directory' : 'text/plain',
          permissions: isDir ? '0755' : '0644',
          content: isDir ? undefined : '',
        },
      ]);
      notify(`Created ${fullPath}`);
      setModal(null);
      return;
    }

    if (modal.kind === 'rename') {
      const cleanName = modal.value.trim().replace(/[\\/]/g, '');
      if (!cleanName) return;
      const oldPath = modal.node.path;
      const parent = getParentDir(oldPath);
      const newPath = parent ? `${parent}/${cleanName}` : cleanName;
      if (newPath !== oldPath) {
        setNodes((prev) =>
          prev.map((n) => {
            if (n.path === oldPath) return { ...n, path: newPath, modifiedAt: 'Just now' };
            if (modal.node.type === 'dir' && n.path.startsWith(`${oldPath}/`)) {
              return { ...n, path: `${newPath}${n.path.slice(oldPath.length)}` };
            }
            return n;
          }),
        );
        if (editingPath === oldPath) setEditingPath(newPath);
        setSelected([]);
        notify(`Renamed ${getBaseName(oldPath)} -> ${cleanName}`);
      }
      setModal(null);
      return;
    }

    if (modal.kind === 'copy') {
      const dest = modal.value.trim().replace(/^\/+/, '');
      if (!dest) return;
      setNodes((p) => [...p, { ...modal.node, path: dest, modifiedAt: 'Just now' }]);
      notify(`Copied to ${dest}`);
      setModal(null);
      return;
    }

    if (modal.kind === 'move') {
      const dest = modal.value.trim().replace(/^\/+/, '');
      if (!dest || dest === modal.node.path) {
        setModal(null);
        return;
      }
      const oldPath = modal.node.path;
      setNodes((p) =>
        p.map((n) => {
          if (n.path === oldPath) return { ...n, path: dest, modifiedAt: 'Just now' };
          if (modal.node.type === 'dir' && n.path.startsWith(`${oldPath}/`)) {
            return { ...n, path: `${dest}${n.path.slice(oldPath.length)}` };
          }
          return n;
        }),
      );
      setSelected([]);
      notify(`Moved to ${dest}`);
      setModal(null);
      return;
    }

    if (modal.kind === 'delete') {
      const count = modal.paths.length;
      setNodes((p) =>
        p.map((n) =>
          modal.paths.includes(n.path) && !n.path.startsWith('.trash/')
            ? { ...n, path: `.trash/${getBaseName(n.path)}` }
            : n,
        ),
      );
      setSelected([]);
      notify(`Moved ${count} item(s) to .trash`);
      setModal(null);
      return;
    }

    if (modal.kind === 'empty_trash') {
      setNodes((p) => p.filter((n) => !n.path.startsWith('.trash/')));
      setSelected([]);
      notify('Trash emptied');
      setModal(null);
      return;
    }

    if (modal.kind === 'compress') {
      const name = modal.value.trim().replace(/^\/+/, '');
      if (!name) return;
      const fullPath = cwd ? `${cwd}/${name}` : name;
      setNodes((p) => [
        ...p,
        { path: fullPath, type: 'file', size: 16384, modifiedAt: 'Just now', mimeType: 'application/gzip', permissions: '0644' },
      ]);
      notify(`Created archive ${fullPath}`);
      setModal(null);
      return;
    }

    if (modal.kind === 'permissions') {
      if (!/^[0-7]{3,4}$/.test(modal.value.trim())) {
        notify('Invalid octal mode (use e.g. 0755 or 0644)');
        return;
      }
      setNodes((p) => p.map((n) => (n.path === modal.node.path ? { ...n, permissions: modal.value.trim() } : n)));
      notify(`Updated permissions on ${getBaseName(modal.node.path)} to ${modal.value.trim()}`);
      setModal(null);
      return;
    }

    if (modal.kind === 'password_protect') {
      setNodes((p) =>
        p.map((n) => (n.path === modal.node.path ? { ...n, passwordProtected: modal.enabled } : n)),
      );
      notify(
        modal.enabled
          ? `Password protection enabled for ${modal.node.path} (user: ${modal.username})`
          : `Password protection disabled for ${modal.node.path}`,
      );
      setModal(null);
    }
  };

  if (!activeApp) {
    return (
      <div className="panel" style={{ marginBottom: 0 }}>
        <div className="panel-header">
          <h3 className="panel-title">FILE MANAGER // SELECT APPLICATION</h3>
        </div>
        <div className="panel-body">
          <p style={{ color: 'var(--muted)', marginBottom: 12 }}>
            Choose an application below to inspect and edit its files.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>APPLICATION</th><th>DOMAIN</th><th>STATUS</th><th>ACTION</th></tr>
              </thead>
              <tbody>
                {props.apps.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.name}</strong></td>
                    <td>{a.url ? `https://${a.url}` : '—'}</td>
                    <td><span className={`tag ${a.status === 'running' ? 'ok' : 'err'}`}>{a.status ?? 'ready'}</span></td>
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
        </div>
      </div>
    );
  }

  return (
    <div className="panel" style={{ marginBottom: 0 }}>
      {/* cPanel-style Top Bar */}
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h3 className="panel-title">FILE MANAGER // {activeApp.name}</h3>
          <select
            value={selectedAppId}
            onChange={(e) => {
              setSelectedAppId(e.target.value);
              setCwd('');
              setPathInput('/app');
              setSelected([]);
              setEditingPath(null);
            }}
            style={{ width: 180, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
          >
            {props.apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {!props.standalone && (
            <button
              className="btn secondary"
              onClick={() => {
                setSelectedAppId('');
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 10, color: 'var(--muted)' }}>SEARCH</span>
          <select
            value={searchScope}
            onChange={(e) => setSearchScope(e.target.value as 'all' | 'cwd')}
            style={{ width: 140, marginBottom: 0, padding: '4px 6px', fontSize: 11 }}
          >
            <option value="all">All Your Files</option>
            <option value="cwd">Current Directory</option>
          </select>
          <input
            placeholder="filename..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && setActiveSearch(searchText)}
            style={{ width: 160, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
          />
          <button className="btn secondary" onClick={() => setActiveSearch(searchText)}>
            <i className="fa-solid fa-magnifying-glass fa-fw" /> GO
          </button>
          <button className="btn secondary" onClick={() => setModal({ kind: 'settings' })}>
            <i className="fa-solid fa-gear fa-fw" /> SETTINGS
          </button>
        </div>
      </div>

      {toast && (
        <div className="toast-bar">
          <span>{toast}</span>
          <button className="btn secondary" style={{ padding: '2px 8px' }} onClick={() => setToast(null)}>DISMISS</button>
        </div>
      )}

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
          onClick={() => singleSelected && setModal({ kind: 'copy', node: singleSelected, value: `${singleSelected.path}.copy` })}
        >
          <i className="fa-solid fa-copy fa-fw" /> COPY
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected}
          onClick={() => singleSelected && setModal({ kind: 'move', node: singleSelected, value: singleSelected.path })}
        >
          <i className="fa-solid fa-up-down-left-right fa-fw" /> MOVE
        </button>
        <label className="btn secondary" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <i className="fa-solid fa-upload fa-fw" /> UPLOAD
          <input
            type="file"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const text = await file.text();
              const fullPath = cwd ? `${cwd}/${file.name}` : file.name;
              setNodes((p) => [
                ...p.filter((n) => n.path !== fullPath),
                {
                  path: fullPath,
                  type: 'file',
                  size: file.size,
                  modifiedAt: 'Just now',
                  mimeType: file.type || 'text/plain',
                  permissions: '0644',
                  content: text,
                },
              ]);
              notify(`Uploaded ${fullPath}`);
            }}
          />
        </label>
        <button
          className="btn secondary"
          disabled={!singleSelected || singleSelected.type === 'dir'}
          onClick={() => singleSelected && downloadFile(singleSelected)}
        >
          <i className="fa-solid fa-download fa-fw" /> DOWNLOAD
        </button>
        <button
          className="btn secondary"
          disabled={selected.length === 0}
          onClick={() => setModal({ kind: 'delete', paths: selected })}
        >
          <i className="fa-solid fa-trash fa-fw" /> DELETE
        </button>
        <button
          className="btn secondary"
          disabled={cwd !== '.trash' || selected.length === 0}
          onClick={() => {
            setNodes((p) =>
              p.map((n) =>
                selected.includes(n.path) && n.path.startsWith('.trash/')
                  ? { ...n, path: n.path.replace('.trash/', '') }
                  : n,
              ),
            );
            setSelected([]);
            notify('Restored selected item(s) from .trash');
          }}
        >
          <i className="fa-solid fa-trash-arrow-up fa-fw" /> RESTORE
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected}
          onClick={() =>
            singleSelected &&
            setModal({ kind: 'rename', node: singleSelected, value: getBaseName(singleSelected.path) })
          }
        >
          <i className="fa-solid fa-i-cursor fa-fw" /> RENAME
        </button>
        <button
          className="btn"
          disabled={!singleSelected || singleSelected.type === 'dir'}
          onClick={() => singleSelected && openEditor(singleSelected)}
        >
          <i className="fa-solid fa-code fa-fw" /> EDIT (SYNTAX CHECK)
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected}
          onClick={() =>
            singleSelected &&
            setModal({ kind: 'permissions', node: singleSelected, value: singleSelected.permissions })
          }
        >
          <i className="fa-solid fa-key fa-fw" /> PERMISSIONS
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected || singleSelected.type === 'dir'}
          onClick={() => singleSelected && setModal({ kind: 'view', node: singleSelected })}
        >
          <i className="fa-solid fa-eye fa-fw" /> VIEW
        </button>
        <button
          className="btn secondary"
          disabled={!singleSelected || !singleSelected.path.endsWith('.tar.gz')}
          onClick={() => singleSelected && notify(`Extracted ${getBaseName(singleSelected.path)} into /app/${cwd}`)}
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

      {/* Split Pane */}
      <div className="split-sidebar-pane">
        {/* Left Directory Tree */}
        <div style={{ borderRight: '1px solid var(--border)', padding: 10, background: 'var(--sidebar)' }}>
          <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
            <input
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && navigateTo(pathInput.replace(/^\/app\/?/, ''))}
              style={{ marginBottom: 0, padding: '4px 6px', fontSize: 11 }}
            />
            <button className="btn secondary" onClick={() => navigateTo(pathInput.replace(/^\/app\/?/, ''))}>GO</button>
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <button className="btn secondary" style={{ flex: 1 }} onClick={() => setExpandedDirs({ '': true })}>
              COLLAPSE ALL
            </button>
            <button
              className="btn secondary"
              style={{ flex: 1 }}
              onClick={() => {
                const next: Record<string, boolean> = { '': true };
                allDirs.forEach((d) => { next[d.path] = true; });
                setExpandedDirs(next);
              }}
            >
              EXPAND ALL
            </button>
          </div>
          <div style={{ fontSize: 11 }}>
            <div
              style={{ cursor: 'pointer', padding: '3px 4px', fontWeight: cwd === '' ? 700 : 400 }}
              onClick={() => navigateTo('')}
            >
              [-] /app ({activeApp.name})
            </div>
            {allDirs.map((dir) => {
              const depth = dir.path.split('/').length;
              const parent = getParentDir(dir.path);
              if (parent && !expandedDirs[parent]) return null;
              const name = getBaseName(dir.path);
              return (
                <div
                  key={dir.path}
                  style={{
                    cursor: 'pointer',
                    padding: '3px 4px',
                    paddingLeft: depth * 12,
                    background: cwd === dir.path ? 'var(--surface-alt)' : undefined,
                    fontWeight: cwd === dir.path ? 700 : 400,
                  }}
                  onClick={() => {
                    setExpandedDirs((p) => ({ ...p, [dir.path]: !p[dir.path] }));
                    navigateTo(dir.path);
                  }}
                >
                  [{expandedDirs[dir.path] ? '-' : '+'}] {name}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right File Table */}
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              padding: '6px 12px',
              borderBottom: '1px solid var(--border)',
              background: 'var(--sidebar)',
            }}
          >
            <button className="btn secondary" onClick={() => navigateTo('')}>
              <i className="fa-solid fa-house fa-fw" /> HOME
            </button>
            <button
              className="btn secondary"
              disabled={!cwd}
              onClick={() => navigateTo(getParentDir(cwd))}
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
            <button className="btn secondary" onClick={() => setActiveSearch('')}>
              <i className="fa-solid fa-rotate-right fa-fw" /> RELOAD
            </button>
            <button className="btn secondary" onClick={() => setSelected(visibleEntries.map((e) => e.path))}>
              <i className="fa-solid fa-check-double fa-fw" /> SELECT ALL
            </button>
            <button className="btn secondary" onClick={() => setSelected([])}>
              <i className="fa-regular fa-square fa-fw" /> UNSELECT ALL
            </button>
            <button className="btn secondary" onClick={() => navigateTo('.trash')}>
              <i className="fa-solid fa-trash-can fa-fw" /> VIEW TRASH
            </button>
            <button className="btn danger" onClick={() => setModal({ kind: 'empty_trash' })}>
              <i className="fa-solid fa-dumpster-fire fa-fw" /> EMPTY TRASH
            </button>
          </div>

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
                  const displayName = activeSearch ? entry.path : getBaseName(entry.path);
                  const isChecked = selected.includes(entry.path);
                  return (
                    <tr
                      key={entry.path}
                      style={{ cursor: 'pointer', background: isChecked ? 'var(--surface-alt)' : undefined }}
                      onDoubleClick={() => (entry.type === 'dir' ? navigateTo(entry.path) : downloadFile(entry))}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setSelected([entry.path]);
                        setContextMenu({ x: e.clientX, y: e.clientY, node: entry });
                      }}
                    >
                      <td>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelect(entry.path)}
                          style={{ width: 'auto', margin: 0 }}
                        />
                      </td>
                      <td onClick={() => toggleSelect(entry.path)}>
                        <i
                          className={`fa-solid ${entry.type === 'dir' ? 'fa-folder' : 'fa-file-code'} fa-fw`}
                          style={{ marginRight: 6, color: entry.type === 'dir' ? 'var(--warn)' : 'var(--muted)' }}
                        />
                        <strong>{displayName}</strong>{' '}
                        {entry.passwordProtected && <span className="tag warn"><i className="fa-solid fa-lock" /> LOCKED</span>}
                      </td>
                      <td>{entry.type === 'dir' ? '4 KB' : `${entry.size} B`}</td>
                      <td>{entry.modifiedAt}</td>
                      <td style={{ color: 'var(--muted)' }}>{entry.mimeType}</td>
                      <td><code>{entry.permissions}</code></td>
                    </tr>
                  );
                })}
                {visibleEntries.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                      DIRECTORY IS EMPTY
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Real-time Code Editor + Auto Syntax Check */}
      {editingPath && (
        <div style={{ borderTop: '2px solid var(--border-strong)', background: 'var(--surface)' }}>
          <div className="panel-header">
            <div>
              <h3 className="panel-title">CODE EDITOR // {editingPath}</h3>
              <span style={{ fontSize: 10, color: syntax.valid ? 'var(--ok)' : 'var(--err)' }}>
                {syntax.valid ? '[SYNTAX OK]' : `[SYNTAX ERROR] ${syntax.error}`}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn"
                disabled={!syntax.valid}
                onClick={() => {
                  setNodes((p) =>
                    p.map((n) => (n.path === editingPath ? { ...n, content: editorCode, size: editorCode.length, modifiedAt: 'Just now' } : n)),
                  );
                  setEditorMsg(`Saved ${editingPath}`);
                }}
              >
                SAVE FILE
              </button>
              <button
                className="btn secondary"
                disabled={!syntax.valid}
                onClick={() => {
                  setNodes((p) =>
                    p.map((n) => (n.path === editingPath ? { ...n, content: editorCode, size: editorCode.length, modifiedAt: 'Just now' } : n)),
                  );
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
              rows={16}
              value={editorCode}
              onChange={(e) => {
                setEditorCode(e.target.value);
                setEditorMsg(null);
              }}
              style={{ fontFamily: 'inherit', fontSize: 12, lineHeight: 1.5, tabSize: 2, marginBottom: 0 }}
            />
          </div>
        </div>
      )}

      {/* Custom Monospace Modals (Zero native browser prompts) */}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h3 className="panel-title">
                {modal.kind === 'new_file' && 'NEW FILE'}
                {modal.kind === 'new_folder' && 'NEW FOLDER'}
                {modal.kind === 'rename' && `RENAME // ${getBaseName(modal.node.path)}`}
                {modal.kind === 'copy' && `COPY // ${getBaseName(modal.node.path)}`}
                {modal.kind === 'move' && `MOVE // ${getBaseName(modal.node.path)}`}
                {modal.kind === 'delete' && 'CONFIRM DELETE'}
                {modal.kind === 'empty_trash' && 'EMPTY TRASH'}
                {modal.kind === 'compress' && 'COMPRESS TO ARCHIVE'}
                {modal.kind === 'permissions' && `PERMISSIONS // ${getBaseName(modal.node.path)}`}
                {modal.kind === 'password_protect' && `PASSWORD PROTECT // ${getBaseName(modal.node.path)}`}
                {modal.kind === 'view' && `VIEW // ${modal.node.path}`}
                {modal.kind === 'settings' && 'FILE MANAGER SETTINGS'}
              </h3>
              <button className="btn secondary" onClick={() => setModal(null)}>ESC</button>
            </div>

            <div className="panel-body">
              {modal.kind === 'view' ? (
                <div className="log-box">{modal.node.content ?? '(empty file)'}</div>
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
                <form onSubmit={handleModalSubmit}>
                  {(modal.kind === 'new_file' || modal.kind === 'new_folder') && (
                    <>
                      <label>Name (in /app{cwd ? `/${cwd}` : ''})</label>
                      <input
                        autoFocus
                        required
                        placeholder={modal.kind === 'new_file' ? 'index.js' : 'components'}
                        value={modal.value}
                        onChange={(e) => setModal({ ...modal, value: e.target.value })}
                      />
                    </>
                  )}
                  {modal.kind === 'rename' && (
                    <>
                      <label>
                        New {modal.node.type === 'dir' ? 'Folder' : 'File'} Name
                        {getParentDir(modal.node.path) ? ` (inside /${getParentDir(modal.node.path)})` : ''}
                      </label>
                      <input
                        autoFocus
                        required
                        value={modal.value}
                        onChange={(e) => setModal({ ...modal, value: e.target.value })}
                      />
                    </>
                  )}
                  {(modal.kind === 'copy' || modal.kind === 'move' || modal.kind === 'compress') && (
                    <>
                      <label>
                        {modal.kind === 'compress' ? 'Archive Filename' : 'Destination Path (relative to /app)'}
                      </label>
                      <input
                        autoFocus
                        required
                        value={modal.value}
                        onChange={(e) => setModal({ ...modal, value: e.target.value })}
                      />
                    </>
                  )}
                  {modal.kind === 'permissions' && (
                    <>
                      <label>Octal Mode (e.g. 0755 or 0644)</label>
                      <input
                        autoFocus
                        required
                        value={modal.value}
                        onChange={(e) => setModal({ ...modal, value: e.target.value })}
                      />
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
                          <input
                            required
                            value={modal.username}
                            onChange={(e) => setModal({ ...modal, username: e.target.value })}
                          />
                          <label>Password</label>
                          <input
                            type="password"
                            required
                            value={modal.password}
                            onChange={(e) => setModal({ ...modal, password: e.target.value })}
                          />
                        </>
                      )}
                    </>
                  )}
                  {modal.kind === 'delete' && (
                    <p style={{ marginTop: 0 }}>
                      Move {modal.paths.length} selected item(s) to <code>.trash</code>?
                    </p>
                  )}
                  {modal.kind === 'empty_trash' && (
                    <p style={{ marginTop: 0 }}>
                      Permanently delete all files inside <code>.trash</code>? This cannot be undone.
                    </p>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                    <button type="button" className="btn secondary" onClick={() => setModal(null)}>CANCEL</button>
                    <button type="submit" className={modal.kind === 'delete' || modal.kind === 'empty_trash' ? 'btn danger' : 'btn'}>
                      {modal.kind === 'delete'
                        ? 'MOVE TO TRASH'
                        : modal.kind === 'empty_trash'
                          ? 'EMPTY TRASH'
                          : 'CONFIRM'}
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
          {contextMenu.node.type === 'dir' ? (
            <button
              className="context-menu-item"
              onClick={() => {
                navigateTo(contextMenu.node.path);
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
                  setModal({ kind: 'view', node: contextMenu.node });
                  setContextMenu(null);
                }}
              >
                <i className="fa-solid fa-eye fa-fw" /> View
              </button>
              <button
                className="context-menu-item"
                onClick={() => {
                  openEditor(contextMenu.node);
                  setContextMenu(null);
                }}
              >
                <i className="fa-solid fa-code fa-fw" /> Edit (Syntax Check)
              </button>
              <button
                className="context-menu-item"
                onClick={() => {
                  downloadFile(contextMenu.node);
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
              setModal({ kind: 'rename', node: contextMenu.node, value: getBaseName(contextMenu.node.path) });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-i-cursor fa-fw" /> Rename
          </button>
          <button
            className="context-menu-item"
            onClick={() => {
              setModal({ kind: 'copy', node: contextMenu.node, value: `${contextMenu.node.path}.copy` });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-copy fa-fw" /> Copy
          </button>
          <button
            className="context-menu-item"
            onClick={() => {
              setModal({ kind: 'move', node: contextMenu.node, value: contextMenu.node.path });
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
                node: contextMenu.node,
                enabled: Boolean(contextMenu.node.passwordProtected),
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
              setModal({ kind: 'permissions', node: contextMenu.node, value: contextMenu.node.permissions });
              setContextMenu(null);
            }}
          >
            <i className="fa-solid fa-key fa-fw" /> Permissions
          </button>
          <div className="context-menu-sep" />
          <button
            className="context-menu-item danger"
            onClick={() => {
              setModal({ kind: 'delete', paths: [contextMenu.node.path] });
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
