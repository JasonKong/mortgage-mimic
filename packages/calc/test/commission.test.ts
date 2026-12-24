import { describe, expect, it } from 'vitest';
import { commissionAmounts } from '../src';

const base = { loanCents: 40_000_000, upfrontBps: 65, trailBps: 15, brokerShareBps: 7000 };

describe('commissionAmounts', () => {
  it('computes upfront, broker share and annual trail', () => {
    expect(commissionAmounts(base)).toEqual({ upfrontCents: 260_000, brokerCents: 182_000, trailAnnualCents: 60_000 });
  });
  it('rounds half up, and splits the already-rounded total', () => {
    // 77 分 × 65bp = 0.5005 → 1；1 分的 50% = 0.5 → 1
    expect(commissionAmounts({ ...base, loanCents: 77, brokerShareBps: 5000 })).toMatchObject({ upfrontCents: 1, brokerCents: 1 });
  });
  it('broker share never exceeds the total', () => {
    const r = commissionAmounts({ ...base, brokerShareBps: 10_000 });
    expect(r.brokerCents).toBe(r.upfrontCents);
  });
  it('zero loan → zero', () => {
    expect(commissionAmounts({ ...base, loanCents: 0 })).toEqual({ upfrontCents: 0, brokerCents: 0, trailAnnualCents: 0 });
  });
  it('rejects invalid input', () => {
    expect(() => commissionAmounts({ ...base, loanCents: -1 })).toThrow(RangeError);
    expect(() => commissionAmounts({ ...base, brokerShareBps: 10_001 })).toThrow(RangeError);
  });
});
