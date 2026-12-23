import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useLive } from '../context/LiveContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../lib/api.js';
import { APPOINTMENT_LABEL, clock, dayKey, dayLabel, VISITS } from '../lib/format.js';
import { useNow, useResource } from '../lib/useResource.js';
import { PageHead } from '../components/PageHead.jsx';
import { Field } from '../components/Field.jsx';
import { ConfirmButton } from '../components/ConfirmButton.jsx';
import { EmptyState, ErrorState, FormError, Skeleton } from '../components/States.jsx';

const DAYS_AHEAD = 14;

function upcomingDays() {
  const today = new Date();
  return Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i))
    .filter((d) => d.getDay() !== 0) // closed on Sundays
    .map((d) => ({ key: dayKey(d), label: dayLabel(d) }));
}

function Booking({ onBooked }) {
  const { version } = useLive();
  const toast = useToast();
  const days = upcomingDays();
  const [date, setDate] = useState(days[1].key);
  const [visit, setVisit] = useState('');
  const [slot, setSlot] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, error: loadError, loading, reload } = useResource(() => api(`/appointments/slots?date=${date}`), [date, version]);
  const slots = data?.slots ?? [];
  const chosen = slots.find((s) => s.slot === slot && s.free > 0);

  const submit = async (e) => {
    e.preventDefault();
    const missing = { ...(!visit && { visit: 'Choose a visit type.' }), ...(!chosen && { slot: 'Choose a time.' }) };
    setErrors(missing);
    setError('');
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      await api('/appointments', { method: 'POST', body: { visit, slot } });
      toast.success(`Booked for ${dayLabel(slot)} at ${clock(slot)}.`);
      onBooked();
    } catch (err) {
      setErrors(err.fields ?? {});
      setError(err.fields ? '' : err.message);
      reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel" onSubmit={submit} noValidate>
      <div className="panel-head">
        <h2>Book a time</h2>
        <span className="label">Mon–Sat · 09:00–17:00</span>
      </div>
      <div className="panel-body stack">
        <FormError message={error} />
        <div className="booking-row">
          <Field label="Day">
            {(props) => (
              <select {...props} className="input" value={date} onChange={(e) => { setDate(e.target.value); setSlot(''); }}>
                {days.map((d) => (
                  <option key={d.key} value={d.key}>{d.label}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Visit" error={errors.visit}>
            {(props) => (
              <select {...props} className="input" value={visit} onChange={(e) => setVisit(e.target.value)}>
                <option value="">Choose…</option>
                {VISITS.map((v) => (
                  <option key={v.value}>{v.value}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div className="field">
          <span className="label" id="slot-label">Time</span>
          {loadError && <ErrorState error={loadError} onRetry={reload} />}
          {loading ? (
            <Skeleton height={120} />
          ) : (
            <div className="slots" role="group" aria-labelledby="slot-label">
              {slots.map((s) => (
                <button key={s.slot} type="button" className="slot" aria-pressed={chosen === s} disabled={s.free === 0} onClick={() => setSlot(s.slot)}>
                  <span className="mono">{clock(s.slot)}</span>
                  <span>{s.free ? `${s.free} free` : 'Unavailable'}</span>
                </button>
              ))}
            </div>
          )}
          {errors.slot && <p className="field-error">{errors.slot}</p>}
        </div>
        <div className="row-actions">
          <button type="submit" className="btn btn-solid" disabled={busy}>
            {busy ? 'Booking…' : 'Book appointment'}
          </button>
        </div>
      </div>
    </form>
  );
}

function Upcoming({ appointment: a, onChanged }) {
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow(15_000);
  const [busy, setBusy] = useState(false);
  const open = now >= new Date(a.checkInFrom).getTime();

  const run = async (action, done) => {
    setBusy(true);
    try {
      done(await api(`/appointments/${a.id}/${action}`, { method: 'POST' }));
    } catch (err) {
      toast.error(err.message);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="upcoming-title">
      <div className="panel-head">
        <h2 id="upcoming-title">Your next appointment</h2>
        <span className="label">{a.visit}</span>
      </div>
      <div className="panel-body stack">
        <p className="upcoming-when">
          <strong className="num">{clock(a.slot)}</strong>
          <span>{dayLabel(a.slot)}</span>
        </p>
        <p>
          {open
            ? `Are you at the clinic? Check in before ${clock(a.checkInUntil)} to get your token. You join the priority line.`
            : `Check-in opens at ${clock(a.checkInFrom)} on the day and closes at ${clock(a.checkInUntil)}.`}
        </p>
        <div className="row-actions">
          <button
            type="button"
            className="btn btn-signal"
            disabled={busy || !open}
            onClick={() =>
              run('check-in', ({ ticket }) => {
                toast.success(`Checked in. You are ${ticket.label}.`);
                navigate('/visit');
              })
            }
          >
            I have arrived: check in
          </button>
          <ConfirmButton
            className="btn btn-danger"
            confirmLabel="Cancel it?"
            disabled={busy}
            onConfirm={() =>
              run('cancel', () => {
                toast.success('Appointment cancelled.');
                onChanged();
              })
            }
          >
            Cancel appointment
          </ConfirmButton>
        </div>
      </div>
    </section>
  );
}

export function Appointments() {
  const { version } = useLive();
  const { data, error, loading, reload } = useResource(() => api('/appointments'), [version]);
  const appointments = data?.appointments ?? [];
  const next = appointments.find((a) => a.status === 'booked');
  const past = appointments.filter((a) => a !== next);

  return (
    <>
      <PageHead eyebrow="Patient" title="Appointments" />
      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading ? (
        <Skeleton height={260} />
      ) : (
        <div className="stack">
          {next ? <Upcoming appointment={next} onChanged={reload} /> : <Booking onBooked={reload} />}
          <section className="panel" aria-labelledby="past-title">
            <div className="panel-head">
              <h2 id="past-title">Earlier appointments</h2>
            </div>
            <div className="panel-body">
              {past.length === 0 ? (
                <EmptyState title="No earlier appointments">Attended, missed and cancelled bookings are listed here.</EmptyState>
              ) : (
                <table className="data-table">
                  <caption className="visually-hidden">Your earlier appointments</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Visit</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {past.map((a) => (
                      <tr key={a.id}>
                        <th scope="row">{dayLabel(a.slot)}, {clock(a.slot)}</th>
                        <td>{a.visit}</td>
                        <td>{APPOINTMENT_LABEL[a.status]}{a.token && ` · ${a.token}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
