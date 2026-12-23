import { useEffect, useRef, useState } from 'react';
import { useLive } from '../context/LiveContext.jsx';
import { api } from '../lib/api.js';
import { useNow, useResource, useStoredState } from '../lib/useResource.js';
import { Icon } from '../components/Icon.jsx';

const FRESH_MS = 12_000;

function Flaps({ text, className = '' }) {
  return (
    <span className={`flaps ${className}`} aria-label={text}>
      {[...text].map((ch, i) => (
        <span key={`${i}-${ch}`} className={`flap${ch === '-' ? ' flap-dash' : ''}`} aria-hidden="true">
          {ch}
        </span>
      ))}
    </span>
  );
}

function useChime(enabled) {
  const ctx = useRef(null);
  const unlock = () => {
    ctx.current ??= new AudioContext();
    ctx.current.resume();
  };
  const play = () => {
    if (!enabled || !ctx.current) return;
    const ac = ctx.current;
    [659.25, 523.25].forEach((freq, i) => {
      const start = ac.currentTime + i * 0.32;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      osc.connect(gain).connect(ac.destination);
      osc.start(start);
      osc.stop(start + 1);
    });
  };
  return { unlock, play };
}

export function Board() {
  const { version, connected } = useLive();
  const now = useNow(5_000);
  const { data, error } = useResource(() => api('/board'), [version]);
  const [sound, setSound] = useStoredState('board.sound', false);
  const chime = useChime(sound);
  const seen = useRef(null);
  const [fresh, setFresh] = useState({});

  useEffect(() => {
    document.title = 'Display board · Clinic Queue';
    return () => {
      document.title = 'Clinic Queue';
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    const keys = data.serving.map((s) => `${s.label}@${s.counter}`);
    if (seen.current) {
      const added = keys.filter((k) => !seen.current.has(k));
      if (added.length) {
        const at = Date.now();
        setFresh((f) => ({ ...f, ...Object.fromEntries(added.map((k) => [k, at])) }));
        chime.play();
      }
    }
    seen.current = new Set(keys);
  }, [data]);

  useEffect(() => {
    const t = setInterval(() => {
      setFresh((f) => Object.fromEntries(Object.entries(f).filter(([, at]) => Date.now() - at < FRESH_MS)));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const toggleSound = () => {
    if (!sound) chime.unlock();
    setSound(!sound);
  };

  const date = new Date(now);

  return (
    <div className="board">
      <header className="board-top">
        <div className="board-brand">
          <span className="brand-mark" aria-hidden="true">
            A
          </span>
          <span>
            Clinic Queue
            <span className="label">Waiting room</span>
          </span>
        </div>
        <p className="board-clock">
          <span className="num">{date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</span>
          <span className="label">{date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </p>
      </header>

      <main className="board-grid">
        <section className="board-serving" aria-labelledby="board-serving-title" aria-live="assertive">
          <h1 id="board-serving-title" className="board-heading">
            <span>Now serving</span>
            <span>Counter</span>
          </h1>
          {error && !data ? (
            <p className="board-empty">The board cannot reach the clinic server. Retrying…</p>
          ) : !data ? null : data.serving.length === 0 ? (
            <p className="board-empty">All counters are free. The next number will appear here.</p>
          ) : (
            <ol className="board-rows">
              {data.serving.map((s) => (
                <li key={s.label} className={fresh[`${s.label}@${s.counter}`] ? 'is-fresh' : ''}>
                  <Flaps text={s.label} />
                  <Icon name="arrow" size={48} className="board-arrow" />
                  <Flaps text={String(s.counter)} className="flaps-counter" />
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="board-next" aria-labelledby="board-next-title">
          {data?.settings.announcement && (
            <p className="board-notice" role="status">
              <span className="label">Notice</span>
              {data.settings.announcement}
            </p>
          )}
          {data && !data.settings.intakeOpen && (
            <p className="board-notice is-paused" role="status">
              New numbers are paused. Please ask at the front desk.
            </p>
          )}
          <h2 id="board-next-title" className="board-heading">
            <span>Next in line</span>
          </h2>
          {data && data.next.length === 0 && <p className="board-empty board-empty-sm">No one is waiting.</p>}
          <ol className="board-next-list">
            {data?.next.map((n, i) => (
              <li key={n.label}>
                <span className="mono board-next-pos">{String(i + 1).padStart(2, '0')}</span>
                <span className="num">{n.label}</span>
                {n.priority && <span className="board-priority">Priority</span>}
              </li>
            ))}
          </ol>
          {data && (
            <dl className="board-facts">
              <div>
                <dt className="label">Waiting</dt>
                <dd className="num">{data.waitingCount}</dd>
              </div>
              <div>
                <dt className="label">New arrivals wait</dt>
                <dd className="num">~{data.newcomerWait} min</dd>
              </div>
            </dl>
          )}
        </aside>
      </main>

      <footer className="board-foot">
        <p>
          Numbers only, no names are shown.
        </p>
        <div className="board-controls">
          <span className="live" data-on={connected}>
            {connected ? 'Live' : 'Reconnecting'}
          </span>
          <button type="button" className="board-btn" onClick={toggleSound} aria-pressed={sound}>
            <Icon name={sound ? 'sound' : 'mute'} size={16} /> {sound ? 'Chime on' : 'Chime off'}
          </button>
          <button type="button" className="board-btn" onClick={() => document.documentElement.requestFullscreen?.()}>
            Full screen
          </button>
        </div>
      </footer>
    </div>
  );
}
