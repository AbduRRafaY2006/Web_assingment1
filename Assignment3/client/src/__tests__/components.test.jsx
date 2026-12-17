import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TicketStub } from '../components/TicketStub.jsx';
import { QueueTable } from '../components/QueueTable.jsx';
import { StatusFilter } from '../components/StatusFilter.jsx';

const base = {
  number: 119,
  label: 'A-119',
  initials: 'KH',
  visit: 'General',
  priority: false,
  issuedAt: '2026-12-17T10:00:00Z',
  calledAt: null,
  closedAt: null,
  mine: true,
  walkIn: false,
};

describe('TicketStub', () => {
  test('a waiting token shows place in line, estimate and a cancel button', async () => {
    const onCancel = vi.fn();
    render(<TicketStub ticket={{ ...base, status: 'waiting', position: 3, estimatedWait: 16 }} onCancel={onCancel} />);

    expect(screen.getByText('2 people ahead of you')).toBeTruthy();
    expect(screen.getByText('16')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel my token' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  test('a called token sends the patient to the counter and cannot be cancelled', () => {
    render(<TicketStub ticket={{ ...base, status: 'called', counter: 2, position: null }} onCancel={vi.fn()} />);

    expect(screen.getByText('Your turn · go to')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel my token' })).toBeNull();
  });
});

describe('QueueTable', () => {
  const tickets = [
    { ...base, status: 'waiting', position: 1, estimatedWait: 8 },
    { ...base, number: 120, label: 'A-120', initials: null, mine: false, status: 'cancelled', position: null },
  ];

  test('patients get no initials or actions column', () => {
    render(<QueueTable tickets={tickets} />);
    expect(screen.queryByRole('columnheader', { name: 'Initials' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).toBeNull();
    expect(screen.getByText('Yours')).toBeTruthy();
  });

  test('staff see the actions supplied for each row', () => {
    render(<QueueTable staff tickets={tickets} renderActions={(t) => <button type="button">Act on {t.label}</button>} />);
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Act on A-120' })).toBeTruthy();
  });
});

describe('StatusFilter', () => {
  test('the Active count adds waiting and called tokens', () => {
    render(<StatusFilter value="active" onChange={() => {}} counts={{ waiting: 3, called: 1, done: 12, cancelled: 2 }} />);
    expect(screen.getByRole('button', { name: /Active/ }).textContent).toBe('Active4');
    expect(screen.getByRole('button', { name: /All/ }).textContent).toBe('All18');
  });
});
