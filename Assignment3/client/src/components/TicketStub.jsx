import { clock, plural } from '../lib/format.js';
import { PriorityTag, StatusTag } from './StatusTag.jsx';

const MAX_CELLS = 15;

function Tally({ ahead }) {
  const shown = Math.min(ahead, MAX_CELLS);
  return (
    <div className="tally">
      <div className="tally-cells" aria-hidden="true">
        {Array.from({ length: shown }, (_, i) => (
          <span key={i} />
        ))}
        {ahead > shown && <em>+{ahead - shown}</em>}
        <span className="tally-you" />
      </div>
      <p>{ahead === 0 ? 'You are next in line.' : `${plural(ahead, 'person', 'people')} ahead of you`}</p>
    </div>
  );
}

export function TicketStub({ ticket, onCancel, cancelling }) {
  const called = ticket.status === 'called';
  const away = Boolean(ticket.heldUntil);

  return (
    <article className={`stub${called ? ' is-called' : ''}`} aria-live="polite">
      <div className="stub-main">
        <div className="stub-top">
          <span className="label">Token · {ticket.visit}</span>
          {ticket.priority && !called && <PriorityTag />}
        </div>

        <p className="stub-number num">
          <span className="visually-hidden">Your token is </span>
          {ticket.label}
        </p>

        <dl className="stub-facts">
          <div>
            <dt className="label">Issued</dt>
            <dd className="mono">{clock(ticket.issuedAt)}</dd>
          </div>
          <div>
            <dt className="label">Initials</dt>
            <dd className="mono">{ticket.initials}</dd>
          </div>
          <div>
            <dt className="label">Status</dt>
            <dd>
              <StatusTag status={ticket.status} />
            </dd>
          </div>
        </dl>

        {called ? (
          <p className="stub-note">Please go to the counter now. Staff will close your token when the visit ends.</p>
        ) : (
          <>
            {!away && <Tally ahead={(ticket.position ?? 1) - 1} />}
            {onCancel && (
              <button type="button" className="btn btn-danger btn-sm stub-cancel" onClick={onCancel} disabled={cancelling}>
                {cancelling ? 'Cancelling…' : 'Cancel my token'}
              </button>
            )}
          </>
        )}
      </div>

      <div className="stub-side">
        {called ? (
          <>
            <span className="label">Your turn · go to</span>
            <span className="stub-side-word">Counter</span>
            <p className="num stub-big">{ticket.counter}</p>
          </>
        ) : away ? (
          <>
            <span className="label">Stepped away until</span>
            <p className="num stub-away">{clock(ticket.heldUntil)}</p>
          </>
        ) : (
          <>
            <span className="label">Place in line</span>
            <p className="num stub-big">{ticket.position}</p>
            <div className="stub-est">
              <span className="label">Est. wait</span>
              <p>
                <strong className="num">{ticket.estimatedWait}</strong> min
              </p>
            </div>
          </>
        )}
      </div>
    </article>
  );
}
