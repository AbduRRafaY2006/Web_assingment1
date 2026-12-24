import { useState } from 'react';
import { useLive } from '../context/LiveContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../lib/api.js';
import { APPOINTMENT_LABEL, clock, dayKey, plural } from '../lib/format.js';
import { useNow, useResource } from '../lib/useResource.js';
import { PageHead } from '../components/PageHead.jsx';
import { ConfirmButton } from '../components/ConfirmButton.jsx';
import { EmptyState, ErrorState, SkeletonRows } from '../components/States.jsx';

export function Schedule() {
  const { version } = useLive();
  const toast = useToast();
  const now = useNow(15_000);
  const [date, setDate] = useState(() => dayKey(new Date()));
  const [pending, setPending] = useState(null);
  const { data, error, loading, reload } = useResource(() => api(`/appointments?date=${date}`), [date, version]);
  const appointments = data?.appointments ?? [];
  const expected = appointments.filter((a) => a.status === 'booked').length;

  const run = async (a, action, message) => {
    setPending(a.id);
    try {
      toast.success(message(await api(`/appointments/${a.id}/${action}`, { method: 'POST' })));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPending(null);
      reload();
    }
  };

  return (
    <>
      <PageHead eyebrow="Staff" title="Appointments">
        <label className="label" htmlFor="schedule-date">Day</label>
        <input id="schedule-date" type="date" className="input input-compact" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </PageHead>
      <section className="panel" aria-labelledby="schedule-title">
        <div className="panel-head">
          <h2 id="schedule-title">Bookings</h2>
          <span className="label">{data && `${plural(expected, 'patient')} still expected`}</span>
        </div>
        <div className="panel-body">
          {error && <ErrorState error={error} onRetry={reload} />}
          {loading ? (
            <SkeletonRows />
          ) : data && appointments.length === 0 ? (
            <EmptyState title="No appointments on this day">Patients book from their Appointments page.</EmptyState>
          ) : (
            data && (
              <div className="qt-wrap">
                <table className="qt">
                  <caption className="visually-hidden">Appointments on the chosen day</caption>
                  <thead>
                    <tr>
                      <th scope="col">Time</th>
                      <th scope="col">Initials</th>
                      <th scope="col">Visit</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="qt-actions-head">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {appointments.map((a) => {
                      const open = now >= new Date(a.checkInFrom).getTime();
                      return (
                        <tr key={a.id} className={`qt-row${a.status === 'cancelled' ? ' is-cancelled' : ''}`}>
                          <th scope="row" data-label="Time"><span className="qt-token num">{clock(a.slot)}</span></th>
                          <td data-label="Initials" className="mono">{a.initials ?? '—'}</td>
                          <td data-label="Visit">{a.visit}</td>
                          <td data-label="Status">{APPOINTMENT_LABEL[a.status]}{a.token && ` · ${a.token}`}</td>
                          <td className="qt-actions">
                            {a.status === 'booked' && (
                              <>
                                <button type="button" className="btn btn-sm btn-solid" disabled={pending === a.id || !open} title={open ? undefined : `Opens at ${clock(a.checkInFrom)}`} onClick={() => run(a, 'check-in', ({ ticket }) => `${a.initials} checked in as ${ticket.label}.`)}>
                                  Check in
                                </button>
                                <ConfirmButton className="btn btn-sm btn-danger" disabled={pending === a.id} onConfirm={() => run(a, 'cancel', () => 'Appointment cancelled.')}>
                                  Cancel
                                </ConfirmButton>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </section>
    </>
  );
}
