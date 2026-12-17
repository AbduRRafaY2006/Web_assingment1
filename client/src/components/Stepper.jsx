import { useEffect, useState } from 'react';
import { Icon } from './Icon.jsx';

export function Stepper({ id, value, min, max, suffix, onCommit, disabled }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = (next) => {
    const n = Number(next);
    if (!Number.isInteger(n) || n < min || n > max) {
      setDraft(String(value));
      return;
    }
    setDraft(String(n));
    if (n !== value) onCommit(n);
  };

  return (
    <div className="stepper">
      <button type="button" className="btn btn-icon" onClick={() => commit(value - 1)} disabled={disabled || value <= min} aria-label="Decrease">
        <Icon name="minus" size={16} />
      </button>
      <input
        id={id}
        className="input mono"
        inputMode="numeric"
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
        onBlur={() => commit(draft)}
        onKeyDown={(e) => e.key === 'Enter' && commit(draft)}
      />
      {suffix && <span className="stepper-suffix label">{suffix}</span>}
      <button type="button" className="btn btn-icon" onClick={() => commit(value + 1)} disabled={disabled || value >= max} aria-label="Increase">
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}
