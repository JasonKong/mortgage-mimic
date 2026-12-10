import { D, assertBps, assertCents, toCents, type Dec } from './decimal';

// 利率一律用「基点」（basis points，1bp = 0.01%）的整数表示：6.19% = 619。避免 0.1+0.2 式的浮点误差。
export type Repayment = 'PI' | 'IO'; // 本息 / 仅付利息

export interface LoanInput {
  principalCents: number;
  annualRateBps: number;
  termYears: number;
  repayment: Repayment;
}

function validate(l: LoanInput) {
  assertCents('principalCents', l.principalCents);
  assertBps('annualRateBps', l.annualRateBps);
  if (!Number.isInteger(l.termYears) || l.termYears < 1 || l.termYears > 40) {
    throw new RangeError(`termYears must be an integer 1..40 (got ${l.termYears})`);
  }
}

const monthlyRate = (bps: number): Dec => new D(bps).div(120_000); // bps/10000/12
const months = (l: LoanInput) => l.termYears * 12;

function rawPayment(l: LoanInput): Dec {
  const P = new D(l.principalCents);
  const r = monthlyRate(l.annualRateBps);
  if (l.repayment === 'IO') return P.mul(r);
  const n = months(l);
  if (r.isZero()) return P.div(n); // 0% 利率：直接平分，避免 0/0
  // P·r / (1 − (1+r)^−n)
  return P.mul(r).div(new D(1).minus(r.plus(1).pow(-n)));
}

/** 每月还款（整数分，四舍五入）。IO 为仅付利息；PI 为等额本息。 */
export function monthlyPaymentCents(l: LoanInput): number {
  validate(l);
  return toCents(rawPayment(l));
}

export interface ScheduleRow { month: number; paymentCents: number; interestCents: number; principalCents: number; balanceCents: number }

/**
 * 还款计划。每期利息按「上期余额」算并四舍五入到分；最后一期补齐余额，
 * 所以余额一定精确归零，且各期本金之和恰好等于贷款额（不会因为逐期舍入差几分钱）。
 * IO 贷款：全程只付利息，最后一期不还本金（余额保持不变，表示到期需一次性偿还）。
 */
export function amortisationSchedule(l: LoanInput): ScheduleRow[] {
  validate(l);
  const n = months(l);
  const r = monthlyRate(l.annualRateBps);
  const pay = monthlyPaymentCents(l);
  const rows: ScheduleRow[] = [];
  let balance = l.principalCents;
  for (let m = 1; m <= n; m++) {
    const interest = toCents(new D(balance).mul(r));
    if (l.repayment === 'IO') {
      rows.push({ month: m, paymentCents: interest, interestCents: interest, principalCents: 0, balanceCents: balance });
      continue;
    }
    const last = m === n;
    const principal = last ? balance : Math.min(balance, pay - interest);
    const payment = principal + interest;
    balance -= principal;
    rows.push({ month: m, paymentCents: payment, interestCents: interest, principalCents: principal, balanceCents: balance });
  }
  return rows;
}

export function totalInterestCents(l: LoanInput): number {
  return amortisationSchedule(l).reduce((s, row) => s + row.interestCents, 0);
}

/** 前 N 个月的利息之和（比较产品时看「前 5 年的真实成本」） */
export function interestOverMonthsCents(l: LoanInput, monthsCount: number): number {
  return amortisationSchedule(l).slice(0, monthsCount).reduce((s, row) => s + row.interestCents, 0);
}
