import { useState } from 'react';
import { useLive } from '../context/LiveContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../lib/api.js';
import { clock, duration, minutesSince, plural } from '../lib/format.js';
import { useNow, useResource } from '../lib/useResource.js';
import { PageHead } from '../components/PageHead.jsx';
import { ErrorState, Skeleton } from '../components/States.jsx';
import { Icon } from '../components/Icon.jsx';
import { Stars } from '../components/FeedbackForm.jsx';

const hh = (h) => String(h).padStart(2, '0');

function ArrivalsChart({ hours }) {
  const [asTable, setAsTable] = useState(false);
  const max = Math.max(1, ...hours.map((h) => h.issued));
  const step = Math.max(1, Math.ceil(max / 3));
  const top = step * 3;
  const peak = hours.findIndex((h) => h.issued === max);

  return (
    <section className="panel chart-panel" aria-labelledby="arrivals-title">
      <div className="panel-head">
        <h2 id="arrivals-title">Arrivals by hour</h2>
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => setAsTable(!asTable)}>
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>
      <div className="panel-body">
        {asTable ? (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Hour</th>
                <th scope="col">Tokens issued</th>
              </tr>
            </thead>
            <tbody>
              {hours.map((h) => (
                <tr key={h.hour}>
                  <td className="mono">
                    {hh(h.hour)}:00–{hh(h.hour + 1)}:00
                  </td>
                  <td className="mono">{h.issued}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <figure className="chart">
            <div className="chart-plot">
              <div className="chart-grid" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} style={{ bottom: `${(i / 3) * 100}%` }}>
                    <em className="mono">{i * step}</em>
                  </span>
                ))}
              </div>
              <ol className="chart-bars">
                {hours.map((h, i) => (
                  <li key={h.hour} style={{ '--v': h.issued / top }} tabIndex={0} aria-label={`${hh(h.hour)}:00, ${plural(h.issued, 'token')}`}>
                    <span className="chart-bar" />
                    {i === peak && <span className="chart-value mono">{h.issued}</span>}
                    <span className="chart-tip" role="tooltip">
                      <span className="mono">
                        {hh(h.hour)}:00–{hh(h.hour + 1)}:00
                      </span>
                      <strong>{plural(h.issued, 'token')}</strong>
                    </span>
                    <span className="chart-tick mono">{hh(h.hour)}</span>
                  </li>
                ))}
              </ol>
            </div>
            <figcaption className="label">Tokens issued per hour, today. Peak hour is labelled.</figcaption>
          </figure>
        )}
      </div>
    </section>
  );
}

