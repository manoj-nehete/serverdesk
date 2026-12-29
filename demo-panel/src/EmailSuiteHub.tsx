import React, { useState } from 'react';

export type EmailSuiteSection = 'mail-deliverability' | 'mail-routing' | 'mail-filters' | 'mail-import';

export function DemoEmailSuiteHub(props: {
  section: EmailSuiteSection;
  mailboxes: { id: string; email: string; domain: string; quota: string }[];
  setToast: (m: string) => void;
}) {
  const [delivDomain, setDelivDomain] = useState('acme.com');
  const [delivRecords, setDelivRecords] = useState([
    { type: 'MX', host: '@', value: '0 mail.acme.com', status: 'VALID' },
    { type: 'TXT (SPF)', host: '@', value: 'v=spf1 +a +mx +ip4:85.17.61.144 ~all', status: 'VALID' },
    { type: 'TXT (DKIM)', host: 'default._domainkey.acme.com', value: 'v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAserverdesk2048DKIM...', status: 'VALID' },
    { type: 'TXT (DMARC)', host: '_dmarc.acme.com', value: 'v=DMARC1; p=quarantine; rua=mailto:dmarc@acme.com; adkim=r; aspf=r; pct=100', status: 'VALID' },
    { type: 'PTR (Reverse DNS)', host: '85.17.61.144', value: 'mail.acme.com', status: 'VALID' },
  ]);

  const [forwarders, setForwarders] = useState([
    { id: 'fw-1', address: 'sales@acme.com', goto: 'alex@acme.com' },
  ]);
  const [fwForm, setFwForm] = useState({ address: '', goto: '' });
  const [catchAllMode, setCatchAllMode] = useState<'discard' | 'forward'>('discard');
  const [catchAllTarget, setCatchAllTarget] = useState('hello@acme.com');
  const [routingMode, setRoutingMode] = useState<'local' | 'backup' | 'remote'>('local');

  const [spamScore, setSpamScore] = useState(5);
  const [autoDeleteSpam, setAutoDeleteSpam] = useState(false);
  const [filters, setFilters] = useState([
    { id: 'flt-1', name: 'Block Phishing Subjects', field: 'Subject', op: 'contains', value: 'urgent wire', action: 'Discard Message' },
  ]);
  const [fltForm, setFltForm] = useState({ name: '', field: 'Subject', op: 'contains', value: '', action: 'Move to Spam' });

  const [importFile, setImportFile] = useState('');

  if (props.section === 'mail-deliverability') {
    return (
      <div className="panel">
        <div className="panel-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 className="panel-title">EMAIL DELIVERABILITY // MANDATORY DEFAULT DNS (DKIM, SPF, DMARC, PTR)</h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              value={delivDomain}
              onChange={(e) => setDelivDomain(e.target.value)}
              style={{ width: 180, marginBottom: 0, padding: '4px 8px', fontSize: 11 }}
            />
            <button
              className="btn"
              onClick={() => {
                setDelivRecords([
                  { type: 'MX', host: '@', value: `0 mail.${delivDomain}`, status: 'VALID' },
                  { type: 'TXT (SPF)', host: '@', value: 'v=spf1 +a +mx +ip4:85.17.61.144 ~all', status: 'VALID' },
                  { type: 'TXT (DKIM)', host: `default._domainkey.${delivDomain}`, value: 'v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAserverdesk2048DKIM...', status: 'VALID' },
                  { type: 'TXT (DMARC)', host: `_dmarc.${delivDomain}`, value: `v=DMARC1; p=quarantine; rua=mailto:dmarc@${delivDomain}; adkim=r; aspf=r; pct=100`, status: 'VALID' },
                  { type: 'PTR (Reverse DNS)', host: '85.17.61.144', value: `mail.${delivDomain}`, status: 'VALID' },
                ]);
                props.setToast(`Verified MX, SPF, DKIM, DMARC & Reverse DNS (PTR) for ${delivDomain}`);
              }}
            >
              <i className="fa-solid fa-rotate fa-fw" /> CHECK DNS
            </button>
          </div>
        </div>
        <div className="panel-body">
          <p style={{ color: 'var(--muted)', marginBottom: 12 }}>
            Add all mandatory DNS records below to your domain&apos;s DNS zone (and Reverse DNS PTR at your VPS/Dedicated provider) to keep email protected against spoofing and spam folders.
          </p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>RECORD</th><th>HOST / NAME</th><th>MANDATORY VALUE (COPY TO DNS)</th><th>STATUS</th><th>COPY</th></tr></thead>
              <tbody>
                {delivRecords.map((r) => (
                  <tr key={r.type}>
                    <td><strong>{r.type}</strong></td>
                    <td><code>{r.host}</code></td>
                    <td style={{ maxWidth: 380, whiteSpace: 'normal', wordBreak: 'break-all', overflowWrap: 'anywhere' }}>
                      <code style={{ whiteSpace: 'normal', wordBreak: 'break-all' }}>{r.value}</code>
                    </td>
                    <td><span className="tag ok">{r.status}</span></td>
                    <td>
                      <button
                        className="btn secondary"
                        onClick={() => {
                          void navigator.clipboard?.writeText(r.value);
                          props.setToast(`Copied ${r.type} record`);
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
        </div>
      </div>
    );
  }

  if (props.section === 'mail-routing') {
    return (
      <>
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">EMAIL FORWARDERS</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setForwarders((p) => [{ id: `fw-${Date.now()}`, ...fwForm }, ...p]);
                setFwForm({ address: '', goto: '' });
                props.setToast('Added email forwarder');
              }}
            >
              <div className="grid-2">
                <div><label>Address to Forward</label><input type="email" required placeholder="info@acme.com" value={fwForm.address} onChange={(e) => setFwForm({ ...fwForm, address: e.target.value })} /></div>
                <div><label>Forward Destination</label><input type="email" required placeholder="team@acme.com" value={fwForm.goto} onChange={(e) => setFwForm({ ...fwForm, goto: e.target.value })} /></div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ ADD FORWARDER</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>SOURCE ADDRESS</th><th>FORWARDS TO</th><th>ACTION</th></tr></thead>
              <tbody>
                {forwarders.map((f) => (
                  <tr key={f.id}>
                    <td>{f.address}</td><td>{f.goto}</td>
                    <td><button className="btn danger" onClick={() => setForwarders((p) => p.filter((x) => x.id !== f.id))}>DELETE</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid-2">
          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">DEFAULT ADDRESS (CATCH-ALL)</h3></div>
            <div className="panel-body">
              <label>Unrouted Mail Action</label>
              <select value={catchAllMode} onChange={(e) => setCatchAllMode(e.target.value as 'discard' | 'forward')}>
                <option value="discard">Discard with failure error (Recommended)</option>
                <option value="forward">Forward to Email Address</option>
              </select>
              {catchAllMode === 'forward' && (
                <>
                  <label>Catch-All Target Email</label>
                  <input value={catchAllTarget} onChange={(e) => setCatchAllTarget(e.target.value)} />
                </>
              )}
              <div className="form-actions"><button className="btn" onClick={() => props.setToast('Saved Default Address policy')}>SAVE DEFAULT ADDRESS</button></div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header"><h3 className="panel-title">EMAIL ROUTING (MX EXCHANGER)</h3></div>
            <div className="panel-body">
              <label>Routing Mode</label>
              <select value={routingMode} onChange={(e) => setRoutingMode(e.target.value as 'local' | 'backup' | 'remote')}>
                <option value="local">Local Mail Exchanger (Hosted on ServerDesk)</option>
                <option value="backup">Backup Mail Exchanger</option>
                <option value="remote">Remote Mail Exchanger (Google Workspace / M365)</option>
              </select>
              <div className="form-actions"><button className="btn" onClick={() => props.setToast(`Updated Email Routing -> ${routingMode.toUpperCase()}`)}>SAVE ROUTING</button></div>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (props.section === 'mail-filters') {
    return (
      <>
        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">SPAM FILTERS (SPAMASSASSIN)</h3></div>
          <div className="panel-body">
            <div className="grid-2">
              <div>
                <label>Spam Threshold Score (Lower = Stricter, Default: 5)</label>
                <input type="number" min={1} max={10} value={spamScore} onChange={(e) => setSpamScore(Number(e.target.value))} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', paddingTop: 18 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, margin: 0, cursor: 'pointer' }}>
                  <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={autoDeleteSpam} onChange={(e) => setAutoDeleteSpam(e.target.checked)} />
                  AUTO-DELETE SPAM ABOVE SCORE {spamScore}
                </label>
              </div>
            </div>
            <div className="form-actions"><button className="btn" onClick={() => props.setToast(`Saved Spam Filter threshold (${spamScore})`)}>SAVE SPAM SETTINGS</button></div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h3 className="panel-title">GLOBAL &amp; ACCOUNT EMAIL FILTERS</h3></div>
          <div className="panel-body" style={{ borderBottom: '1px solid var(--border)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFilters((p) => [{ id: `flt-${Date.now()}`, ...fltForm }, ...p]);
                setFltForm({ ...fltForm, name: '', value: '' });
                props.setToast('Created email filter rule');
              }}
            >
              <div className="grid-2">
                <div><label>Filter Name</label><input required placeholder="Block Promo" value={fltForm.name} onChange={(e) => setFltForm({ ...fltForm, name: e.target.value })} /></div>
                <div>
                  <label>Rule Field</label>
                  <select value={fltForm.field} onChange={(e) => setFltForm({ ...fltForm, field: e.target.value })}>
                    <option value="Subject">Subject</option>
                    <option value="From">From</option>
                    <option value="Body">Body</option>
                  </select>
                </div>
                <div><label>Contains Value</label><input required placeholder="keyword..." value={fltForm.value} onChange={(e) => setFltForm({ ...fltForm, value: e.target.value })} /></div>
                <div>
                  <label>Action</label>
                  <select value={fltForm.action} onChange={(e) => setFltForm({ ...fltForm, action: e.target.value })}>
                    <option value="Move to Spam">Move to Spam</option>
                    <option value="Discard Message">Discard Message</option>
                    <option value="Redirect to Email">Redirect to Email</option>
                  </select>
                </div>
              </div>
              <div className="form-actions"><button type="submit" className="btn">+ ADD FILTER RULE</button></div>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>FILTER</th><th>RULE</th><th>ACTION</th></tr></thead>
              <tbody>
                {filters.map((f) => <tr key={f.id}><td><strong>{f.name}</strong></td><td>{f.field} {f.op} &ldquo;{f.value}&rdquo;</td><td>{f.action}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">ADDRESS IMPORTER (BULK CSV / EXCEL)</h3></div>
        <div className="panel-body">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              props.setToast(`Imported email accounts/forwarders from ${importFile || 'addresses.csv'}`);
              setImportFile('');
            }}
          >
            <div className="grid-2">
              <div>
                <label>Import File (.csv, .xls, .xlsx)</label>
                <input type="file" required accept=".csv,.xls,.xlsx" onChange={(e) => setImportFile(e.target.files?.[0]?.name ?? '')} />
              </div>
            </div>
            <div className="form-actions"><button type="submit" className="btn"><i className="fa-solid fa-file-import fa-fw" /> IMPORT ADDRESSES</button></div>
          </form>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header"><h3 className="panel-title">EMAIL DISK USAGE</h3></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>MAILBOX</th><th>INBOX / SENT</th><th>SPAM / TRASH</th><th>QUOTA</th><th>ACTION</th></tr></thead>
            <tbody>
              {props.mailboxes.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.email}</strong></td>
                  <td>142 MB</td>
                  <td>18 MB</td>
                  <td>{m.quota}</td>
                  <td><button className="btn secondary" onClick={() => props.setToast(`Purged Trash & Spam for ${m.email} (freed 18 MB)`)}>PURGE TRASH &amp; SPAM</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
