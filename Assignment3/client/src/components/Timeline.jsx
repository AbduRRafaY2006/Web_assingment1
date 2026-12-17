import { clock, STATUS_LABEL } from '../lib/format.js';

export function Timeline({ history }) {
  return (
    <ol className="timeline">
      {history.map((h, i) => (
        <li key={i} className={`timeline-step is-${h.status}`}>
          <span className="mono">{clock(h.at)}</span>
          <span>
            {STATUS_LABEL[h.status]}
            {h.status === 'called' && h.counter ? ` to counter ${h.counter}` : ''}
          </span>
        </li>
      ))}
    </ol>
  );
}
