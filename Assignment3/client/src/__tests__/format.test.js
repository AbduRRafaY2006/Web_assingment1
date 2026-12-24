import { describe, expect, it } from 'vitest';
import { duration } from '../lib/format.js';

describe('duration', () => {
  it('formats missing, short and long durations', () => {
    expect(duration(null)).toBe('—');
    expect(duration(0.4)).toBe('<1 min');
    expect(duration(12.4)).toBe('12 min');
    expect(duration(60)).toBe('1 h');
    expect(duration(95)).toBe('1 h 35 min');
  });

  it('carries rounded minutes into the hour', () => {
    expect(duration(59.6)).toBe('1 h');
    expect(duration(119.7)).toBe('2 h');
  });
});
