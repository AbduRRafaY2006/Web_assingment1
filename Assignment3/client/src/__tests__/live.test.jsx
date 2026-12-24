import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { LiveProvider, useLive } from '../context/LiveContext.jsx';

function Probe() {
  const { version, connected, label } = useLive();
  return <p>{`${version} ${connected} ${label}`}</p>;
}

const source = { addEventListener: vi.fn(), close: vi.fn() };
const EventSourceMock = vi.fn(function () { return source; });
beforeEach(() => {
  vi.useFakeTimers();
  EventSourceMock.mockClear();
  vi.stubGlobal('EventSource', EventSourceMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('polling mode refreshes every 5 seconds without opening a stream', () => {
  vi.stubEnv('VITE_LIVE_MODE', 'polling');
  render(<LiveProvider><Probe /></LiveProvider>);
  expect(screen.getByText('0 true Auto-refresh')).toBeTruthy();
  act(() => vi.advanceTimersByTime(10_000));
  expect(screen.getByText('2 true Auto-refresh')).toBeTruthy();
  expect(EventSourceMock).not.toHaveBeenCalled();
});

test('the normal mode still uses the live stream', () => {
  render(<LiveProvider><Probe /></LiveProvider>);
  expect(EventSourceMock).toHaveBeenCalledWith('/api/events');
  expect(screen.getByText('0 false Reconnecting')).toBeTruthy();
  act(() => source.onopen());
  expect(screen.getByText('0 true Live')).toBeTruthy();
});
