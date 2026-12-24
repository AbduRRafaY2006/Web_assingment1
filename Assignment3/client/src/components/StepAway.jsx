import { useState } from 'react';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../lib/api.js';
import { clock } from '../lib/format.js';

/** Lets a waiting patient keep their place while they are briefly out of the waiting room. */
export function StepAway({ ticket, onChanged }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = async (options, message) => {
    setBusy(true);
    try {
      const { ticket: updated } = await api(`/tickets/${ticket.number}/hold`, options);
      toast.success(message(updated));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  if (ticket.heldUntil) {
    return (
      <section className="closed-note notice-note step-away">
        <p>
          <strong>You have stepped away until {clock(ticket.heldUntil)}.</strong> Others may be called before you. After that you are back in line automatically.
        </p>
        <button type="button" className="btn btn-solid" disabled={busy} onClick={() => run({ method: 'DELETE' }, (t) => `Welcome back. You are number ${t.position} in line.`)}>
          I am back
        </button>
      </section>
    );
  }

  return (
    <section className="closed-note step-away">
      <p>
        <strong>Need to step out?</strong> Keep your place and skip being called for:
      </p>
      <div className="row-actions" role="group" aria-label="Step away for">
        {[10, 20, 30].map((minutes) => (
          <button key={minutes} type="button" className="btn btn-sm" disabled={busy} onClick={() => run({ method: 'POST', body: { minutes } }, (t) => `Your place is kept. Be back by ${clock(t.heldUntil)}.`)}>
            {minutes} min
          </button>
        ))}
      </div>
    </section>
  );
}
