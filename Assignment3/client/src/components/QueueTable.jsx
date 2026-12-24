import { Fragment } from 'react';
import { clock, minutesSince, duration } from '../lib/format.js';
import { PriorityTag, StatusTag } from './StatusTag.jsx';

function WaitCell({ ticket, now }) {
  switch (ticket.status) {
    case 'waiting':
      if (ticket.heldUntil) return <strong>Away until {clock(ticket.heldUntil)}</strong>;
      return (
        <>
          <strong>~{ticket.estimatedWait} min</strong>
          <span className="muted"> · #{ticket.position}</span>
        </>
      );
    case 'called':
      return (
        <>
          <strong>Counter {ticket.counter}</strong>
          <span className="muted"> · {duration(minutesSince(ticket.calledAt, now))}</span>
        </>
      );
    case 'done':
      return <span className="muted">Waited {duration((new Date(ticket.calledAt) - new Date(ticket.issuedAt)) / 60_000)}</span>;
    default:
      return <span className="muted">—</span>;
  }
}

export function QueueTable({ tickets, staff = false, now, renderActions, expanded, renderDetail, onToggle }) {
  const columns = staff ? 7 : 5;
  return (
    <div className="qt-wrap">
      <table className={`qt${staff ? ' qt-staff' : ''}`}>
        <caption className="visually-hidden">Tokens in the queue</caption>
        <thead>
          <tr>
            <th scope="col">Token</th>
            {staff && <th scope="col">Initials</th>}
            <th scope="col">Visit</th>
            <th scope="col">Status</th>
            <th scope="col">Issued</th>
            <th scope="col">Wait</th>
            {staff && (
              <th scope="col" className="qt-actions-head">
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {tickets.map((t) => (
            <Fragment key={t.number}>
              <tr className={`qt-row is-${t.status}${t.mine ? ' is-mine' : ''}${expanded === t.number ? ' is-open' : ''}`}>
                <th scope="row" data-label="Token">
                  {onToggle ? (
                    <button
                      type="button"
                      className="qt-token num"
                      onClick={() => onToggle(t.number)}
                      aria-expanded={expanded === t.number}
                      title="Show history"
                    >
                      {t.label}
                    </button>
                  ) : (
                    <span className="qt-token num">{t.label}</span>
                  )}
                  {t.mine && <span className="qt-mine label">Yours</span>}
                </th>
                {staff && (
                  <td data-label="Initials" className="mono">
                    {t.initials}
                    {t.walkIn && <span className="label qt-walkin">walk-in</span>}
                  </td>
                )}
                <td data-label="Visit">
                  {t.visit}
                  {staff && t.appointment && <span className="label qt-walkin">appt {clock(t.appointment)}</span>}
                </td>
                <td data-label="Status">
                  <span className="qt-status">
                    <StatusTag status={t.status} />
                    {t.priority && t.status === 'waiting' && <PriorityTag />}
                  </span>
                </td>
                <td data-label="Issued" className="mono">
                  {clock(t.issuedAt)}
                </td>
                <td data-label="Wait" className="qt-wait">
                  <WaitCell ticket={t} now={now} />
                </td>
                {staff && <td className="qt-actions">{renderActions?.(t)}</td>}
              </tr>
              {expanded === t.number && renderDetail && (
                <tr className="qt-detail">
                  <td colSpan={columns}>{renderDetail(t)}</td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
