import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { ToastProvider } from '../context/ToastContext.jsx';
import { Appointments } from '../pages/Appointments.jsx';
import { Schedule } from '../pages/Schedule.jsx';
import { StepAway } from '../components/StepAway.jsx';
import { TicketStub } from '../components/TicketStub.jsx';
import { QueueTable } from '../components/QueueTable.jsx';
import { clock } from '../lib/format.js';

const at = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();
const appointment = (minutes, extra = {}) => ({
  id: 'a1', visit: 'General', slot: at(minutes), status: 'booked', token: null, initials: 'AL',
  checkInFrom: at(minutes - 15), checkInUntil: at(minutes + 15), ...extra,
});
const ticket = {
  number: 119, label: 'A-119', initials: 'KH', visit: 'General', status: 'waiting', priority: false, issuedAt: at(-5),
  position: 2, estimatedWait: 8, heldUntil: null, mine: true,
};

let routes;
let calls;
beforeEach(() => {
  calls = [];
  routes = {};
  vi.stubGlobal('fetch', vi.fn(async (url, { method, body }) => {
    const key = `${method} ${url.replace('/api', '').split('?')[0]}`;
    calls.push({ key, body: body && JSON.parse(body) });
    const [status, data] = routes[key] ?? [404, { error: `No fake for ${key}` }];
    return new Response(JSON.stringify(data), { status });
  }));
});
afterEach(() => vi.unstubAllGlobals());

const show = (ui) => render(<MemoryRouter><ToastProvider>{ui}</ToastProvider></MemoryRouter>);

describe('Appointments', () => {
  test('booking needs a visit type and a free time, then sends both', async () => {
    const free = at(60 * 24);
    routes['GET /appointments'] = [200, { appointments: [] }];
    routes['GET /appointments/slots'] = [200, { slots: [{ slot: free, free: 2 }, { slot: at(60 * 25), free: 0 }] }];
    routes['POST /appointments'] = [201, { appointment: appointment(60 * 24) }];
    show(<Appointments />);

    expect((await screen.findByRole('button', { name: /unavailable/i })).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));
    expect(screen.getByText('Choose a visit type.')).toBeTruthy();
    expect(screen.getByText('Choose a time.')).toBeTruthy();

    await userEvent.selectOptions(screen.getByLabelText('Visit'), 'Vaccination');
    await userEvent.click(screen.getByRole('button', { name: /2 free/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));
    expect(await screen.findByText(/^Booked for/)).toBeTruthy();
    expect(calls.find((c) => c.key === 'POST /appointments').body).toEqual({ visit: 'Vaccination', slot: free });
  });

  test('check-in is only enabled near the booked time', async () => {
    routes['GET /appointments'] = [200, { appointments: [appointment(120)] }];
    const { unmount } = show(<Appointments />);
    expect((await screen.findByRole('button', { name: /check in/i })).disabled).toBe(true);
    unmount();
    routes['GET /appointments'] = [200, { appointments: [appointment(5)] }];
    show(<Appointments />);
    expect((await screen.findByRole('button', { name: /check in/i })).disabled).toBe(false);
  });

  test('staff get actions only for patients who are still expected', async () => {
    routes['GET /appointments'] = [200, { appointments: [appointment(5), appointment(5, { id: 'a2', initials: 'BO', status: 'cancelled' })] }];
    show(<Schedule />);
    expect(await screen.findByText('BO')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Check in' })).toHaveLength(1);
    expect(screen.getByText('1 patient still expected')).toBeTruthy();
  });
});

describe('Step away', () => {
  test('choosing a duration sends it and reloads', async () => {
    const onChanged = vi.fn();
    routes['POST /tickets/119/hold'] = [200, { ticket: { ...ticket, heldUntil: at(20) } }];
    show(<StepAway ticket={ticket} onChanged={onChanged} />);
    await userEvent.click(screen.getByRole('button', { name: '20 min' }));
    expect(await screen.findByText(/your place is kept/i)).toBeTruthy();
    expect(calls[0].body).toEqual({ minutes: 20 });
    expect(onChanged).toHaveBeenCalled();
  });

  test('a held token shows the return time instead of a place in line', () => {
    const held = { ...ticket, heldUntil: at(20), position: null, estimatedWait: null };
    render(<TicketStub ticket={held} />);
    expect(screen.getByText(clock(held.heldUntil))).toBeTruthy();
    expect(screen.queryByText('Place in line')).toBeNull();
    expect(screen.queryByText('You are next in line.')).toBeNull();
    render(<QueueTable tickets={[held]} />);
    expect(screen.getByText(`Away until ${clock(held.heldUntil)}`)).toBeTruthy();
  });
});
