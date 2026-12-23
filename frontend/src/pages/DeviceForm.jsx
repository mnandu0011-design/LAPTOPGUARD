import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, Save } from 'lucide-react';
import { api, ApiError } from '../services/api.js';
import { Card, Confirm, ErrorBox, Field, Loader, PageHeader, useToast, VERIFY_MESSAGE } from '../components/ui.jsx';
import { useApi } from '../services/hooks.js';
import { canonicalBrand, MANUFACTURERS } from '../../../shared/manufacturers.js';
import { laptopIssues } from '../../../shared/laptopRules.js';

// [key, label, placeholder]
const FIELDS = [
  ['nickname', 'Device name', 'My work laptop'], ['model', 'Laptop model', 'e.g. XPS 13 9310'],
  ['serial_number', 'Serial number', 'From the label or BIOS'], ['product_number', 'Product number / Service Tag', 'Optional for Dell and Apple'],
  ['processor', 'Processor', 'Intel Core i5-1335U'], ['ram', 'RAM', '16 GB'], ['storage', 'Storage', '512 GB SSD'],
  ['os', 'Operating system', 'Windows 11'], ['purchase_date', 'Purchase date'], ['warranty_info', 'Warranty information (optional)', '1 year onsite'],
];
const EMPTY = { brand: '', ...Object.fromEntries(FIELDS.map(([k]) => [k, ''])) };
const FILES = [['invoice', 'Purchase invoice'], ['label', 'Laptop identification label photo']];

export default function DeviceForm() {
  const { id } = useParams(); const edit = !!id; const nav = useNavigate(); const verifying = window.location.pathname === '/verify'; const toast = useToast();
  const [v, setV] = useState(EMPTY); const [files, setFiles] = useState({}); const [fe, setFe] = useState({}); const [err, setErr] = useState(null);
  const [step, setStep] = useState(''); const [confirm, setConfirm] = useState(false); const [loading, setLoading] = useState(edit);
  useEffect(() => { if (!edit) return; api.get(`/devices/${id}`).then((d) => setV(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, d[k] || ''])))).catch(setErr).finally(() => setLoading(false)); }, [id, edit]);
  const { data: makers } = useApi('/manufacturers');
  const maker = makers?.find((m) => m.name === canonicalBrand(v.brand));
  const needsDocs = !maker || ['Manual verification only', 'Credentials required'].includes(maker.status);
  const bind = (k) => ({ value: v[k], onChange: (e) => setV((p) => ({ ...p, [k]: e.target.value })) });

  const check = (e) => {
    e.preventDefault(); setErr(null);
    const issues = laptopIssues({ ...v, brand: canonicalBrand(v.brand) });
    if (v.brand.trim().length < 2) issues.brand = 'Choose or type a manufacturer';
    const big = Object.values(files).find((f) => f && f.size > 5 * 1024 * 1024);
    setFe(issues);
    if (big) return toast.error('Each file must be 5 MB or smaller');
    // Without an official manufacturer API an administrator needs the evidence to review the laptop.
    if (!edit && needsDocs && FILES.some(([k]) => !files[k])) { setFe({ ...issues, files: 'Upload both the invoice and the label photo' }); return toast.error('Upload the invoice and the label photo: this manufacturer has no automatic check, so an administrator reviews them.'); }
    // Older laptops may lack the new fields; the server decides what an edit requires.
    if (!edit && Object.keys(issues).length) return toast.error('Please fix the highlighted fields');
    setConfirm(true);
  };

  const submit = async () => {
    setConfirm(false); setStep('Validating, checking for duplicates and verifying…');
    try {
      let d = edit ? await api.patch(`/devices/${id}`, v) : await api.post('/devices', v);
      for (const [kind] of FILES) {
        if (!files[kind]) continue;
        setStep(`Uploading ${kind}…`);
        // The laptop is already saved, so a failed upload must not resubmit the form.
        try { await api.upload(`/devices/${d.id}/documents?kind=${kind}`, files[kind]); } catch (x) { toast.error(`${kind}: ${x.message} You can add it from the laptop page.`); }
      }
      toast[d.verification_status === 'FAILED' ? 'error' : 'success'](VERIFY_MESSAGE[d.verification_status]);
      nav(`/devices/${d.id}`);
    } catch (x) {
      if (x instanceof ApiError) { setFe(x.fieldErrors()); setErr(x); } else setErr(x);
    } finally { setStep(''); }
  };

  if (loading) return <Loader />;
  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <PageHeader title={edit ? 'Edit laptop' : verifying ? 'Verify your laptop' : 'Add new laptop'} subtitle="Every laptop is checked before it is marked verified. Changing identity details restarts verification." />
      <Card>
        <form className="stack" onSubmit={check} noValidate>
          <ErrorBox error={err} />
          <div className="form-grid">
            <Field label="Laptop brand" error={fe.brand}><input list="makers" placeholder="Search or type a manufacturer" {...bind('brand')} /></Field>
            <datalist id="makers">{MANUFACTURERS.map(([name, label]) => <option key={name} value={label} />)}</datalist>
            {v.brand && <p className="small muted">Verification method: <strong>{maker?.status === 'Connected' || maker?.status === 'API access pending' ? 'Manufacturer API' : 'Administrator manual review (no official API available)'}</strong> ({maker?.status || 'Manual verification only'})</p>}
            {FIELDS.map(([k, label, ph]) => <Field key={k} label={label} error={fe[k]}><input type={k === 'purchase_date' ? 'date' : 'text'} max={k === 'purchase_date' ? new Date().toISOString().slice(0, 10) : undefined} placeholder={ph} {...bind(k)} /></Field>)}
            {!edit && FILES.map(([k, label]) => <Field key={k} label={`${label}${needsDocs ? ' (required)' : ' (recommended)'}`} error={fe.files && !files[k] ? fe.files : undefined} hint="PDF, PNG or JPEG, up to 5 MB. Photos must be at least 200x200 px and readable."><input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setFiles((p) => ({ ...p, [k]: e.target.files[0] }))} /></Field>)}
          </div>
          {step && <div role="status">{step}<progress style={{ width: '100%' }} /></div>}
          <div className="row"><button className="btn btn-primary" disabled={!!step}>{step ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={16} />}{edit ? 'Save changes' : 'Submit for verification'}</button><button type="button" className="btn" onClick={() => nav(-1)}>Cancel</button></div>
        </form>
      </Card>
      {confirm && <Confirm title={edit ? 'Save these changes?' : 'Submit this laptop?'} confirmLabel="Confirm" onClose={() => setConfirm(false)} onConfirm={submit}>{v.brand} {v.model}, serial {v.serial_number.toUpperCase()}. Check that this matches the label on the laptop.</Confirm>}
    </div>
  );
}
