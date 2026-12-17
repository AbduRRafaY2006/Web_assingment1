import { Icon } from './Icon.jsx';

export function NowServing({ serving, loading }) {
  return (
    <section className="serving" aria-labelledby="serving-title">
      <header className="serving-head">
        <h2 id="serving-title">Now serving</h2>
        <span className="label">Counter</span>
      </header>
      {loading ? (
        <p className="serving-empty">Loading…</p>
      ) : serving.length === 0 ? (
        <p className="serving-empty">No one is at a counter right now.</p>
      ) : (
        <ol className="serving-list">
          {serving.map((s) => (
            <li key={s.label}>
              <span className="num serving-token">{s.label}</span>
              <Icon name="arrow" size={22} />
              <span className="num serving-counter">{s.counter}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
