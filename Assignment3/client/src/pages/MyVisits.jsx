import { Fragment, useState } from 'react';
import { useLive } from '../context/LiveContext.jsx';
import { api } from '../lib/api.js';
import { clock, duration } from '../lib/format.js';
import { useResource } from '../lib/useResource.js';
import { PageHead } from '../components/PageHead.jsx';
import { StatusTag } from '../components/StatusTag.jsx';
import { Timeline } from '../components/Timeline.jsx';
import { FeedbackForm, Stars } from '../components/FeedbackForm.jsx';
import { EmptyState, ErrorState, Skeleton, SkeletonRows } from '../components/States.jsx';

function VisitHistory({ number }) {
  const { version } = useLive();
  const { data, error, loading } = useResource(() => api(`/tickets/${number}`), [number, version]);
  if (loading) return <Skeleton height={40} />;
  if (error) return <p className="field-error">{error.message}</p>;
  return (
    <div className="history">
      <span className="label">History</span>
      <Timeline history={data.ticket.history} />
      {data.ticket.feedback?.comment && (
        <p className="muted">
          Your comment: “{data.ticket.feedback.comment}”
        </p>
      )}
    </div>
  );
}

const waited = (t) => (t.calledAt ? duration((new Date(t.calledAt) - new Date(t.issuedAt)) / 60_000) : '—');

export function MyVisits() {
  const { version } = useLive();
  const { data, error, loading, reload } = useResource(() => api('/tickets?mine=true'), [version]);
  const [rating, setRating] = useState(null);
  const [expanded, setExpanded] = useState(null);

  const tickets = [...(data?.tickets ?? [])].reverse();
  const done = tickets.filter((t) => t.status === 'done');
  const waits = done.filter((t) => t.calledAt).map((t) => (new Date(t.calledAt) - new Date(t.issuedAt)) / 60_000);
  const avgWait = waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : null;
  const rated = done.filter((t) => t.feedback);
  const toRate = tickets.find((t) => t.number === rating);

  const tiles = [
    { label: 'Tokens taken', value: tickets.length },
    { label: 'Visits done', value: done.length },
    { label: 'Your average wait', value: avgWait == null ? '—' : Math.round(avgWait), unit: avgWait == null ? '' : 'min' },
    { label: 'Visits rated', value: `${rated.length}/${done.length}` },
  ];

  return (
    <>
      <PageHead eyebrow="Patient" title="My visits" />

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading ? (
        <>
          <Skeleton height={100} />
          <SkeletonRows />
        </>
      ) : (
        <div className="stack">
          <dl className="tiles">
            {tiles.map((t) => (
              <div key={t.label} className="tile">
                <dt className="label">{t.label}</dt>
                <dd>
                  <span className="num tile-value">{t.value}</span>
                  {t.unit && <span className="tile-unit">{t.unit}</span>}
                </dd>
              </div>
            ))}
          </dl>

          {toRate && (
            <FeedbackForm
              ticket={toRate}
              onClose={() => setRating(null)}
              onSaved={() => {
                setRating(null);
                reload();
              }}
            />
          )}

          <section className="panel" aria-labelledby="visits-history-title">
            <div className="panel-head">
              <h2 id="visits-history-title">Every token you have taken</h2>
              <span className="label">Newest first</span>
            </div>
            <div className="panel-body">
              {tickets.length === 0 ? (
                <EmptyState title="No visits yet">Take a number from “My visit” and it will show up here.</EmptyState>
              ) : (
                <div className="qt-wrap">
                  <table className="qt">
                    <caption className="visually-hidden">Your visit history</caption>
                    <thead>
                      <tr>
                        <th scope="col">Token</th>
                        <th scope="col">Date</th>
                        <th scope="col">Visit</th>
                        <th scope="col">Status</th>
                        <th scope="col">Waited</th>
                        <th scope="col">Feedback</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tickets.map((t) => (
                        <Fragment key={t.number}>
                          <tr className={`qt-row is-${t.status}${expanded === t.number ? ' is-open' : ''}`}>
                            <th scope="row" data-label="Token">
                              <button
                                type="button"
                                className="qt-token num"
                                aria-expanded={expanded === t.number}
                                title="Show history"
                                onClick={() => setExpanded(expanded === t.number ? null : t.number)}
                              >
                                {t.label}
                              </button>
                            </th>
                            <td data-label="Date" className="mono">
                              {new Date(t.issuedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })} {clock(t.issuedAt)}
                            </td>
                            <td data-label="Visit">{t.visit}</td>
                            <td data-label="Status">
                              <StatusTag status={t.status} />
                            </td>
                            <td data-label="Waited" className="mono">
                              {waited(t)}
                            </td>
                            <td data-label="Feedback">
                              {t.feedback ? (
                                <Stars rating={t.feedback.rating} />
                              ) : t.status === 'done' ? (
                                <button type="button" className="btn btn-sm" onClick={() => setRating(t.number)}>
                                  Rate visit
                                </button>
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </td>
                          </tr>
                          {expanded === t.number && (
                            <tr className="qt-detail">
                              <td colSpan={6}>
                                <VisitHistory number={t.number} />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
