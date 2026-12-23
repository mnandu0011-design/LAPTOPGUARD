import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext.jsx';
import { api, ApiError } from '../services/api.js';
import { ErrorBox, Field, Notice } from '../components/ui.jsx';
import SceneFrame from '../components/SceneFrame.jsx';
import { Logo } from '../components/Layout.jsx';

function Shell({ title, subtitle, children }) {
  return (
    <div className="auth">
      <div className="auth-art">
        <Link to="/" className="brand" style={{ padding: 0 }}><Logo />LaptopGuard</Link>
        <SceneFrame kind="hero" tall />
        <p className="muted small">Consent-based tracking. Verified reports only. No simulated locations.</p>
      </div>
      <div className="auth-form">
        <motion.div className="auth-card card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
          <div className="stack">
            <div><h1 style={{ fontSize: '1.6rem' }}>{title}</h1><p className="muted">{subtitle}</p></div>
            {children}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
const Submit = ({ busy, children }) => <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>{busy ? <><Loader2 size={18} className="spinner-i" style={{ animation: 'spin 1s linear infinite' }} />Please wait…</> : children}</button>;

function useForm(initial) {
  const [v, setV] = useState(initial); const [fe, setFe] = useState({}); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const bind = (k) => ({ value: v[k], onChange: (e) => setV((p) => ({ ...p, [k]: e.target.value })) });
  const run = async (fn) => { setBusy(true); setErr(null); setFe({}); try { await fn(); } catch (e) { if (e instanceof ApiError) { setFe(e.fieldErrors()); setErr(e); } else setErr(new ApiError(0, 'ERROR', e.message)); } finally { setBusy(false); } };
  return { v, setV, bind, fe, err, busy, run };
}

export function Login() {
  const { login } = useAuth(); const nav = useNavigate(); const loc = useLocation(); const f = useForm({ email: '', password: '' });
  return (
    <Shell title="Welcome back" subtitle="Log in to see your laptops.">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); f.run(async () => { await login(f.v.email, f.v.password); nav(loc.state?.from || '/dashboard', { replace: true }); }); }} noValidate>
        <ErrorBox error={f.err && !Object.keys(f.fe).length ? f.err : null} />
        <Field label="Email" error={f.fe.email}><input type="email" autoComplete="email" required {...f.bind('email')} /></Field>
        <Field label="Password" error={f.fe.password}><input type="password" autoComplete="current-password" required {...f.bind('password')} /></Field>
        <Submit busy={f.busy}>Log in</Submit>
        <div className="row between small"><Link to="/forgot-password">Forgot password?</Link><span className="muted">New here? <Link to="/register">Create an account</Link></span></div>
      </form>
    </Shell>
  );
}

export function Register() {
  const { register } = useAuth(); const nav = useNavigate(); const f = useForm({ display_name: '', email: '', password: '', confirm: '' });
  const [mismatch, setMismatch] = useState('');
  return (
    <Shell title="Create your account" subtitle="Free and stored only on this computer.">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (f.v.password !== f.v.confirm) return setMismatch('Passwords do not match'); setMismatch(''); f.run(async () => { await register({ display_name: f.v.display_name, email: f.v.email, password: f.v.password }); nav('/dashboard', { replace: true }); }); }} noValidate>
        <ErrorBox error={f.err && !Object.keys(f.fe).length ? f.err : null} />
        <Field label="Your name" error={f.fe.display_name}><input autoComplete="name" required {...f.bind('display_name')} /></Field>
        <Field label="Email" error={f.fe.email}><input type="email" autoComplete="email" required {...f.bind('email')} /></Field>
        <Field label="Password" error={f.fe.password} hint="At least 8 characters with a letter and a number."><input type="password" autoComplete="new-password" required {...f.bind('password')} /></Field>
        <Field label="Confirm password" error={mismatch}><input type="password" autoComplete="new-password" required {...f.bind('confirm')} /></Field>
        <Submit busy={f.busy}>Create account</Submit>
        <span className="muted small center">Already registered? <Link to="/login">Log in</Link></span>
      </form>
    </Shell>
  );
}

export function Forgot() {
  const nav = useNavigate(); const f = useForm({ email: '', token: '', password: '' });
  const [step, setStep] = useState(1); const [info, setInfo] = useState(null);
  return (
    <Shell title="Reset your password" subtitle={step === 1 ? 'Request a reset code.' : 'Enter the code and choose a new password.'}>
      {step === 1 ? (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); f.run(async () => { const d = await api.post('/auth/forgot-password', { email: f.v.email }); setInfo(d); if (d.dev_token) f.setV((p) => ({ ...p, token: d.dev_token })); setStep(2); }); }} noValidate>
          <ErrorBox error={f.err && !Object.keys(f.fe).length ? f.err : null} />
          <Field label="Email" error={f.fe.email}><input type="email" required {...f.bind('email')} /></Field>
          <Submit busy={f.busy}>Send reset code</Submit>
          <Link to="/login" className="small center">Back to log in</Link>
        </form>
      ) : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); f.run(async () => { await api.post('/auth/reset-password', { token: f.v.token, password: f.v.password }); nav('/login'); }); }} noValidate>
          <Notice kind="warn">{info?.message} No email is sent in this local build.</Notice>
          <ErrorBox error={f.err && !Object.keys(f.fe).length ? f.err : null} />
          <Field label="Reset code" error={f.fe.token}><input required autoComplete="off" {...f.bind('token')} /></Field>
          <Field label="New password" error={f.fe.password}><input type="password" autoComplete="new-password" required {...f.bind('password')} /></Field>
          <Submit busy={f.busy}>Update password</Submit>
        </form>
      )}
    </Shell>
  );
}
