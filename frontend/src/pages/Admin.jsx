import { useEffect, useState } from 'react';
import { MANUFACTURERS } from '../../../shared/manufacturers.js';
import { VERIFICATION_STATUSES, STATUS_LABEL, methodLabel } from '../../../shared/status.js';
import { api } from '../services/api.js';
import { useApi } from '../services/hooks.js';
import { fmtDate } from '../services/util.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Card, ErrorBox, Field, Loader, Notice, PageHeader, useToast, VerifyBadge } from '../components/ui.jsx';

const FIELDS = { brand: 'Manufacturer', model: 'Model', serial_number: 'Serial number', product_number: 'Product number / Service Tag', processor: 'Processor', ram: 'RAM', storage: 'Storage', os: 'Operating system', purchase_date: 'Purchase date', warranty_info: 'Warranty (owner supplied)' };
const LOOKUP = Object.fromEntries(MANUFACTURERS.map(([name, , url]) => [name, url]));
const FLAG_TEXT = { SERIAL_PREVIOUSLY_REJECTED: 'Serial number was rejected before', DOCUMENT_REUSED_ON_OTHER_SERIAL: 'Document reused on a different serial number', PURCHASE_BEFORE_SHIP_DATE: 'Purchase date earlier than manufacturer ship date' };

function DocPreview({ doc }) {
  const [url, setUrl] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { let u; api.blobUrl(`/documents/${doc.id}`).then((x) => { u = x; setUrl(x); }).catch((e) => setErr(e.message)); return () => u && URL.revokeObjectURL(u); }, [doc.id]);
  if (err) return <p className="err small">{err}</p>;
  if (!url) return <p className="muted small">Loading {doc.kind}…</p>;
  return <div className="doc-preview"><div className="small muted">{doc.kind === 'label' ? 'Laptop label photo' : 'Invoice'} · {doc.mime}{doc.width ? ` · ${doc.width}x${doc.height}` : ''} · uploaded {fmtDate(doc.created_at)}</div>{doc.mime.startsWith('image/') ? <img src={url} alt={doc.kind} style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 8 }} /> : <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer">Open PDF</a>}</div>;
}

function Review({ id, onDone }) {
  const { data, error, reload } = useApi(`/admin/registrations/${id}`);
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const toast = useToast();
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loader />;
  const act = async (action) => {
    if (action !== 'REQUEST_INFO' && !window.confirm(`${action === 'APPROVE' ? 'Approve' : 'Reject'} this registration?`)) return;
    setBusy(true);
    try { await api.post(`/admin/registrations/${id}/review`, { action, reason }); toast.success('Decision recorded'); setReason(''); reload(); onDone(); }
    catch (e) { toast.error(e.fieldErrors?.().reason || e.message); } finally { setBusy(false); }
  };
  const d = data.device, o = data.owner;
  const missing = !data.evidence.invoice || !data.evidence.label;
  const ok = reason.trim().length >= 10;
  return (
    <Card data-testid="review-panel">
      <div className="card-head"><h2>{d.nickname}</h2><VerifyBadge device={d} /></div>
      <p className="muted"><strong>Reason:</strong> {d.verification_reason}</p>
      {data.device.flags?.map((f) => <Notice key={f} kind="warn">{FLAG_TEXT[f] || f}</Notice>)}
      <h3>Owner</h3>
      <dl className="kv"><dt>Name</dt><dd>{o.display_name}</dd><dt>Email</dt><dd>{o.email}</dd><dt>Phone</dt><dd>{o.phone || '—'}</dd><dt>Organization</dt><dd>{o.organization || '—'}</dd><dt>Account created</dt><dd>{fmtDate(o.registered_at)}</dd></dl>
      <h3>Laptop</h3>
      <dl className="kv">{Object.entries(FIELDS).flatMap(([k, label]) => [<dt key={k}>{label}</dt>, <dd key={`${k}v`}>{d[k] || '—'}</dd>])}<dt>Verification method</dt><dd>{methodLabel(d.verification_method, d.verification_status)}</dd><dt>Verification date</dt><dd>{fmtDate(d.verification_date)}</dd></dl>
      {LOOKUP[d.brand] && <p><a href={LOOKUP[d.brand]} target="_blank" rel="noreferrer">Check serial {d.serial_number} on the {d.brand} website</a></p>}
      <h3>Evidence</h3>
      {missing && <Notice kind="warn">Missing: {[!data.evidence.invoice && 'invoice', !data.evidence.label && 'label photo'].filter(Boolean).join(' and ')}. Approval is blocked until both are on file.</Notice>}
      {data.documents.map((x) => <DocPreview key={x.id} doc={x} />)}
      <h3 style={{ marginTop: 14 }}>Manufacturer API responses</h3>
      {data.checks.length ? data.checks.map((c) => <details key={c.id} open><summary><strong>{c.provider}: {c.outcome}</strong> <span className="small muted">{fmtDate(c.created_at)}</span></summary><p className="small muted">{c.reason} {c.request_summary && `(${c.request_summary})`}</p><pre className="small" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 220, overflow: 'auto' }}>{JSON.stringify(c.response, null, 2)}</pre></details>) : <p className="muted">No manufacturer API call was made. This brand has no official API integrated, so this registration relies on document evidence and your review.</p>}
      <h3 style={{ marginTop: 14 }}>Verification history</h3>
      {data.history.map((h, i) => <div className="list-row" key={i}><div className="grow"><strong>{h.to_status.replace('_', ' ')}</strong> {h.method && <span className="small muted">by {methodLabel(h.method)}</span>}<div className="small muted">{h.reason}</div></div><span className="small muted">{fmtDate(h.created_at)}</span></div>)}
      <Notice kind="warn">Approval is recorded as administrator manual review with your name in the audit log. Check the invoice, the label and the manufacturer website first.</Notice>
      <Field label="Reason for your decision (required, 10+ characters)"><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Decision reason" /></Field>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn btn-primary" disabled={busy || !ok || missing} onClick={() => act('APPROVE')}>Approve</button>
        <button className="btn btn-danger" disabled={busy || !ok} onClick={() => act('REJECT')}>Reject</button>
        <button className="btn" disabled={busy || !ok} onClick={() => act('REQUEST_INFO')}>Request additional information</button>
      </div>
    </Card>
  );
}

