import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, Save } from 'lucide-react';
import { api, ApiError } from '../services/api.js';
import { Card, ErrorBox, Field, Loader, Notice, PageHeader, useToast } from '../components/ui.jsx';
import { BRANDS } from '../services/util.js';

const EMPTY = { brand: 'Dell', model: '', serial_number: '', nickname: '', os: '' };
export default function DeviceForm() {
  const { id } = useParams(); const edit = !!id; const nav = useNavigate(); const toast = useToast();
  const [v, setV] = useState(EMPTY); const [fe, setFe] = useState({}); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(edit);
  useEffect(() => { if (!edit) return; api.get(`/devices/${id}`).then((d) => setV({ brand: d.brand, model: d.model, serial_number: d.serial_number, nickname: d.nickname, os: d.os || '' })).catch(setErr).finally(() => setLoading(false)); }, [id, edit]);
  const bind = (k) => ({ value: v[k], onChange: (e) => setV((p) => ({ ...p, [k]: e.target.value })) });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null); setFe({});
    try { const d = edit ? await api.patch(`/devices/${id}`, v) : await api.post('/devices', v); toast.success(edit ? 'Laptop updated' : 'Laptop added'); nav(`/devices/${d.id}`); }
    catch (x) { if (x instanceof ApiError) { setFe(x.fieldErrors()); setErr(x); } } finally { setBusy(false); }
  };
  if (loading) return <Loader />;
  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <PageHeader title={edit ? 'Edit laptop' : 'Add laptop'} subtitle="The serial number and model identify your laptop. They do not provide GPS tracking by themselves." />
      <Card>
        <form className="stack" onSubmit={submit} noValidate>
          <ErrorBox error={err && !Object.keys(fe).length ? err : null} />
          {fe.serial_number === undefined && err?.code === 'DUPLICATE_SERIAL' && <Notice kind="warn">{err.message}</Notice>}
          <div className="form-grid">
            <Field label="Brand" error={fe.brand}><select {...bind('brand')}>{BRANDS.map((b) => <option key={b}>{b}</option>)}</select></Field>
            <Field label="Device name" error={fe.nickname} hint="For example: My work laptop"><input required {...bind('nickname')} /></Field>
            <Field label="Exact model" error={fe.model}><input required placeholder="e.g. XPS 13 9310" {...bind('model')} /></Field>
            <Field label="Serial number" error={fe.serial_number}><input required {...bind('serial_number')} /></Field>
            <Field label="Operating system (optional)" error={fe.os}><input list="os-list" placeholder="Windows 11" {...bind('os')} /><datalist id="os-list"><option>Windows 11</option><option>Windows 10</option><option>Ubuntu Linux</option><option>macOS</option></datalist></Field>
          </div>
          <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={16} />}{edit ? 'Save changes' : 'Add laptop'}</button><button type="button" className="btn" onClick={() => nav(-1)}>Cancel</button></div>
        </form>
      </Card>
    </div>
  );
}
