import { FILTERS, filterCount } from '../lib/format.js';

export function StatusFilter({ value, onChange, counts, keys = FILTERS.map((f) => f.key) }) {
  return (
    <div className="segmented" role="group" aria-label="Filter by status">
      {FILTERS.filter((f) => keys.includes(f.key)).map((f) => (
        <button key={f.key} type="button" aria-pressed={value === f.key} onClick={() => onChange(f.key)}>
          {f.label}
          {counts && <span className="seg-count">{filterCount(f.key, counts)}</span>}
        </button>
      ))}
    </div>
  );
}
