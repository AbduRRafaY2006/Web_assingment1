import { useState } from 'react';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../lib/api.js';
import { Field } from './Field.jsx';
import { FormError } from './States.jsx';

export const RATING_LABEL = { 1: 'Poor', 2: 'Fair', 3: 'Okay', 4: 'Good', 5: 'Excellent' };

export function Stars({ rating }) {
  return (
    <span className="stars mono" aria-label={`${rating} out of 5`}>
      {'★'.repeat(rating)}
      <span className="stars-off">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}

export function FeedbackForm({ ticket, onSaved, onClose }) {
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) {
      setErrors({ rating: 'Choose 1 to 5 stars.' });
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(`/tickets/${ticket.number}/feedback`, { method: 'POST', body: { rating, comment } });
      toast.success('Thanks for the feedback.');
      onSaved();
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
        <h2>How was your visit?</h2>
        <span className="label">{ticket.label} · {ticket.visit}</span>
      </div>
      <div className="panel-body stack">
        <FormError message={error} />
        <div className="field">
          <span className="label" id={`rate-${ticket.number}`}>
            Rating
          </span>
          <div className="segmented rating-pick" role="group" aria-labelledby={`rate-${ticket.number}`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-pressed={rating === n} title={RATING_LABEL[n]} onClick={() => setRating(n)}>
                {n} ★
              </button>
            ))}
          </div>
          {errors.rating ? <p className="field-error">{errors.rating}</p> : rating > 0 && <p className="field-hint">{RATING_LABEL[rating]}</p>}
        </div>
        <Field label="Comment (optional)" error={errors.comment} hint={`${comment.length}/300`}>
          {(props) => (
            <textarea {...props} className="input textarea" maxLength={300} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
          )}
        </Field>
        <div className="row-actions">
          <button type="submit" className="btn btn-solid" disabled={busy}>
            {busy ? 'Sending…' : 'Send feedback'}
          </button>
          {onClose && (
            <button type="button" className="btn btn-quiet" onClick={onClose}>
              Not now
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