function Overview() {
  const { data, error } = useApi('/admin/overview', { interval: 30000 });
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loader />;
  const stat = (label, v, cls = '') => <Card className={`stat ${cls}`} key={label}><div className="label">{label}</div><div className="value">{v}</div></Card>;
  return (
    <>
      <div className="grid cols-4 stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }} data-testid="admin-stats">
        {stat('Total users', data.counts.users)}{stat('Registered devices', data.counts.devices)}{stat('Pending reviews', data.pending_reviews, 'warn')}{stat('Active agents', data.counts.agents_active)}
        {VERIFICATION_STATUSES.map((s) => stat(STATUS_LABEL[s], data.verification[s], s === 'FAILED' || s === 'REJECTED' ? 'danger' : ''))}
      </div>
      <div className="grid cols-2">
        <Card><h2>System health</h2><dl className="kv"><dt>Database</dt><dd><span className={`badge ${data.health.database === 'OK' ? 'ok' : 'danger'}`}>{data.health.database}</span></dd><dt>Server time</dt><dd>{fmtDate(data.health.server_time)}</dd><dt>Uptime</dt><dd>{Math.round(data.health.uptime_seconds / 60)} min</dd><dt>Runtime</dt><dd>{data.health.node}</dd></dl>
          <details><summary>Manufacturer API health</summary>{data.api_health.map((m) => <div className="list-row" key={m.name}><div className="grow">{m.label}</div><span className="small muted">{m.status}</span></div>)}</details></Card>
        <Card><h2>Recent device registrations</h2>{data.recent_devices.length ? data.recent_devices.map((x) => <div className="list-row" key={x.id}><div className="grow"><strong>{x.brand} {x.model}</strong><div className="small muted">{x.owner_email} · {fmtDate(x.created_at)}</div></div><span className="badge neutral">{x.verification_status.replace('_', ' ')}</span></div>) : <p className="muted">None yet.</p>}</Card>
      </div>
      <div className="grid cols-2">
        <Card><h2>Failed verification records</h2>{data.failed_records.length ? data.failed_records.map((x) => <div className="list-row" key={x.id}><div className="grow"><strong>{x.brand} {x.serial_number}</strong><div className="small muted">{x.owner_email}: {x.verification_reason}</div></div><span className="badge danger">{x.verification_status}</span></div>) : <p className="muted">None.</p>}</Card>
        <Card><h2>Recent audit log</h2>{data.recent_audit.length ? data.recent_audit.map((a) => <div className="list-row" key={a.id}><div className="grow"><strong>{a.action}</strong><div className="small muted">{a.user_email || 'system'}{a.detail ? ` · ${a.detail}` : ''}</div></div><span className="small muted">{fmtDate(a.created_at)}</span></div>) : <p className="muted">No entries.</p>}</Card>
      </div>
    </>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const [status, setStatus] = useState('MANUAL_REVIEW'); const [id, setId] = useState(null);
  const { data, error, reload } = useApi(user.is_admin ? `/admin/registrations?status=${status}` : null);
  if (!user.is_admin) return <div className="stack"><PageHeader title="Administration" /><Notice kind="warn">Administrator access is required.</Notice></div>;
  return (
    <div className="stack">
      <PageHeader title="Administration" subtitle="Verification review, system health and audit history. All numbers come from the database." />
      <Overview />
      <h2>Registration queue</h2>
      <div className="row gap-s">{VERIFICATION_STATUSES.map((s) => <button key={s} className={`btn btn-sm ${s === status ? 'btn-primary' : ''}`} onClick={() => { setStatus(s); setId(null); }}>{STATUS_LABEL[s]}</button>)}</div>
      <ErrorBox error={error} />
      <Card>{data?.length ? data.map((d) => <div className="list-row" key={d.id}><div className="grow"><strong>{d.brand} {d.model}</strong><div className="small muted">{d.serial_number}, {d.owner_email}{d.flags?.length ? ` · ⚠ ${d.flags.length} flag(s)` : ''}{!(d.evidence.invoice && d.evidence.label) ? ' · evidence missing' : ''}</div></div><button className="btn btn-sm" onClick={() => setId(d.id)}>Review</button></div>) : <p className="muted">Nothing in this list.</p>}</Card>
      {id && <Review key={id} id={id} onDone={reload} />}
    </div>
  );
}
