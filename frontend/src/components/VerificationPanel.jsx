import { methodLabel } from '../../../shared/status.js';
import { api } from '../services/api.js';
import { useApi } from '../services/hooks.js';
import { fmtDate } from '../services/util.js';
import { Card, Notice, useToast, VerifyBadge, VERIFY_MESSAGE } from './ui.jsx';

const FLAG_TEXT = { SERIAL_PREVIOUSLY_REJECTED: 'This serial number was rejected before.', DOCUMENT_REUSED_ON_OTHER_SERIAL: 'A document was already used for a different serial number.', PURCHASE_BEFORE_SHIP_DATE: 'Purchase date is earlier than the manufacturer ship date.' };

export function Evidence({ documents = [], history = [], onPreview }) {
  const toast = useToast();
  return (
    <>
      <h3>Documents</h3>
      {documents.length ? <div className="row gap-s">{documents.map((x) => <button key={x.id} className="btn btn-sm" onClick={() => api.download(`/documents/${x.id}`, `${x.kind}.${x.mime.split('/')[1]}`).catch((e) => toast.error(e.message))}>Download {x.kind === 'label' ? 'label photo' : x.kind}{x.width ? ` (${x.width}x${x.height})` : ''}</button>)}</div> : <p className="muted">None uploaded.</p>}
      <h3 style={{ marginTop: 14 }}>Verification history</h3>
      {history.length ? history.map((h, i) => <div className="list-row" key={i}><div className="grow"><strong>{h.to_status.replace('_', ' ')}</strong> {h.method && <span className="small muted">by {methodLabel(h.method)}</span>}<div className="small muted">{h.reason}</div></div><span className="small muted">{fmtDate(h.created_at)}</span></div>) : <p className="muted">No history.</p>}
    </>
  );
}

export default function VerificationPanel({ device, onChange }) {
  const toast = useToast();
  const { data, reload } = useApi(device.is_demo ? null : `/devices/${device.id}/verification`);
  if (device.is_demo) return null;
  const s = device.verification_status;
  const done = () => { reload(); onChange(); };
  const review = async () => { try { await api.post(`/devices/${device.id}/request-review`); toast.success('Sent for manual review'); done(); } catch (e) { toast.error(e.message); } };
  const upload = async (kind, file) => { if (!file) return; try { const r = await api.upload(`/devices/${device.id}/documents?kind=${kind}`, file); const j = await r.json(); toast.success(j.data?.flagged ? 'Uploaded, but flagged for the administrator' : 'Document uploaded'); done(); } catch (e) { toast.error(e.message); } };
  const resp = device.manufacturer_response;
  return (
    <Card>
      <div className="card-head"><h2>Verification</h2><VerifyBadge device={device} /></div>
      <p>{VERIFY_MESSAGE[s]}</p>
      {device.verification_reason && <p className="muted"><strong>Reason:</strong> {device.verification_reason}</p>}
      <dl className="kv"><dt>Method</dt><dd>{methodLabel(device.verification_method, s)}</dd><dt>Last verification</dt><dd>{fmtDate(device.verification_date)}</dd></dl>
      {device.flags?.map((f) => <Notice key={f} kind="warn">{FLAG_TEXT[f] || f}</Notice>)}
      {resp?.product && <p className="small muted">{resp.source} answered ({resp.outcome}, {fmtDate(resp.checked_at)}): {resp.product}{resp.warranty?.length ? `. Warranty ends ${resp.warranty.map((w) => w.end?.slice(0, 10)).sort().at(-1)}` : ''}</p>}
      {['FAILED', 'UNAVAILABLE', 'PENDING'].includes(s) && <button className="btn btn-primary" onClick={review}>Request manual review</button>}
      {s !== 'VERIFIED' && <div className="row gap-s" style={{ margin: '12px 0' }}>{[['invoice', 'Add invoice'], ['label', 'Add label photo']].map(([k, label]) => <label key={k} className="btn btn-sm">{label}<input type="file" accept="application/pdf,image/png,image/jpeg" hidden onChange={(e) => upload(k, e.target.files[0])} /></label>)}</div>}
      <Evidence documents={data?.documents} history={data?.history} />
    </Card>
  );
}
