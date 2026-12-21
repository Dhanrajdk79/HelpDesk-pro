import { computeDueDates, computeSla, DEFAULT_SLA, raisePriority } from './sla.utils';

const created = new Date('2026-01-01T00:00:00Z');
const hours = (h: number) => new Date(created.getTime() + h * 3_600_000);

describe('SLA calculations', () => {
  it('computes due dates from the default URGENT targets (1h / 8h)', () => {
    const due = computeDueDates(created, DEFAULT_SLA.URGENT);
    expect(due.firstResponseDueAt.toISOString()).toBe('2026-01-01T01:00:00.000Z');
    expect(due.dueAt.toISOString()).toBe('2026-01-01T08:00:00.000Z');
  });

  const base = {
    status: 'IN_PROGRESS' as const,
    createdAt: created,
    dueAt: hours(8),
    firstResponseDueAt: hours(1),
    firstResponseAt: null,
    resolvedAt: null,
  };

  it('is on track early in the window', () => {
    const s = computeSla({ ...base, firstResponseAt: hours(0.5) }, hours(2));
    expect(s.slaStatus).toBe('ON_TRACK');
    expect(s.firstResponseBreached).toBe(false);
    expect(s.minutesToDue).toBe(360);
  });

  it('is at risk after 75% of the window', () => {
    expect(computeSla(base, hours(6.5)).slaStatus).toBe('AT_RISK');
  });

  it('is overdue and breached after the due date', () => {
    const s = computeSla(base, hours(9));
    expect(s.isOverdue).toBe(true);
    expect(s.resolutionBreached).toBe(true);
    expect(s.firstResponseBreached).toBe(true);
  });

  it('is met when resolved before the due date', () => {
    const s = computeSla({ ...base, status: 'RESOLVED', firstResponseAt: hours(0.5), resolvedAt: hours(5) }, hours(30));
    expect(s.slaStatus).toBe('MET');
    expect(s.isOverdue).toBe(false);
  });

  it('is breached when resolved late', () => {
    const s = computeSla({ ...base, status: 'CLOSED', firstResponseAt: hours(2), resolvedAt: hours(10) }, hours(30));
    expect(s.slaStatus).toBe('BREACHED');
    expect(s.firstResponseBreached).toBe(true);
  });

  it('raises priority one level and stops at URGENT', () => {
    expect(raisePriority('LOW')).toBe('MEDIUM');
    expect(raisePriority('URGENT')).toBe('URGENT');
  });
});
