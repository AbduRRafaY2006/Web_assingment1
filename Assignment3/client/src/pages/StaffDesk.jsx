import { useState } from 'react';
import { clock } from '../lib/format.js';
import { Stars } from '../components/FeedbackForm.jsx';
import { useLive } from '../context/LiveContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api, query } from '../lib/api.js';
import { duration, filterQuery, minutesSince, plural, VISITS } from '../lib/format.js';
import { useDebounced, useNow, useResource, useStoredState } from '../lib/useResource.js';
import { PageHead } from '../components/PageHead.jsx';
import { QueueTable } from '../components/QueueTable.jsx';
import { Timeline } from '../components/Timeline.jsx';
import { Stepper } from '../components/Stepper.jsx';
import { Field } from '../components/Field.jsx';
import { Icon } from '../components/Icon.jsx';
import { ConfirmButton } from '../components/ConfirmButton.jsx';
import { PriorityTag } from '../components/StatusTag.jsx';
import { StatusFilter } from '../components/StatusFilter.jsx';
import { EmptyState, ErrorState, FormError, Skeleton, SkeletonRows } from '../components/States.jsx';

function NoteForm({ number, onSaved }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/tickets/${number}/notes`, { method: 'POST', body: { text } });
      toast.success('Note saved.');
      setText('');
      onSaved();
    } catch (err) {
      setError(err.fields?.text ?? err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="note-form" onSubmit={submit} noValidate>
      <label className="visually-hidden" htmlFor={`note-${number}`}>
        Add a staff note
      </label>
      <input
        id={`note-${number}`}
        className="input input-compact"
        maxLength={300}
        placeholder="Add a private staff note…"
        value={text}
        aria-invalid={error ? 'true' : undefined}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="btn btn-sm" disabled={busy || !text.trim()}>
        {busy ? 'Saving…' : 'Add note'}
      </button>
      {error && <p className="field-error">{error}</p>}
    </form>
  );
}

function TicketHistory({ number }) {
  const { version } = useLive();
  const { data, error, loading, reload } = useResource(() => api(`/tickets/${number}`), [number, version]);
  if (loading) return <Skeleton height={40} />;
  if (error) return <p className="field-error">{error.message}</p>;
  const { history, notes = [], feedback } = data.ticket;
  return (
    <div className="history">
      <span className="label">History</span>
      <Timeline history={history} />
      {feedback && (
        <p className="detail-line">
          <span className="label">Patient feedback</span>
          <Stars rating={feedback.rating} />
          {feedback.comment && <span>“{feedback.comment}”</span>}
        </p>
      )}
      <span className="label">Staff notes</span>
      {notes.length === 0 ? (
        <p className="muted">No notes yet.</p>
      ) : (
        <ul className="notes-list">
          {notes.map((n, i) => (
            <li key={i}>
              <span className="mono">{clock(n.at)}</span>
              <strong>{n.author}</strong>
              <span>{n.text}</span>
            </li>
          ))}
        </ul>
      )}
      <NoteForm number={number} onSaved={reload} />
    </div>
  );
}

function ClinicStatus({ settings, onSaved }) {
  const toast = useToast();
  const [notice, setNotice] = useState(settings.announcement);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (patch, message) => {
    setBusy(true);
    setError('');
    try {
      await api('/settings', { method: 'PATCH', body: patch });
      toast.success(message);
      onSaved();
    } catch (err) {
      setError(err.fields?.announcement ?? err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Clinic status</h2>
        <span className="label">{settings.intakeOpen ? 'Taking new numbers' : 'Intake paused'}</span>
      </div>
      <div className="panel-body stack">
        <button
          type="button"
          className={`btn btn-block ${settings.intakeOpen ? 'btn-danger' : 'btn-solid'}`}
          disabled={busy}
          onClick={() =>
            save(
              { intakeOpen: !settings.intakeOpen },
              settings.intakeOpen ? 'Patients can no longer take new numbers.' : 'Patients can take numbers again.',
            )
          }
        >
          {settings.intakeOpen ? 'Pause new patient numbers' : 'Resume new patient numbers'}
        </button>
        <Field label="Notice for the board and patients" error={error} hint={`${notice.length}/200`}>
          {(props) => (
            <textarea {...props} className="input textarea" rows={2} maxLength={200} value={notice} onChange={(e) => setNotice(e.target.value)} />
          )}
        </Field>
        <div className="row-actions">
          <button
            type="button"
            className="btn btn-sm btn-solid"
            disabled={busy || notice.trim() === settings.announcement}
            onClick={() => save({ announcement: notice.trim() }, notice.trim() ? 'Notice posted.' : 'Notice removed.')}
          >
            Post notice
          </button>
          {settings.announcement && (
            <button
              type="button"
              className="btn btn-sm btn-quiet"
              disabled={busy}
              onClick={() => {
                setNotice('');
                save({ announcement: '' }, 'Notice removed.');
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function WalkIn({ onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ initials: '', visit: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { ticket } = await api('/tickets', { method: 'POST', body: form });
      toast.success(`Walk-in ${ticket.label} issued to ${ticket.initials}.`);
      setForm({ initials: '', visit: '' });
      setErrors({});
      onDone();
    } catch (err) {
      setErrors(err.fields ?? {});
      setError(err.fields ? '' : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel" onSubmit={submit} noValidate>
      <div className="panel-head">
        <h2>Walk-in</h2>
        <span className="label">No account needed</span>
      </div>
      <div className="panel-body stack">
        <FormError message={error} />
        <div className="walkin-row">
          <Field label="Initials" error={errors.initials}>
            {(props) => (
              <input
                {...props}
                className="input input-upper"
                maxLength={3}
                autoComplete="off"
                value={form.initials}
                onChange={(e) => setForm({ ...form, initials: e.target.value })}
              />
            )}
          </Field>
          <Field label="Visit" error={errors.visit}>
            {(props) => (
              <select {...props} className="input" value={form.visit} onChange={(e) => setForm({ ...form, visit: e.target.value })}>
                <option value="">Choose…</option>
                {VISITS.map((v) => (
                  <option key={v.value}>{v.value}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <button type="submit" className="btn btn-block" disabled={busy}>
          {busy ? 'Issuing…' : 'Issue token'}
        </button>
      </div>
    </form>
  );
}

function QueueSettings({ settings, onSaved }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const save = async (patch) => {
    setSaving(true);
    try {
      await api('/settings', { method: 'PATCH', body: patch });
      toast.success('Estimates updated for everyone.');
      onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Queue settings</h2>
      </div>
      <div className="panel-body settings-grid">
        <label className="label" htmlFor="avg-minutes">
          Minutes per patient
        </label>
        <Stepper id="avg-minutes" value={settings.avgMinutes} min={1} max={60} disabled={saving} onCommit={(n) => save({ avgMinutes: n })} />
        <label className="label" htmlFor="open-counters">
          Counters open
        </label>
        <Stepper id="open-counters" value={settings.openCounters} min={1} max={6} disabled={saving} onCommit={(n) => save({ openCounters: n })} />
      </div>
    </section>
  );
}

export function StaffDesk() {
  const { version } = useLive();
  const toast = useToast();
  const now = useNow(15_000);
  const [counter, setCounter] = useStoredState('desk.counter', 1);
  const [status, setStatus] = useStoredState('desk.filter', 'active');
  const [visit, setVisit] = useState('');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(null);
  const [pending, setPending] = useState(null);
  const q = useDebounced(search.trim());

  const all = useResource(() => api('/tickets'), [version]);
  const list = useResource(
    () => api(`/tickets${query({ status: filterQuery(status), visit, q })}`),
    [version, status, visit, q],
  );

  const settings = all.data?.settings;
  const openCounters = settings?.openCounters ?? 1;
  const myCounter = Math.min(counter, openCounters);
  const tickets = all.data?.tickets ?? [];
  const atCounter = tickets.find((t) => t.status === 'called' && t.counter === myCounter);
  const nextUp = tickets.find((t) => t.position === 1);
  const counts = all.data?.counts;

  const refresh = () => {
    all.reload();
    list.reload();
  };

  const run = async (key, request, success) => {
    setPending(key);
    try {
      const result = await request();
      if (success) toast.success(typeof success === 'function' ? success(result) : success);
      refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPending(null);
    }
  };

  const patch = (t, body, success) =>
    run(`${t.number}`, () => api(`/tickets/${t.number}`, { method: 'PATCH', body }), success);

  const callNext = () =>
    run('next', () => api('/queue/next', { method: 'POST', body: { counter: myCounter } }), ({ ticket }) => `Calling ${ticket.label} to counter ${myCounter}.`);

  const callReason = atCounter
    ? `Close ${atCounter.label} first.`
    : !nextUp
      ? 'Nobody is waiting.'
      : null;

  const rowActions = (t) => {
    const busy = pending === `${t.number}`;
    if (t.status === 'waiting') {
      return (
        <>
          <button type="button" className="btn btn-sm btn-solid" disabled={busy || !!atCounter} title={atCounter ? `Counter ${myCounter} is busy` : undefined} onClick={() => patch(t, { status: 'called', counter: myCounter }, `Calling ${t.label} to counter ${myCounter}.`)}>
            Call
          </button>
          {t.heldUntil ? (
            <button type="button" className="btn btn-sm" disabled={busy} aria-label={`${t.label} is back`} onClick={() => run(`${t.number}`, () => api(`/tickets/${t.number}/hold`, { method: 'DELETE' }), `${t.label} is back in line.`)}>
              Back
            </button>
          ) : (
            <button type="button" className="btn btn-sm btn-icon" aria-pressed={t.priority} aria-label={t.priority ? `Remove priority from ${t.label}` : `Give ${t.label} priority`} title={t.priority ? 'Remove priority' : 'Give priority'} disabled={busy} onClick={() => patch(t, { priority: !t.priority })}>
              <Icon name="flag" size={15} />
            </button>
          )}
          <ConfirmButton className="btn btn-sm btn-danger" disabled={busy} aria-label={`Cancel ${t.label}`} onConfirm={() => patch(t, { status: 'cancelled' }, `${t.label} cancelled.`)}>
            Cancel
          </ConfirmButton>
        </>
      );
    }
    if (t.status === 'called') {
      return (
        <>
          <button type="button" className="btn btn-sm btn-solid" disabled={busy} onClick={() => patch(t, { status: 'done' }, `${t.label} done.`)}>
            Done
          </button>
          <ConfirmButton className="btn btn-sm btn-danger" disabled={busy} confirmLabel="No-show?" onConfirm={() => patch(t, { status: 'cancelled' }, `${t.label} marked as no-show.`)}>
            Cancel
          </ConfirmButton>
        </>
      );
    }
    return (
      <ConfirmButton
        className="btn btn-sm btn-quiet"
        confirmLabel="Delete?"
        disabled={busy}
        aria-label={`Delete ${t.label}`}
        onConfirm={() => run(`${t.number}`, () => api(`/tickets/${t.number}`, { method: 'DELETE' }), `${t.label} deleted.`)}
      >
        <Icon name="trash" size={15} /> Delete
      </ConfirmButton>
    );
  };

  return (
    <>
      <PageHead eyebrow="Staff" title="Front desk">
        <div className="counter-pick">
          <span className="label">You are at counter</span>
          <div className="segmented" role="group" aria-label="Your counter">
            {Array.from({ length: openCounters }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" aria-pressed={myCounter === n} onClick={() => setCounter(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
      </PageHead>

      {all.error && !all.data && <ErrorState error={all.error} onRetry={refresh} />}

      <div className="desk-grid">
        <aside className="desk-aside">
          <section className={`counter-card${atCounter ? ' is-busy' : ''}`} aria-labelledby="counter-title">
            <header>
              <h2 id="counter-title">Counter {myCounter}</h2>
              <span className="label">{atCounter ? 'With patient' : 'Free'}</span>
            </header>
            {all.loading ? (
              <Skeleton height={120} />
            ) : atCounter ? (
              <div className="counter-current">
                <p className="num counter-token">{atCounter.label}</p>
                <p className="counter-meta">
                  <span className="mono">{atCounter.initials}</span>
                  <span>{atCounter.visit}</span>
                  <span>{duration(minutesSince(atCounter.calledAt, now))} at counter</span>
                </p>
                <div className="counter-actions">
                  <button type="button" className="btn btn-solid" disabled={pending === `${atCounter.number}`} onClick={() => patch(atCounter, { status: 'done' }, `${atCounter.label} done.`)}>
                    <Icon name="check" size={16} /> Visit done
                  </button>
                  <ConfirmButton className="btn btn-danger" confirmLabel="Mark no-show?" onConfirm={() => patch(atCounter, { status: 'cancelled' }, `${atCounter.label} marked as no-show.`)}>
                    No-show
                  </ConfirmButton>
                </div>
              </div>
            ) : (
              <p className="counter-free">Ready for the next patient.</p>
            )}

            <div className="call-next">
              <button type="button" className="btn btn-signal btn-lg btn-block" onClick={callNext} disabled={!!callReason || pending === 'next' || all.loading}>
                {pending === 'next' ? 'Calling…' : 'Call next patient'}
                <Icon name="arrow" />
              </button>
              {!all.loading && (
                <p className="call-next-preview">
                  {callReason ?? (
                    <>
                      <span className="label">Next</span>
                      <strong className="num">{nextUp.label}</strong>
                      <span className="mono">{nextUp.initials}</span>
                      <span>{nextUp.visit}</span>
                      {nextUp.priority && <PriorityTag />}
                    </>
                  )}
                </p>
              )}
            </div>
          </section>

          <WalkIn onDone={refresh} />
          {settings && <QueueSettings settings={settings} onSaved={refresh} />}
          {settings && <ClinicStatus settings={settings} onSaved={refresh} />}
        </aside>

        <section className="panel desk-main" aria-labelledby="desk-queue-title">
          <div className="panel-head">
            <h2 id="desk-queue-title">Queue</h2>
            <span className="label">{counts ? `${plural(counts.waiting, 'patient')} waiting` : ' '}</span>
          </div>
          <div className="panel-body stack">
            <div className="toolbar">
              <StatusFilter value={status} onChange={setStatus} counts={counts} />
              <div className="toolbar-right">
                <label className="visually-hidden" htmlFor="visit-filter">
                  Visit type
                </label>
                <select id="visit-filter" className="input input-compact" value={visit} onChange={(e) => setVisit(e.target.value)}>
                  <option value="">All visits</option>
                  {VISITS.map((v) => (
                    <option key={v.value}>{v.value}</option>
                  ))}
                </select>
                <label className="search">
                  <Icon name="search" size={16} />
                  <span className="visually-hidden">Search by token or initials</span>
                  <input className="input" type="search" placeholder="Token or initials" value={search} onChange={(e) => setSearch(e.target.value)} />
                </label>
              </div>
            </div>

            {list.error && <ErrorState error={list.error} onRetry={list.reload} />}
            {list.loading ? (
              <SkeletonRows rows={6} />
            ) : list.data?.tickets.length === 0 ? (
              <EmptyState
                title={status === 'active' && !q && !visit ? 'The queue is empty' : 'No tokens match'}
                action={
                  (q || visit || status !== 'all') && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSearch('');
                        setVisit('');
                        setStatus('all');
                      }}
                    >
                      Show all tokens
                    </button>
                  )
                }
              >
                {status === 'active' && !q && !visit
                  ? 'New tokens appear here the moment a patient takes a number.'
                  : 'Change the filters or clear the search.'}
              </EmptyState>
            ) : (
              list.data && (
                <QueueTable
                  staff
                  tickets={list.data.tickets}
                  now={now}
                  renderActions={rowActions}
                  expanded={expanded}
                  onToggle={(n) => setExpanded(expanded === n ? null : n)}
                  renderDetail={(t) => <TicketHistory number={t.number} />}
                />
              )
            )}
          </div>
        </section>
      </div>
    </>
  );
}
