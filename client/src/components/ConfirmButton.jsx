import { useEffect, useState } from 'react';

// Two-step destructive button: first click arms it, second click within 3 s confirms.
export function ConfirmButton({ children, confirmLabel = 'Sure?', onConfirm, className = '', ...rest }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  return (
    <button
      type="button"
      className={`${className}${armed ? ' is-armed' : ''}`}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      onBlur={() => setArmed(false)}
      {...rest}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}
