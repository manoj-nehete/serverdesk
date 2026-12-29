import React, { useEffect, useState } from 'react';

interface SyntaxDiag {
  line: number;
  column: number;
  message: string;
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

export function CodeEditorTab(props: { appId: string; filePath: string }) {
  const [encoding, setEncoding] = useState('utf-8');
  const [fontSize, setFontSize] = useState('13px');
  const [wordWrap, setWordWrap] = useState(false);
  const [mode, setMode] = useState(() =>
    props.filePath.endsWith('.json')
      ? 'JSON'
      : /\.(ts|tsx)$/.test(props.filePath)
        ? 'TypeScript'
        : /\.(js|mjs|cjs|jsx)$/.test(props.filePath)
          ? 'JavaScript'
          : 'Text',
  );
  const [findQuery, setFindQuery] = useState('');
  const [code, setCode] = useState('');
  const [syntax, setSyntax] = useState<{ valid: boolean; errors: SyntaxDiag[] }>({ valid: true, errors: [] });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFile = async () => {
    setError(null);
    try {
      const res = await api<{ content: string; syntax: { valid: boolean; errors: SyntaxDiag[] } }>(
        `/api/apps/${props.appId}/files/content?path=${encodeURIComponent(props.filePath)}`,
      );
      setCode(res.content);
      setSyntax(res.syntax);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load file');
    }
  };

  const saveChanges = async (redeploy = false) => {
    if (!syntax.valid) return;
    setError(null);
    try {
      await api(`/api/apps/${props.appId}/files/content`, {
        method: 'PUT',
        body: JSON.stringify({ path: props.filePath, content: code }),
      });
      if (redeploy) {
        await api(`/api/apps/${props.appId}/deploy`, { method: 'POST', body: '{}' });
        setStatusMsg(`Saved & queued redeploy (${new Date().toLocaleTimeString()})`);
      } else {
        setStatusMsg(`Saved changes (${new Date().toLocaleTimeString()})`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  useEffect(() => {
    const savedTheme = localStorage.getItem('sd_theme') === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    void loadFile();
  }, [props.appId, props.filePath]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveChanges(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [code, syntax.valid]);

  const lineCount = Math.max(code.split('\n').length, 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg)' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '8px 14px',
          background: 'var(--sidebar)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 11 }}>EDITING:</strong>
          <input
            readOnly
            value={`/app/${props.filePath}`}
            style={{ width: 260, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
          />
          <strong style={{ fontSize: 11 }}>ENCODING:</strong>
          <select
            value={encoding}
            onChange={(e) => setEncoding(e.target.value)}
            style={{ width: 96, marginBottom: 0, padding: '4px 6px', fontSize: 11 }}
          >
            <option value="utf-8">utf-8</option>
            <option value="ascii">ascii</option>
            <option value="latin1">latin1</option>
          </select>
          <button className="btn secondary" onClick={() => void loadFile()}>
            RE-OPEN
          </button>
          <span style={{ fontSize: 11, fontWeight: 600, color: syntax.valid ? 'var(--ok)' : 'var(--err)' }}>
            {syntax.valid
              ? '[SYNTAX OK]'
              : `[SYNTAX ERROR] L${syntax.errors[0]?.line}:${syntax.errors[0]?.column} ${syntax.errors[0]?.message}`}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {statusMsg && <span style={{ fontSize: 11, color: 'var(--ok)' }}>{statusMsg}</span>}
          {error && <span style={{ fontSize: 11, color: 'var(--err)' }}>{error}</span>}
          <button className="btn" disabled={!syntax.valid} onClick={() => void saveChanges(false)}>
            SAVE CHANGES
          </button>
          <button className="btn secondary" disabled={!syntax.valid} onClick={() => void saveChanges(true)}>
            SAVE &amp; REDEPLOY
          </button>
          <button className="btn secondary" onClick={() => window.close()}>
            CLOSE
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '6px 14px',
          background: 'var(--surface-alt)',
          borderBottom: '1px solid var(--border)',
          fontSize: 11,
        }}
      >
        <span style={{ color: 'var(--muted)' }}>SHORTCUTS: ⌘S / CTRL+S TO SAVE</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            placeholder="Find in file..."
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            style={{ width: 150, marginBottom: 0, padding: '3px 8px', fontSize: 11 }}
          />
          <button className="btn secondary" onClick={() => setWordWrap((w) => !w)}>
            WRAP: {wordWrap ? 'ON' : 'OFF'}
          </button>
          <select
            value={fontSize}
            onChange={(e) => setFontSize(e.target.value)}
            style={{ width: 78, marginBottom: 0, padding: '3px 6px', fontSize: 11 }}
          >
            <option value="12px">12px</option>
            <option value="13px">13px</option>
            <option value="14px">14px</option>
            <option value="16px">16px</option>
          </select>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            style={{ width: 115, marginBottom: 0, padding: '3px 6px', fontSize: 11 }}
          >
            <option value="JavaScript">JavaScript</option>
            <option value="TypeScript">TypeScript</option>
            <option value="JSON">JSON</option>
            <option value="Text">Text</option>
          </select>
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', background: 'var(--surface)' }}>
        <div
          style={{
            width: 52,
            padding: '12px 8px',
            textAlign: 'right',
            color: 'var(--muted)',
            background: 'var(--sidebar)',
            borderRight: '1px solid var(--border)',
            fontSize,
            lineHeight: 1.55,
            userSelect: 'none',
            overflow: 'hidden',
          }}
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx + 1}>{idx + 1}</div>
          ))}
        </div>
        <textarea
          value={code}
          onChange={async (e) => {
            const next = e.target.value;
            setCode(next);
            setStatusMsg(null);
            try {
              const res = await api<{ valid: boolean; errors: SyntaxDiag[] }>(
                `/api/apps/${props.appId}/files/check-syntax`,
                { method: 'POST', body: JSON.stringify({ path: props.filePath, content: next }) },
              );
              setSyntax(res);
            } catch {
              // ignore transient error
            }
          }}
          spellCheck={false}
          style={{
            flex: 1,
            border: 'none',
            margin: 0,
            padding: '12px 14px',
            background: 'transparent',
            color: 'var(--text)',
            fontFamily: 'inherit',
            fontSize,
            lineHeight: 1.55,
            resize: 'none',
            whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
            overflow: 'auto',
            tabSize: 2,
          }}
        />
      </div>
    </div>
  );
}
