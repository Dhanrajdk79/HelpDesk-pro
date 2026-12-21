import { canTransition, formatReference, TRANSITIONS } from './ticket.rules';

describe('ticket rules', () => {
  it('formats references as TKT-YYYY-000001', () => {
    expect(formatReference(2026, 1)).toBe('TKT-2026-000001');
    expect(formatReference(2026, 123456)).toBe('TKT-2026-123456');
  });

  it('allows the normal forward path', () => {
    expect(canTransition('OPEN', 'ASSIGNED')).toBe(true);
    expect(canTransition('ASSIGNED', 'IN_PROGRESS')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'WAITING_FOR_CUSTOMER')).toBe(true);
    expect(canTransition('WAITING_FOR_CUSTOMER', 'IN_PROGRESS')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'RESOLVED')).toBe(true);
    expect(canTransition('RESOLVED', 'CLOSED')).toBe(true);
  });

  it('refuses invalid jumps', () => {
    expect(canTransition('OPEN', 'RESOLVED')).toBe(false);
    expect(canTransition('OPEN', 'IN_PROGRESS')).toBe(false);
    expect(canTransition('RESOLVED', 'WAITING_FOR_CUSTOMER')).toBe(false);
  });

  it('treats CLOSED as final', () => {
    expect(TRANSITIONS.CLOSED).toHaveLength(0);
  });
});
