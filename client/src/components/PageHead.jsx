import { useLive } from '../context/LiveContext.jsx';

export function PageHead({ eyebrow, title, children }) {
  const { connected } = useLive();
  return (
    <header className="page-head">
      <div>
        <p className="label page-eyebrow">
          {eyebrow}
          <span className="live" data-on={connected}>
            {connected ? 'Live' : 'Reconnecting'}
          </span>
        </p>
        <h1>{title}</h1>
      </div>
      {children && <div className="page-head-tools">{children}</div>}
    </header>
  );
}
