import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, ApiError, query, setUnauthorizedHandler } from '../lib/api.js';

function mockFetch(status, body) {
  globalThis.fetch = vi.fn().mockResolvedValue({
    status,
    ok: status >= 200 && status < 300,
    json: () => Promise.resolve(body),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  setUnauthorizedHandler(() => {});
});

describe('api()', () => {
  test('writes are sent as JSON so the server CSRF check accepts them', async () => {
    mockFetch(201, { ticket: { label: 'A-101' } });
    await api('/tickets', { method: 'POST', body: { visit: 'General' } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/tickets');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"visit":"General"}');
  });

  test('validation errors keep the per-field messages', async () => {
    mockFetch(422, { error: 'Check the highlighted fields.', fields: { initials: 'Initials must be 2 or 3 letters.' } });
    const err = await api('/auth/register', { method: 'POST', body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(err.fields.initials).toMatch(/2 or 3 letters/);
  });

  test('a 401 on a protected route signs the user out locally', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    mockFetch(401, { error: 'Sign in to continue.' });
    await expect(api('/tickets')).rejects.toThrow('Sign in to continue.');
    expect(handler).toHaveBeenCalledOnce();
  });

  test('a 403 is reported without signing out', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    mockFetch(403, { error: 'Only staff accounts can do this.' });
    const err = await api('/settings', { method: 'PATCH', body: { avgMinutes: 5 } }).catch((e) => e);
    expect(err.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  test('network failures become a readable error', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(api('/board')).rejects.toThrow('Cannot reach the server');
  });
});

test('query() drops empty values', () => {
  expect(query({ status: 'waiting,called', q: '', visit: undefined })).toBe('?status=waiting%2Ccalled');
});
