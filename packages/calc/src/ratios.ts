import { D, assertCents, toCents } from './decimal';

/** 贷款价值比 LVR（%，保留 2 位小数，四舍五入）。物业价值必须 > 0。 */
export function lvrPct(loanCents: number, propertyValueCents: number): number {
  assertCents('loanCents', loanCents);
  assertCents('propertyValueCents', propertyValueCents);
  if (propertyValueCents === 0) throw new RangeError('propertyValueCents must be > 0');
  return new D(loanCents).mul(100).div(propertyValueCents).toDecimalPlaces(2).toNumber();
}

/** 总负债收入比 DTI（倍数，如 6.25 = 总负债是年收入的 6.25 倍）。年收入必须 > 0。 */
export function dti(totalDebtCents: number, grossAnnualIncomeCents: number): number {
  assertCents('totalDebtCents', totalDebtCents);
  assertCents('grossAnnualIncomeCents', grossAnnualIncomeCents);
  if (grossAnnualIncomeCents === 0) throw new RangeError('grossAnnualIncomeCents must be > 0');
  return new D(totalDebtCents).div(grossAnnualIncomeCents).toDecimalPlaces(2).toNumber();
}

export type Frequency = 'WEEKLY' | 'FORTNIGHTLY' | 'MONTHLY' | 'ANNUAL';
const PER_YEAR: Record<Frequency, number> = { WEEKLY: 52, FORTNIGHTLY: 26, MONTHLY: 12, ANNUAL: 1 };

/** 把任意频率的金额折算成年金额（整数分） */
export function annualiseCents(amountCents: number, frequency: Frequency): number {
  assertCents('amountCents', amountCents);
  const per = PER_YEAR[frequency];
  if (per === undefined) throw new RangeError(`Unknown frequency: ${frequency}`);
  return amountCents * per;
}

/** 年金额 → 月金额（整数分，四舍五入） */
export const monthlyFromAnnualCents = (annualCents: number): number => toCents(new D(annualCents).div(12));
