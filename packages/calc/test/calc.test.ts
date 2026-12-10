import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POLICY, amortisationSchedule, annualiseCents, assessServiceability, assessableAnnualIncomeCents,
  assessableMonthlyIncomeCents, dti, evaluateRules, existingCommitmentsMonthlyCents, interestOverMonthsCents,
  livingExpensesMonthlyCents, lvrPct, maxLoanCents, monthlyPaymentCents, totalInterestCents,
  type LoanInput, type Rule,
} from '../src';

const loan = (principalCents: number, annualRateBps: number, termYears: number, repayment: 'PI' | 'IO' = 'PI'): LoanInput =>
  ({ principalCents, annualRateBps, termYears, repayment });

describe('monthlyPaymentCents', () => {
  it('matches well-known reference values', () => {
    expect(monthlyPaymentCents(loan(50_000_000, 600, 30))).toBe(299_775); // $500k @ 6% / 30y = $2,997.75
    expect(monthlyPaymentCents(loan(30_000_000, 400, 30))).toBe(143_225); // $300k @ 4% / 30y = $1,432.25
    expect(monthlyPaymentCents(loan(20_000_000, 500, 15))).toBe(158_159); // $200k @ 5% / 15y = $1,581.59（已用 Python Decimal 独立验证）
  });
  it('0% interest splits the principal evenly (no 0/0)', () => {
    expect(monthlyPaymentCents(loan(12_000_000, 0, 10))).toBe(100_000);
  });
  it('interest-only pays just the interest', () => {
    expect(monthlyPaymentCents(loan(60_000_000, 600, 30, 'IO'))).toBe(300_000);
  });
  it('rounds half up on exact .5 cents (and does not drift with floats)', () => {
    expect(monthlyPaymentCents(loan(100, 600, 1, 'IO'))).toBe(1); // 0.5 → 1
    expect(monthlyPaymentCents(loan(300, 500, 1, 'IO'))).toBe(1); // 1.25 → 1
    expect(monthlyPaymentCents(loan(30, 600, 1, 'IO'))).toBe(0); // 0.15 → 0
    expect(monthlyPaymentCents(loan(70, 600, 1, 'IO'))).toBe(0); // 0.35 → 0
    expect(monthlyPaymentCents(loan(90, 600, 1, 'IO'))).toBe(0); // 0.45 → 0
    expect(monthlyPaymentCents(loan(110, 600, 1, 'IO'))).toBe(1); // 0.55 → 1
  });
  it('handles zero principal and extreme-but-valid inputs', () => {
    expect(monthlyPaymentCents(loan(0, 600, 30))).toBe(0);
    expect(monthlyPaymentCents(loan(1, 600, 30))).toBe(0);
    expect(monthlyPaymentCents(loan(100_000_000_000, 10_000, 1))).toBeGreaterThan(0); // $1B @ 100%
    expect(Number.isFinite(monthlyPaymentCents(loan(100_000_000_000, 1, 40)))).toBe(true);
  });
  it('payment is strictly increasing in rate and decreasing in term', () => {
    let prev = 0;
    for (let bps = 0; bps <= 2000; bps += 25) {
      const p = monthlyPaymentCents(loan(50_000_000, bps, 30));
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
    expect(monthlyPaymentCents(loan(50_000_000, 600, 20))).toBeGreaterThan(monthlyPaymentCents(loan(50_000_000, 600, 30)));
  });
  it.each([
    ['negative principal', loan(-1, 600, 30)],
    ['fractional cents', loan(100.5, 600, 30)],
    ['NaN principal', loan(NaN, 600, 30)],
    ['rate above 100%', loan(100, 10_001, 30)],
    ['fractional bps', loan(100, 6.5, 30)],
    ['term 0', loan(100, 600, 0)],
    ['term 41', loan(100, 600, 41)],
    ['fractional term', loan(100, 600, 1.5)],
  ])('rejects %s', (_name, l) => {
    expect(() => monthlyPaymentCents(l)).toThrow(RangeError);
  });
});

describe('amortisationSchedule', () => {
  it('ends at exactly zero and principal sums to the loan (no lost cents)', () => {
    const l = loan(50_000_000, 619, 30);
    const rows = amortisationSchedule(l);
    expect(rows).toHaveLength(360);
    expect(rows[359].balanceCents).toBe(0);
    expect(rows.reduce((s, r) => s + r.principalCents, 0)).toBe(l.principalCents);
    for (const r of rows) expect(r.paymentCents).toBe(r.interestCents + r.principalCents);
  });
  it('first row: interest = balance × monthly rate', () => {
    const [first] = amortisationSchedule(loan(50_000_000, 600, 30));
    expect(first.interestCents).toBe(250_000); // $500k × 0.5%
    expect(first.principalCents).toBe(299_775 - 250_000);
  });
  it('last payment differs from the regular one by only a few cents', () => {
    const rows = amortisationSchedule(loan(33_333_333, 537, 25));
    expect(Math.abs(rows[299].paymentCents - rows[0].paymentCents)).toBeLessThan(300);
  });
  it('invariants hold for pseudo-random loans', () => {
    let seed = 12345;
    const rnd = (max: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % max; };
    for (let k = 0; k < 40; k++) {
      const l = loan(1 + rnd(2_000_000_000), rnd(2500), 1 + rnd(40));
      const rows = amortisationSchedule(l);
      expect(rows.at(-1)!.balanceCents).toBe(0);
      expect(rows.reduce((s, r) => s + r.principalCents, 0)).toBe(l.principalCents);
      expect(rows.every((r) => r.balanceCents >= 0 && r.interestCents >= 0 && r.principalCents >= 0)).toBe(true);
    }
  });
  it('interest-only keeps the balance and total interest = payment × months', () => {
    const l = loan(60_000_000, 600, 5, 'IO');
    const rows = amortisationSchedule(l);
    expect(rows.every((r) => r.balanceCents === 60_000_000 && r.principalCents === 0)).toBe(true);
    expect(totalInterestCents(l)).toBe(300_000 * 60);
  });
  it('0% loan has zero interest', () => {
    expect(totalInterestCents(loan(12_000_000, 0, 10))).toBe(0);
  });
  it('interestOverMonths is a prefix sum and never exceeds total', () => {
    const l = loan(50_000_000, 600, 30);
    expect(interestOverMonthsCents(l, 60)).toBeLessThan(totalInterestCents(l));
    expect(interestOverMonthsCents(l, 360)).toBe(totalInterestCents(l));
    expect(interestOverMonthsCents(l, 0)).toBe(0);
  });
});

describe('lvr and dti', () => {
  it('LVR boundaries and rounding', () => {
    expect(lvrPct(40_000_000, 50_000_000)).toBe(80);
    expect(lvrPct(0, 50_000_000)).toBe(0);
    expect(lvrPct(50_000_000, 50_000_000)).toBe(100);
    expect(lvrPct(60_000_000, 50_000_000)).toBe(120); // 超过 100% 也要能算（用于被拒绝的展示）
    expect(lvrPct(1, 3)).toBe(33.33);
    expect(lvrPct(2, 3)).toBe(66.67);
    expect(lvrPct(1, 8)).toBe(12.5);
    expect(lvrPct(1005, 100_000)).toBe(1.01); // 1.005 → 1.01，浮点会得到 1
  });
  it('LVR rejects zero value and bad input', () => {
    expect(() => lvrPct(100, 0)).toThrow(RangeError);
    expect(() => lvrPct(-1, 100)).toThrow(RangeError);
  });
  it('DTI', () => {
    expect(dti(60_000_000, 10_000_000)).toBe(6);
    expect(dti(62_500_000, 10_000_000)).toBe(6.25);
    expect(dti(0, 10_000_000)).toBe(0);
    expect(() => dti(1, 0)).toThrow(RangeError);
  });
});

describe('income and commitments', () => {
  it('annualises each frequency', () => {
    expect(annualiseCents(100, 'WEEKLY')).toBe(5200);
    expect(annualiseCents(100, 'FORTNIGHTLY')).toBe(2600);
    expect(annualiseCents(100, 'MONTHLY')).toBe(1200);
    expect(annualiseCents(100, 'ANNUAL')).toBe(100);
    expect(() => annualiseCents(100, 'DAILY' as never)).toThrow(RangeError);
  });
  it('applies shading by income type', () => {
    const incomes = [
      { type: 'SALARY' as const, amountCents: 12_000_000, frequency: 'ANNUAL' as const }, // 120k
      { type: 'RENTAL' as const, amountCents: 1_000_000, frequency: 'MONTHLY' as const }, // 120k/yr → 80% = 96k
      { type: 'OTHER' as const, amountCents: 5_000_000, frequency: 'ANNUAL' as const }, // 0%
    ];
    expect(assessableAnnualIncomeCents(incomes)).toBe(12_000_000 + 9_600_000);
    expect(assessableMonthlyIncomeCents(incomes)).toBe(1_800_000);
  });
  it('rounds once at the end, not per item', () => {
    const incomes = [
      { type: 'SALARY' as const, amountCents: 1, frequency: 'ANNUAL' as const },
      { type: 'SALARY' as const, amountCents: 1, frequency: 'ANNUAL' as const },
      { type: 'SALARY' as const, amountCents: 1, frequency: 'ANNUAL' as const },
      { type: 'SALARY' as const, amountCents: 1, frequency: 'ANNUAL' as const },
      { type: 'SALARY' as const, amountCents: 1, frequency: 'ANNUAL' as const },
      { type: 'SALARY' as const, amountCents: 1, frequency: 'ANNUAL' as const },
    ];
    expect(assessableMonthlyIncomeCents(incomes)).toBe(1); // 6/12 = 0.5 → 1；逐项舍入会得到 0
  });
  it('no income → 0', () => {
    expect(assessableMonthlyIncomeCents([])).toBe(0);
  });
  it('credit cards count at 3% of the limit, not the balance', () => {
    const c = existingCommitmentsMonthlyCents([
      { type: 'CREDIT_CARD', balanceCents: 100_000, limitCents: 1_000_000, monthlyRepaymentCents: 5_000 },
      { type: 'CAR_LOAN', balanceCents: 2_000_000, monthlyRepaymentCents: 45_000 },
    ]);
    expect(c).toBe(30_000 + 45_000);
  });
  it('a card without a limit falls back to the balance (conservative)', () => {
    expect(existingCommitmentsMonthlyCents([{ type: 'CREDIT_CARD', balanceCents: 1_000_000, monthlyRepaymentCents: 0 }])).toBe(30_000);
  });
  it('living expenses scale with household', () => {
    expect(livingExpensesMonthlyCents(1, 0)).toBe(220_000);
    expect(livingExpensesMonthlyCents(2, 2)).toBe(220_000 + 120_000 + 100_000);
    expect(() => livingExpensesMonthlyCents(0, 0)).toThrow(RangeError);
    expect(() => livingExpensesMonthlyCents(1, -1)).toThrow(RangeError);
  });
});

describe('serviceability', () => {
  const base = {
    incomes: [{ type: 'SALARY' as const, amountCents: 15_000_000, frequency: 'ANNUAL' as const }],
    liabilities: [],
    adults: 1,
    dependants: 0,
  };
  const assess = (principalCents: number, rate = 600, repayment: 'PI' | 'IO' = 'PI') =>
    assessServiceability({ ...base, loan: { principalCents, annualRateBps: rate, termYears: 30, repayment } });

  it('uses rate + buffer and subtracts every component', () => {
    const r = assess(50_000_000);
    expect(r.assessmentRateBps).toBe(900);
    expect(r.incomeMonthlyCents).toBe(1_250_000);
    expect(r.livingExpensesMonthlyCents).toBe(220_000);
    expect(r.newRepaymentAtAssessmentCents).toBe(monthlyPaymentCents(loan(50_000_000, 900, 30)));
    expect(r.surplusCents).toBe(1_250_000 - 0 - 220_000 - r.newRepaymentAtAssessmentCents);
    expect(r.passes).toBe(r.surplusCents >= 0);
  });
  it('interest-only is still assessed as principal-and-interest', () => {
    expect(assess(50_000_000, 600, 'IO').surplusCents).toBe(assess(50_000_000, 600, 'PI').surplusCents);
  });
  it('assessment rate is capped at 100%', () => {
    expect(assess(1_000_000, 9_900).assessmentRateBps).toBe(10_000);
  });
  it('zero loan: surplus is income minus expenses', () => {
    expect(assess(0).surplusCents).toBe(1_250_000 - 220_000);
  });
  it('more debts → less surplus', () => {
    const withDebt = assessServiceability({
      ...base, liabilities: [{ type: 'PERSONAL_LOAN', balanceCents: 1, monthlyRepaymentCents: 100_000 }],
      loan: { principalCents: 0, annualRateBps: 600, termYears: 30, repayment: 'PI' },
    });
    expect(withDebt.surplusCents).toBe(assess(0).surplusCents - 100_000);
  });
  describe('maxLoanCents', () => {
    const maxFor = (rate: number, extra: Partial<typeof base> = {}) =>
      maxLoanCents({ ...base, ...extra, loan: { annualRateBps: rate, termYears: 30, repayment: 'PI' } });
    it('is exactly the boundary: max passes, max+1 cent fails', () => {
      const max = maxFor(600);
      expect(max).toBeGreaterThan(0);
      expect(assess(max).passes).toBe(true);
      expect(assess(max + 1).passes).toBe(false);
    });
    it('falls as the rate rises', () => {
      expect(maxFor(400)).toBeGreaterThan(maxFor(600));
      expect(maxFor(600)).toBeGreaterThan(maxFor(900));
    });
    it('falls as debts or dependants rise', () => {
      const liab = [{ type: 'PERSONAL_LOAN' as const, balanceCents: 1, monthlyRepaymentCents: 200_000 }];
      expect(maxFor(600, { liabilities: liab })).toBeLessThan(maxFor(600));
      expect(maxFor(600, { dependants: 3 })).toBeLessThan(maxFor(600));
    });
    it('is 0 when income cannot cover living expenses', () => {
      expect(maxFor(600, { incomes: [{ type: 'SALARY', amountCents: 1_000_000, frequency: 'ANNUAL' }] })).toBe(0);
      expect(maxFor(600, { incomes: [] })).toBe(0);
    });
    it('is capped for absurd income instead of looping', () => {
      expect(maxFor(0, { incomes: [{ type: 'SALARY', amountCents: 900_000_000_000, frequency: 'ANNUAL' }] })).toBe(100_000_000_000);
    });
  });
  it('policy is a parameter, not hard-coded', () => {
    const strict = { ...DEFAULT_POLICY, bufferBps: 500 };
    const loose = { ...DEFAULT_POLICY, bufferBps: 0 };
    const input = { ...base, loan: { principalCents: 50_000_000, annualRateBps: 600, termYears: 30, repayment: 'PI' as const } };
    expect(assessServiceability(input, strict).surplusCents).toBeLessThan(assessServiceability(input, loose).surplusCents);
  });
});

describe('rules engine', () => {
  const rules: Rule[] = [
    { field: 'lvr', op: 'lte', value: 80, message: 'LVR 不能超过 80%' },
    { field: 'loanCents', op: 'gte', value: 10_000_000, message: '最低贷款额 $100,000' },
    { field: 'purpose', op: 'in', value: ['PURCHASE', 'REFINANCE'], message: '用途不支持' },
    { field: 'incomeType', op: 'notIn', value: ['OTHER'], message: '不接受其他收入' },
  ];
  const ok = { lvr: 75, loanCents: 50_000_000, purpose: 'PURCHASE', incomeType: 'SALARY' };

  it('passes when every rule holds', () => {
    expect(evaluateRules(ok, rules)).toEqual({ eligible: true, failures: [] });
  });
  it('boundary values: lte/gte are inclusive, lt/gt are exclusive', () => {
    expect(evaluateRules({ ...ok, lvr: 80 }, rules).eligible).toBe(true);
    expect(evaluateRules({ ...ok, lvr: 80.01 }, rules).eligible).toBe(false);
    expect(evaluateRules({ x: 5 }, [{ field: 'x', op: 'lt', value: 5, message: 'm' }]).eligible).toBe(false);
    expect(evaluateRules({ x: 5 }, [{ field: 'x', op: 'gt', value: 5, message: 'm' }]).eligible).toBe(false);
    expect(evaluateRules({ x: 4.99 }, [{ field: 'x', op: 'lt', value: 5, message: 'm' }]).eligible).toBe(true);
  });
  it('reports every failing rule, not just the first', () => {
    const r = evaluateRules({ ...ok, lvr: 90, loanCents: 1, purpose: 'X' }, rules);
    expect(r.eligible).toBe(false);
    expect(r.failures.map((f) => f.field)).toEqual(['lvr', 'loanCents', 'purpose']);
  });
  it('fails closed when the scenario lacks a field', () => {
    const { lvr: _lvr, ...rest } = ok;
    const r = evaluateRules(rest, rules);
    expect(r.eligible).toBe(false);
    expect(r.failures[0].message).toContain('缺少数据');
  });
  it('eq works on strings, numbers and booleans', () => {
    expect(evaluateRules({ a: true }, [{ field: 'a', op: 'eq', value: true, message: 'm' }]).eligible).toBe(true);
    expect(evaluateRules({ a: 'x' }, [{ field: 'a', op: 'eq', value: 'y', message: 'm' }]).eligible).toBe(false);
  });
  it('comparison on non-numbers fails instead of coercing', () => {
    expect(evaluateRules({ a: '5' }, [{ field: 'a', op: 'lte', value: 10, message: 'm' }]).eligible).toBe(false);
  });
  it('in/notIn with a non-array value never passes silently', () => {
    expect(evaluateRules({ a: 'x' }, [{ field: 'a', op: 'in', value: 'x', message: 'm' }]).eligible).toBe(false);
    expect(evaluateRules({ a: 'x' }, [{ field: 'a', op: 'notIn', value: 'y', message: 'm' }]).eligible).toBe(false);
  });
  it('no rules → eligible', () => {
    expect(evaluateRules({}, []).eligible).toBe(true);
  });
});