function Calibration({ stats, onApplied }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const measured = stats.avgService;
  const configured = stats.configuredMinutes;
  const suggested = measured == null ? null : Math.min(60, Math.max(1, Math.round(measured)));

  const apply = async () => {
    setBusy(true);
    try {
      await api('/settings', { method: 'PATCH', body: { avgMinutes: suggested } });
      toast.success(`Estimates now use ${suggested} min per patient.`);
      onApplied();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel calibration" aria-labelledby="calibration-title">
      <div className="panel-head">
        <h2 id="calibration-title">Estimate check</h2>
      </div>
      <div className="panel-body stack">
        <div className="calibration-compare">
          <div>
            <span className="label">Estimates use</span>
            <p className="num">{configured}</p>
            <span className="muted">min per patient</span>
          </div>
          <div>
            <span className="label">Measured today</span>
            <p className="num">{measured ?? '—'}</p>
            <span className="muted">min at the counter</span>
          </div>
        </div>
        {suggested == null ? (
          <p className="muted">No finished visits yet today, so there is nothing to compare.</p>
        ) : suggested === configured ? (
          <p>The setting matches what the counters are doing. No change needed.</p>
        ) : (
          <>
            <p>
              Visits are taking {suggested > configured ? 'longer' : 'less time'} than patients are told. Using {suggested} min makes
              their estimates more honest.
            </p>
            <button type="button" className="btn btn-solid" onClick={apply} disabled={busy}>
              {busy ? 'Updating…' : `Use ${suggested} min per patient`}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

export function Insights() {
  const { version } = useLive();
  const now = useNow(30_000);
  const { data: stats, error, loading, reload } = useResource(() => api('/stats/today'), [version]);

  const head = (
    <PageHead
      eyebrow={`Summary · ${new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}`}
      title="Today at the clinic"
    >
      <a className="btn" href="/api/stats/export.csv" download>
        <Icon name="arrow" size={16} /> Download CSV
      </a>
    </PageHead>
  );

  if (error && !stats) {
    return (
      <>
        {head}
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }
  if (loading) {
    return (
      <>
        {head}
        <Skeleton height={120} />
        <Skeleton height={320} style={{ marginTop: 24 }} />
      </>
    );
  }

  const maxIssued = Math.max(1, ...stats.visits.map((v) => v.issued));
  const tiles = [
    { label: 'Tokens issued', value: stats.issued, note: `${stats.status.waiting} waiting now` },
    { label: 'Visits done', value: stats.status.done, note: `${stats.status.called} at a counter` },
    { label: 'Average wait', value: stats.avgWait ?? '—', unit: 'min', note: 'from token to call' },
    { label: 'Average visit', value: stats.avgService ?? '—', unit: 'min', note: 'at the counter' },
    { label: 'Cancelled', value: stats.cancelRate, unit: '%', note: plural(stats.status.cancelled, 'token') },
    { label: 'Patient rating', value: stats.feedback.avgRating ?? '—', unit: stats.feedback.avgRating ? '/5' : '', note: plural(stats.feedback.count, 'rating') },
  ];
  const maxStars = Math.max(1, ...stats.feedback.stars.map((s) => s.n));

  return (
    <>
      {head}

      <dl className="tiles">
        {tiles.map((t) => (
          <div key={t.label} className="tile">
            <dt className="label">{t.label}</dt>
            <dd>
              <span className="num tile-value">{t.value}</span>
              {t.unit && <span className="tile-unit">{t.unit}</span>}
            </dd>
            <dd className="muted tile-note">{t.note}</dd>
          </div>
        ))}
      </dl>

      {stats.oldestWaitingSince && (
        <p className="oldest">
          <span className="label">Longest current wait</span>
          <span>
            The earliest waiting token was issued at <strong className="mono">{clock(stats.oldestWaitingSince)}</strong>,{' '}
            {duration(minutesSince(stats.oldestWaitingSince, now))} ago.
          </span>
        </p>
      )}

      <div className="insights-grid">
        <ArrivalsChart hours={stats.hours} />
        <Calibration stats={stats} onApplied={reload} />
      </div>

      <section className="panel" aria-labelledby="visits-title">
        <div className="panel-head">
          <h2 id="visits-title">By visit type</h2>
        </div>
        <div className="panel-body">
          <table className="data-table visits-table">
            <thead>
              <tr>
                <th scope="col">Visit</th>
                <th scope="col">Issued</th>
                <th scope="col">Done</th>
                <th scope="col">Average wait</th>
              </tr>
            </thead>
            <tbody>
              {stats.visits.map((v) => (
                <tr key={v.visit}>
                  <th scope="row">{v.visit}</th>
                  <td>
                    <span className="inline-bar">
                      <span style={{ width: `${(v.issued / maxIssued) * 100}%` }} />
                      <em className="mono">{v.issued}</em>
                    </span>
                  </td>
                  <td className="mono">{v.served}</td>
                  <td className="mono">{v.avgWait == null ? '—' : `${v.avgWait} min`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="insights-grid">
        <section className="panel" aria-labelledby="feedback-title">
          <div className="panel-head">
            <h2 id="feedback-title">Patient feedback</h2>
            <span className="label">{plural(stats.feedback.count, 'rating')} today</span>
          </div>
          <div className="panel-body stack">
            <table className="data-table">
              <tbody>
                {stats.feedback.stars.map((s) => (
                  <tr key={s.rating}>
                    <th scope="row">
                      <Stars rating={s.rating} />
                    </th>
                    <td>
                      <span className="inline-bar">
                        <span style={{ width: `${(s.n / maxStars) * 100}%` }} />
                        <em className="mono">{s.n}</em>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <span className="label">Latest comments</span>
            {stats.feedback.recent.length === 0 ? (
              <p className="muted">No comments yet today.</p>
            ) : (
              <ul className="notes-list">
                {stats.feedback.recent.map((c) => (
                  <li key={c.label + c.at}>
                    <span className="mono">{c.label}</span>
                    <Stars rating={c.rating} />
                    <span>“{c.comment}”</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel" aria-labelledby="counters-title">
          <div className="panel-head">
            <h2 id="counters-title">By counter</h2>
          </div>
          <div className="panel-body">
            {stats.counters.length === 0 ? (
              <p className="muted">No finished visits yet today.</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Counter</th>
                    <th scope="col">Visits done</th>
                    <th scope="col">Average visit</th>
                    <th scope="col">Average wait</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.counters.map((c) => (
                    <tr key={c.counter}>
                      <th scope="row">Counter {c.counter}</th>
                      <td className="mono">{c.served}</td>
                      <td className="mono">{c.avgService == null ? '—' : `${c.avgService} min`}</td>
                      <td className="mono">{c.avgWait == null ? '—' : `${c.avgWait} min`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
