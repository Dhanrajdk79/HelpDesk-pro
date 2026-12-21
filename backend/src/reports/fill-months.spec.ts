import { fillMonths } from './reports.service';

describe('fillMonths', () => {
  it('inserts empty months between data points, across a year boundary', () => {
    const out = fillMonths([
      { month: '2025-11', created: 2, resolved: 1 },
      { month: '2026-02', created: 5, resolved: 4 },
    ]);
    expect(out.map((r) => r.month)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(out[1]).toEqual({ month: '2025-12', created: 0, resolved: 0 });
  });

  it('returns an empty list unchanged', () => {
    expect(fillMonths([])).toEqual([]);
  });
});
