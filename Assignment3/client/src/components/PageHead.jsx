import { useLive } from '../context/LiveContext.jsx';

export function PageHead({ eyebrow, title, children }) {
  const { connected, label } = useLive();
  return (
    <header className="page-head">
      <div>
        <p className="label page-eyebrow">
          {eyebrow}
          <span className="live" data-on={connected}>
            {label}
          </span>
        </p>
        <h1>{title}</h1>
      </div>
      {children && <div className="page-head-tools">{children}</div>}
    </header>
  );
}
