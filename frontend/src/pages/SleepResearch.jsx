import { useState } from 'react';
import { FlaskConical, Trash2 } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { api, ApiError } from '../services/api.js';
import { Card, EmptyState, ErrorBox, Field, Loader, Notice, PageHeader, useToast } from '../components/ui.jsx';
import SceneFrame from '../components/SceneFrame.jsx';
import { BRANDS, fmtDate, POWER_LABEL } from '../services/util.js';

const VERDICT = { SUPPORTED: ['supported', 'SLEEP-MODE TESTED'], NOT_SUPPORTED: ['failed', 'NOT SUPPORTED'], INCONCLUSIVE: ['warn', 'INCONCLUSIVE'] };
const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = { brand: 'Dell', model: '', os: '', firmware: '', bluetooth_adapter: '', power_state: 'sleep', tested_at: today(), trials: 10, successes: 0, failures: 0, observations: '' };

export default function SleepResearch() {
  const { data, error, loading, reload, reloadLoud } = useApi('/hardware-tests');
  const toast = useToast();
  const [state, setState] = useState('on'); const [v, setV] = useState(EMPTY); const [fe, setFe] = useState({}); const [busy, setBusy] = useState(false);
  const bind = (k, num) => ({ value: v[k], onChange: (e) => setV((p) => ({ ...p, [k]: num ? e.target.value : e.target.value })) });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setFe({});
    try { await api.post('/hardware-tests', { ...v, trials: Number(v.trials), successes: Number(v.successes), failures: Number(v.failures) }); toast.success('Test result saved'); setV({ ...EMPTY, brand: v.brand, model: v.model, os: v.os, firmware: v.firmware, bluetooth_adapter: v.bluetooth_adapter }); reload(); }
    catch (x) { if (x instanceof ApiError) { setFe(x.fieldErrors()); toast.error(x.message); } } finally { setBusy(false); }
  };
  if (loading && !data) return <Loader />;
  return (
    <div className="stack">
      <PageHeader title="Sleep-Mode Research" subtitle="Record real hardware tests. Support is declared only after repeatable evidence for the exact model, firmware and power state." />
      <ErrorBox error={error} retry={reloadLoud} />
      <Notice kind="warn"><strong>Technical limit:</strong> ordinary software cannot send a fresh location when a laptop is fully shut down or its battery is empty. Sleep and hibernate discovery depends on the Bluetooth chipset, firmware and power settings. Nothing here is claimed to work until you test it.</Notice>
      <div className="grid cols-2">
        <Card className="flush">
          <div style={{ padding: '16px 18px 0' }}><h2>Power-state illustration</h2><p className="small muted">A visual aid for the state you are testing. It is not live data from any laptop.</p></div>
          <SceneFrame kind="power" state={state} />
          <div className="tabs" style={{ padding: '0 18px 18px' }}>{Object.entries(POWER_LABEL).map(([k, l]) => <button key={k} className={`tab ${state === k ? 'active' : ''}`} onClick={() => setState(k)}>{l}</button>)}</div>
        </Card>
        <Card>
          <h2><FlaskConical size={18} />Add a test result</h2>
          <form className="stack" onSubmit={submit} noValidate>
            <div className="form-grid">
              <Field label="Brand" error={fe.brand}><select {...bind('brand')}>{BRANDS.map((b) => <option key={b}>{b}</option>)}</select></Field>
              <Field label="Exact model" error={fe.model}><input required {...bind('model')} /></Field>
              <Field label="Operating system" error={fe.os}><input required placeholder="Windows 11 23H2" {...bind('os')} /></Field>
              <Field label="BIOS / firmware" error={fe.firmware}><input {...bind('firmware')} /></Field>
              <Field label="Bluetooth adapter" error={fe.bluetooth_adapter}><input {...bind('bluetooth_adapter')} /></Field>
              <Field label="Power state" error={fe.power_state}><select {...bind('power_state')}>{Object.entries(POWER_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label="Test date" error={fe.tested_at}><input type="date" {...bind('tested_at')} /></Field>
              <Field label="Trials" error={fe.trials}><input type="number" min="1" {...bind('trials')} /></Field>
              <Field label="Successful detections" error={fe.successes}><input type="number" min="0" {...bind('successes')} /></Field>
              <Field label="Failed detections" error={fe.failures}><input type="number" min="0" {...bind('failures')} /></Field>
            </div>
            <Field label="Observations" error={fe.observations}><textarea {...bind('observations')} placeholder="Conditions, detector used, distance, battery impact…" /></Field>
            <div><button className="btn btn-primary" disabled={busy}>Save result</button></div>
          </form>
        </Card>
      </div>
      <Card className="flush">
        <div style={{ padding: '16px 18px 0' }}><h2>Evidence summary</h2><p className="small muted">Verdict rule: at least 5 trials and an 80% detection rate. Results are never generalised to other power states or models.</p></div>
        {!data?.summary.length ? <EmptyState icon={FlaskConical} title="No test results recorded">Nothing is claimed as supported. Add results from real tests.</EmptyState> : (
          <div className="table-wrap"><table><thead><tr><th>Laptop</th><th>OS</th><th>Power state</th><th>Trials</th><th>Detected</th><th>Failed</th><th>Rate</th><th>Verdict</th></tr></thead><tbody>
            {data.summary.map((s, i) => { const [cls, txt] = VERDICT[s.verdict]; return <tr key={i}><td><strong>{s.brand} {s.model}</strong><div className="small muted">{s.firmware || 'firmware n/a'}</div></td><td>{s.os}</td><td>{POWER_LABEL[s.power_state]}</td><td>{s.trials}</td><td>{s.successes}</td><td>{s.failures}</td><td>{s.success_rate}%</td><td><span className={`badge ${cls}`}>{s.verdict === 'SUPPORTED' ? (s.power_state === 'sleep' ? 'SLEEP-MODE TESTED' : 'TESTED: SUPPORTED') : txt}</span></td></tr>; })}
          </tbody></table></div>)}
      </Card>
      {data?.results.length > 0 && (
        <Card className="flush"><div style={{ padding: '16px 18px 0' }}><h2>Test log</h2></div><div className="table-wrap"><table><thead><tr><th>Date</th><th>Laptop</th><th>State</th><th>Result</th><th>Observations</th><th /></tr></thead><tbody>
          {data.results.map((r) => <tr key={r.id}><td>{fmtDate(r.tested_at).split(',')[0]}</td><td>{r.brand} {r.model}<div className="small muted">{r.bluetooth_adapter || ''}</div></td><td>{POWER_LABEL[r.power_state]}</td><td>{r.successes}/{r.trials} detected, {r.failures} failed</td><td className="small muted">{r.observations || '—'}</td><td><button className="icon-btn" aria-label="Delete result" onClick={async () => { try { await api.del(`/hardware-tests/${r.id}`); reload(); } catch (e) { toast.error(e.message); } }}><Trash2 size={16} /></button></td></tr>)}
        </tbody></table></div></Card>)}
    </div>
  );
}
