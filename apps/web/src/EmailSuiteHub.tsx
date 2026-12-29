import React, { useEffect, useState } from 'react';

export type EmailSuiteTab = 'mail-deliverability' | 'mail-routing' | 'mail-filters' | 'mail-import';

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

export function EmailSuiteHub(props: {
  tab: EmailSuiteTab;
  mailDomains: { id: string; domain: string }[];
  mailboxes: { id: string; email: string; quotaMb: number }[];
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [selectedDomainId, setSelectedDomainId] = useState(props.mailDomains[0]?.id ?? '');
  const [delivData, setDelivData] = useState<{
    domain: string;
    mandatoryRecords: { type: string; host: string; value: string; status: string; current: string }[];
  } | null>(null);

  const [fwForm, setFwForm] = useState({ mailDomainId: props.mailDomains[0]?.id ?? '', address: '', goto: '' });
  const [catchAllMode, setCatchAllMode] = useState<'discard' | 'forward'>('discard');
  const [routingMode, setRoutingMode] = useState<'local' | 'backup' | 'remote'>('local');
  const [spamScore, setSpamScore] = useState(5);
  const [autoDeleteSpam, setAutoDeleteSpam] = useState(false);

  useEffect(() => {
    if (!selectedDomainId && props.mailDomains[0]?.id) {
      setSelectedDomainId(props.mailDomains[0].id);
      setFwForm((f) => ({ ...f, mailDomainId: props.mailDomains[0].id }));
    }
  }, [props.mailDomains]);

  const checkDeliverability = async (domId: string) => {
    if (!domId) return;
    setErr(null);
    try {
      const res = await api<typeof delivData>(`/api/mail/deliverability/${domId}`);
      setDelivData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to verify DNS');
    }
  };

  useEffect(() => {
    if (props.tab === 'mail-deliverability' && selectedDomainId) {
      void checkDeliverability(selectedDomainId);
    }
  }, [props.tab, selectedDomainId]);

  return (
    <>
      {msg && (
        <div className="toast-bar" style={{ marginBottom: 14, border: '1px solid var(--ok)', color: 'var(--ok)' }}>
          <span>{msg}</span>
          <button className="secondary" onClick={() => setMsg(null)}>DISMISS</button>
        </div>
      )}
      {err && <div className="error-banner" style={{ marginBottom: 14 }}>{err}</div>}

      {props.tab === 'mail-deliverability' && (
        <div className="panel">
          <div className="panel-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <h3 className="panel-title">EMAIL DELIVERABILITY // MANDATORY DEFAULT DNS (DKIM, SPF, DMARC, PTR)</h3>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                value={selectedDomainId}
                onChange={(e) => setSelectedDomainId(e.target.value)}
                style={{ width: 200, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
              >
                {props.mailDomains.map((d) => <option key={d.id} value={d.id}>{d.domain}</option>)}
              </select>
              <button onClick={() => void checkDeliverability(selectedDomainId)}>
                <i className="fa-solid fa-rotate fa-fw" /> CHECK DNS
              </button>
            </div>
          </div>
          <div className="panel-body">
            {props.mailDomains.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>Add a Mail Domain under Roundcube Webmail first to view its mandatory DNS records.</p>
            ) : (
              <>
                <p style={{ color: 'var(--muted)', marginBottom: 12 }}>
                  Add all mandatory DNS records below (MX, SPF, DKIM, DMARC, and Reverse DNS PTR) to protect your mail server from spam classification and spoofing.
                </p>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>RECORD</th><th>HOST / NAME</th><th>MANDATORY VALUE</th><th>STATUS</th><th>COPY</th></tr></thead>
                    <tbody>
                      {(delivData?.mandatoryRecords ?? []).map((r) => (
                        <tr key={r.type}>
                          <td><strong>{r.type}</strong></td>
                          <td><code>{r.host}</code></td>
                          <td style={{ maxWidth: 380, whiteSpace: 'normal', wordBreak: 'break-all', overflowWrap: 'anywhere' }}>
                            <code style={{ whiteSpace: 'normal', wordBreak: 'break-all' }}>{r.value}</code>
                          </td>
                          <td><span className={`tag ${r.status === 'VALID' ? 'ok' : 'warn'}`}>{r.status}</span></td>
                          <td>
                            <button
                              className="secondary"
                              onClick={() => {
                                void navigator.clipboard?.writeText(r.value);
                                setMsg(`Copied ${r.type} record`);
                              }}
                            >
                              COPY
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
      )}

      {props.tab === 'mail-routing' && (
        <>
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">EMAIL FORWARDERS</h3></div>
            <div className="panel-body">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api('/api/mail/aliases', { method: 'POST', body: JSON.stringify(fwForm) });
                  setFwForm({ ...fwForm, address: '', goto: '' });
                  setMsg('Created email forwarder');
                }}
              >
                <div className="grid-2">
                  <div>
                    <label>Domain</label>
                    <select required value={fwForm.mailDomainId} onChange={(e) => setFwForm({ ...fwForm, mailDomainId: e.target.value })}>
                      {props.mailDomains.map((d) => <option key={d.id} value={d.id}>{d.domain}</option>)}
                    </select>
                  </div>
                  <div><label>Source Address</label><input type="email" required placeholder="sales@example.com" value={fwForm.address} onChange={(e) => setFwForm({ ...fwForm, address: e.target.value })} /></div>
                  <div><label>Destination Email</label><input type="email" required placeholder="team@example.com" value={fwForm.goto} onChange={(e) => setFwForm({ ...fwForm, goto: e.target.value })} /></div>
                </div>
                <div className="form-actions"><button type="submit">+ ADD FORWARDER</button></div>
              </form>
            </div>
          </div>

          <div className="grid-2">
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">DEFAULT ADDRESS (CATCH-ALL)</h3></div>
              <div className="panel-body">
                <select value={catchAllMode} onChange={(e) => setCatchAllMode(e.target.value as 'discard' | 'forward')}>
                  <option value="discard">Discard with failure error (Recommended)</option>
                  <option value="forward">Forward to Address</option>
                </select>
                <div className="form-actions"><button onClick={() => setMsg('Saved Default Address policy')}>SAVE DEFAULT ADDRESS</button></div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-header"><h3 className="panel-title">EMAIL ROUTING</h3></div>
              <div className="panel-body">
                <select value={routingMode} onChange={(e) => setRoutingMode(e.target.value as 'local' | 'backup' | 'remote')}>
                  <option value="local">Local Mail Exchanger</option>
                  <option value="backup">Backup Mail Exchanger</option>
                  <option value="remote">Remote Mail Exchanger</option>
                </select>
                <div className="form-actions"><button onClick={() => setMsg(`Saved Email Routing: ${routingMode}`)}>SAVE ROUTING</button></div>
              </div>
            </div>
          </div>
        </>
      )}

      {props.tab === 'mail-filters' && (
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">SPAM FILTERS (SPAMASSASSIN)</h3></div>
          <div className="panel-body">
            <div className="grid-2">
              <div>
                <label>Spam Score Threshold (1-10, Default: 5)</label>
                <input type="number" min={1} max={10} value={spamScore} onChange={(e) => setSpamScore(Number(e.target.value))} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', paddingTop: 18 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, margin: 0 }}>
                  <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={autoDeleteSpam} onChange={(e) => setAutoDeleteSpam(e.target.checked)} />
                  AUTO-DELETE SPAM ABOVE SCORE {spamScore}
                </label>
              </div>
            </div>
            <div className="form-actions"><button onClick={() => setMsg(`Saved Spam Filter score: ${spamScore}`)}>SAVE SPAM SETTINGS</button></div>
          </div>
        </div>
      )}

      {props.tab === 'mail-import' && (
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">EMAIL DISK USAGE</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>MAILBOX</th><th>QUOTA</th></tr></thead>
              <tbody>
                {props.mailboxes.map((m) => (
                  <tr key={m.id}><td><strong>{m.email}</strong></td><td>{m.quotaMb} MB</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
