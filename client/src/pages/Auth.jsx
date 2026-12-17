import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { homeFor, useAuth } from '../context/AuthContext.jsx';
import { useLive } from '../context/LiveContext.jsx';
import { api } from '../lib/api.js';
import { useResource } from '../lib/useResource.js';
import { Brand, DemoStrip } from '../components/AppShell.jsx';
import { Field } from '../components/Field.jsx';
import { FormError } from '../components/States.jsx';

const DEMO = [
  { username: 'staff1', password: 'staff-demo-2026', role: 'Staff' },
  { username: 'patient4', password: 'patient-demo-2026', role: 'Patient, no token yet' },
  { username: 'patient1', password: 'patient-demo-2026', role: 'Patient, waiting' },
];

function Poster() {
  const { version } = useLive();
  const { data } = useResource(() => api('/board'), [version]);
  const current = data?.serving[0];

  return (
    <aside className="poster">
      <Brand to="/signin" />
      <div className="poster-now">
        <span className="label">Now serving</span>
        <p className="num poster-num">{current?.label ?? '—'}</p>
        <p className="poster-counter">
          {current ? `Counter ${current.counter}` : 'Counters are free'}
          {data && <span> · {data.waitingCount} waiting</span>}
        </p>
      </div>
      <ol className="poster-steps">
        <li>
          <span className="mono">01</span>Take a number from your phone instead of the front desk.
        </li>
        <li>
          <span className="mono">02</span>Watch your place in line move in real time.
        </li>
        <li>
          <span className="mono">03</span>Walk to the counter shown when your number comes up.
        </li>
      </ol>
    </aside>
  );
}

function AuthLayout({ title, intro, children }) {
  return (
    <div className="auth">
      <Poster />
      <div className="auth-side">
        <DemoStrip />
        <div className="auth-form-wrap">
          <h1>{title}</h1>
          <p className="auth-intro">{intro}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

export function SignIn() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const signedIn = await signIn(form.username, form.password);
      navigate(location.state?.from ?? homeFor(signedIn), { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Sign in" intro="Patients follow their token here. Staff run the front desk.">
      <form className="stack" onSubmit={submit} noValidate>
        <FormError message={error} />
        <Field label="Username">
          {(props) => (
            <input
              {...props}
              className="input"
              autoComplete="username"
              autoCapitalize="none"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              required
            />
          )}
        </Field>
        <Field label="Password">
          {(props) => (
            <input
              {...props}
              className="input"
              type="password"
              autoComplete="current-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
          )}
        </Field>
        <button type="submit" className="btn btn-solid btn-lg btn-block" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="auth-switch">
        New patient? <Link to="/register">Create an account</Link>
      </p>

      <div className="demo-accounts">
        <p className="label">Demo accounts · click to fill</p>
        <ul>
          {DEMO.map((d) => (
            <li key={d.username}>
              <button type="button" onClick={() => setForm({ username: d.username, password: d.password })}>
                <span className="mono">{d.username}</span>
                <span className="muted">{d.role}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </AuthLayout>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', initials: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user)} replace />;

  const set = (key) => (e) => {
    setForm({ ...form, [key]: e.target.value });
    setErrors({ ...errors, [key]: undefined });
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await register(form);
      navigate(homeFor(created), { replace: true });
    } catch (err) {
      setErrors(err.fields ?? {});
      setError(err.fields ? '' : err.message);
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create a patient account" intro="Use initials only. This demo never asks for your name.">
      <form className="stack" onSubmit={submit} noValidate>
        <FormError message={error} />
        <Field label="Username" error={errors.username} hint="3 to 24 letters, numbers, dots or underscores.">
          {(props) => (
            <input {...props} className="input" autoComplete="username" autoCapitalize="none" value={form.username} onChange={set('username')} />
          )}
        </Field>
        <Field label="Initials" error={errors.initials} hint="2 or 3 letters, printed on your token.">
          {(props) => (
            <input {...props} className="input input-upper" maxLength={3} autoComplete="off" value={form.initials} onChange={set('initials')} />
          )}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters.">
          {(props) => (
            <input {...props} className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
          )}
        </Field>
        <button type="submit" className="btn btn-solid btn-lg btn-block" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="auth-switch">
        Already registered? <Link to="/signin">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
