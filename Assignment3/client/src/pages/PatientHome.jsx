import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLive } from '../context/LiveContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api, query } from '../lib/api.js';
import { clock, filterQuery, plural, STATUS_LABEL, VISITS } from '../lib/format.js';
import { useDebounced, useNow, useResource, useStoredState } from '../lib/useResource.js';
import { PageHead } from '../components/PageHead.jsx';
import { TicketStub } from '../components/TicketStub.jsx';
import { StepAway } from '../components/StepAway.jsx';
import { NowServing } from '../components/NowServing.jsx';
import { QueueTable } from '../components/QueueTable.jsx';
import { Field } from '../components/Field.jsx';
import { Icon } from '../components/Icon.jsx';
import { FeedbackForm } from '../components/FeedbackForm.jsx';
import { StatusFilter } from '../components/StatusFilter.jsx';
import { EmptyState, ErrorState, FormError, Skeleton, SkeletonRows } from '../components/States.jsx';

function TakeNumber({ board, onIssued }) {
  const { user } = useAuth();
  const toast = useToast();
  const [visit, setVisit] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const paused = board?.settings.intakeOpen === false;

  const submit = async (e) => {
    e.preventDefault();
    if (!visit) {
      setError('Choose the type of visit first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { ticket } = await api('/tickets', { method: 'POST', body: { visit } });
      toast.success(`You are ${ticket.label}. About ${ticket.estimatedWait} min to wait.`);
      setVisit('');
      onIssued();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="take panel" onSubmit={submit} noValidate>
      <div className="panel-head">
        <h2>What is the visit for?</h2>
        <span className="label">Issued to {user.initials}</span>
      </div>
      <div className="panel-body stack">
        <FormError message={error || (paused ? 'The clinic has paused new numbers for now. Please ask at the front desk.' : '')} />
        <fieldset className="visit-options">
          <legend className="visually-hidden">Visit type</legend>
          {VISITS.map((v, i) => (
            <label key={v.value} className={`visit-option${visit === v.value ? ' is-picked' : ''}`}>
              <input type="radio" name="visit" value={v.value} checked={visit === v.value} onChange={() => setVisit(v.value)} />
              <span className="mono visit-index">0{i + 1}</span>
              <span className="visit-name">{v.value}</span>
              <span className="visit-hint">{v.hint}</span>
            </label>
          ))}
        </fieldset>
        <div className="take-foot">
          <p className="take-estimate">
            {board ? (
              <>
                <span className="label">If you join now</span>
                <span>
                  <strong className="num">~{board.newcomerWait}</strong> min · {plural(board.waitingCount, 'person', 'people')} waiting
                </span>
              </>
            ) : (
              <Skeleton width={180} height={34} />
            )}
          </p>
          <button type="submit" className="btn btn-solid btn-lg" disabled={busy || paused}>
            {busy ? 'Issuing…' : paused ? 'Intake paused' : 'Take a number'}
            <Icon name="arrow" />
          </button>
        </div>
      </div>
    </form>
  );
}

function CheckToken() {
  const [value, setValue] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const number = value.trim().toUpperCase().replace(/^A-?/, '');
    if (!/^\d+$/.test(number)) {
      setResult({ tone: 'error', text: 'Enter a token number, for example 117.' });
      return;
    }
    setBusy(true);
    try {
      const { ticket: t } = await api(`/tickets/${number}`);
      const text =
        t.heldUntil
          ? `${t.label} has stepped away until ${clock(t.heldUntil)}.`
          : t.status === 'waiting'
          ? `${t.label} is #${t.position} in line, about ${t.estimatedWait} min.`
          : t.status === 'called'
            ? `${t.label} has been called to counter ${t.counter}.`
            : `${t.label} is ${STATUS_LABEL[t.status].toLowerCase()}.`;
      setResult({ tone: 'ok', text });
    } catch (err) {
      setResult({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Check a token</h2>
      </div>
      <form className="panel-body check-form" onSubmit={submit} noValidate>
        <Field label="Token number">
          {(props) => (
            <div className="input-affix">
              <span className="mono">A-</span>
              <input {...props} className="input mono" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="117" />
            </div>
          )}
        </Field>
        <button type="submit" className="btn" disabled={busy}>
          Check
        </button>
        {result && (
          <p className={`check-result is-${result.tone}`} role="status">
            {result.text}
          </p>
        )}
      </form>
    </section>
  );
}

export function PatientHome() {
  const { version } = useLive();
  const toast = useToast();
  const now = useNow(30_000);
  const [status, setStatus] = useStoredState('visit.filter', 'active');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const [cancelling, setCancelling] = useState(false);
  const [skipRating, setSkipRating] = useState(null);

  const mine = useResource(() => api('/tickets?mine=true'), [version]);
  const board = useResource(() => api('/board'), [version]);
  const list = useResource(
    () => api(`/tickets${query({ status: filterQuery(status), q })}`),
    [version, status, q],
  );

  const active = mine.data?.tickets.find((t) => t.status === 'waiting' || t.status === 'called');
  const lastClosed = mine.data?.tickets.filter((t) => t.status === 'done' || t.status === 'cancelled').at(-1);

  const previous = useRef(null);
  useEffect(() => {
    if (active?.status === 'called' && previous.current === 'waiting') {
      toast.info(`It is your turn. Go to counter ${active.counter}.`);
      navigator.vibrate?.([200, 100, 200]);
    }
    previous.current = active?.status ?? null;
  }, [active?.status, active?.counter, toast]);

  const cancel = async () => {
    setCancelling(true);
    try {
      await api(`/tickets/${active.number}`, { method: 'PATCH', body: { status: 'cancelled' } });
      toast.success(`${active.label} cancelled.`);
      mine.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCancelling(false);
    }
  };

  const counts = list.data?.counts;

  return (
    <>
      <PageHead eyebrow={new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })} title={active ? 'Your token' : 'Take a number'} />

      {board.data?.settings.announcement && (
        <p className="closed-note notice-note" role="status">
          <span className="label">Clinic notice</span>
          {board.data.settings.announcement}
        </p>
      )}

      <div className="visit-grid">
        <div className="visit-main">
          {mine.error && !mine.data ? (
            <ErrorState error={mine.error} onRetry={mine.reload} />
          ) : mine.loading ? (
            <Skeleton height={300} />
          ) : active ? (
            <>
              <TicketStub ticket={active} onCancel={active.status === 'waiting' ? cancel : null} cancelling={cancelling} />
              {active.status === 'waiting' && <StepAway ticket={active} onChanged={mine.reload} />}
            </>
          ) : (
            <>
              {lastClosed && (
                <p className="closed-note">
                  <span className="label">Last visit</span>
                  {lastClosed.label} was {STATUS_LABEL[lastClosed.status].toLowerCase()} at {clock(lastClosed.closedAt ?? lastClosed.issuedAt)}.
                </p>
              )}
              {lastClosed?.status === 'done' && !lastClosed.feedback && skipRating !== lastClosed.number && (
                <FeedbackForm ticket={lastClosed} onSaved={mine.reload} onClose={() => setSkipRating(lastClosed.number)} />
              )}
              <TakeNumber board={board.data} onIssued={mine.reload} />
            </>
          )}

          <section className="panel" aria-labelledby="queue-title">
            <div className="panel-head">
              <h2 id="queue-title">Queue</h2>
              <span className="label">Other patients are shown without initials</span>
            </div>
            <div className="panel-body stack">
              <div className="toolbar">
                <StatusFilter value={status} onChange={setStatus} counts={counts} keys={['active', 'done', 'cancelled', 'all']} />
                <label className="search">
                  <Icon name="search" size={16} />
                  <span className="visually-hidden">Search by token number</span>
                  <input className="input" type="search" placeholder="Token number" inputMode="numeric" value={search} onChange={(e) => setSearch(e.target.value)} />
                </label>
              </div>

              {list.error && <ErrorState error={list.error} onRetry={list.reload} />}
              {list.loading ? (
                <SkeletonRows />
              ) : list.data?.tickets.length === 0 ? (
                <EmptyState title="No tokens match">
                  {search ? 'Patients can search by token number only. ' : ''}Try another filter.
                </EmptyState>
              ) : (
                list.data && <QueueTable tickets={list.data.tickets} now={now} />
              )}
            </div>
          </section>
        </div>

        <aside className="visit-aside">
          <NowServing serving={board.data?.serving ?? []} loading={board.loading} />
          <CheckToken />
          {board.data && (
            <dl className="facts">
              <div>
                <dt className="label">Per visit</dt>
                <dd className="num">{board.data.settings.avgMinutes} min</dd>
              </div>
              <div>
                <dt className="label">Counters</dt>
                <dd className="num">{board.data.settings.openCounters}</dd>
              </div>
              <div>
                <dt className="label">Waiting</dt>
                <dd className="num">{board.data.waitingCount}</dd>
              </div>
            </dl>
          )}
        </aside>
      </div>
    </>
  );
}
