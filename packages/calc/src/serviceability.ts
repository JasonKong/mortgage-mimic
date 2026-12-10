import { D, assertBps, assertCents, toCents, type Dec } from './decimal';
import { monthlyPaymentCents, type Repayment } from './loan';
import { annualiseCents, type Frequency } from './ratios';

// ---- 评估政策：做成参数而不是写死，不同放款机构可以传不同的政策 ----
export interface ServiceabilityPolicy {
  /** 评估利率 = 产品利率 + 缓冲（基点）。检验「利率上升后还还得起吗」 */
  bufferBps: number;
  /** 各类收入的「折扣」：租金、自雇收入不是 100% 计入（百分比） */
  incomeShadingPct: Record<'SALARY' | 'SELF_EMPLOYED' | 'RENTAL' | 'OTHER', number>;
  /** 信用卡按额度的百分比计月供（不管实际余额），因为额度随时可能被用满 */
  creditCardMonthlyPctOfLimit: number;
  /** 最低生活开支（分/月）：第一位成人、每增加一位成人、每位被抚养人 */
  livingExpenseFirstAdultCents: number;
  livingExpenseExtraAdultCents: number;
  livingExpensePerDependantCents: number;
}

export const DEFAULT_POLICY: ServiceabilityPolicy = {
  bufferBps: 300,
  incomeShadingPct: { SALARY: 100, SELF_EMPLOYED: 80, RENTAL: 80, OTHER: 0 },
  creditCardMonthlyPctOfLimit: 3,
  livingExpenseFirstAdultCents: 220_000,
  livingExpenseExtraAdultCents: 120_000,
  livingExpensePerDependantCents: 50_000,
};

export interface IncomeItem { type: keyof ServiceabilityPolicy['incomeShadingPct']; amountCents: number; frequency: Frequency }
export interface LiabilityItem {
  type: 'MORTGAGE' | 'CREDIT_CARD' | 'PERSONAL_LOAN' | 'CAR_LOAN' | 'STUDENT_LOAN' | 'OTHER';
  balanceCents: number; limitCents?: number | null; monthlyRepaymentCents: number;
}

function shadedAnnual(incomes: IncomeItem[], p: ServiceabilityPolicy): Dec {
  return incomes.reduce((sum, i) => {
    const pct = p.incomeShadingPct[i.type];
    if (pct === undefined) throw new RangeError(`Unknown income type: ${i.type}`);
    return sum.plus(new D(annualiseCents(i.amountCents, i.frequency)).mul(pct).div(100));
  }, new D(0));
}

/** 折扣后的月收入（整数分）。每笔先折算年金额、再乘折扣，最后整体 ÷12，只在末尾舍入一次。 */
export const assessableMonthlyIncomeCents = (incomes: IncomeItem[], p: ServiceabilityPolicy = DEFAULT_POLICY): number =>
  toCents(shadedAnnual(incomes, p).div(12));

/** 折扣后的年收入（整数分），用于 DTI */
export const assessableAnnualIncomeCents = (incomes: IncomeItem[], p: ServiceabilityPolicy = DEFAULT_POLICY): number =>
  toCents(shadedAnnual(incomes, p));

/** 现有负债的每月承担（整数分）：信用卡按额度的固定百分比，其余按实际月供 */
export function existingCommitmentsMonthlyCents(liabs: LiabilityItem[], p: ServiceabilityPolicy = DEFAULT_POLICY): number {
  return liabs.reduce((sum, l) => {
    if (l.type === 'CREDIT_CARD') {
      const basis = l.limitCents ?? l.balanceCents; // 没填额度就保守地用余额
      return sum + toCents(new D(basis).mul(p.creditCardMonthlyPctOfLimit).div(100));
    }
    return sum + l.monthlyRepaymentCents;
  }, 0);
}

export function livingExpensesMonthlyCents(adults: number, dependants: number, p: ServiceabilityPolicy = DEFAULT_POLICY): number {
  if (!Number.isInteger(adults) || adults < 1) throw new RangeError('adults must be an integer >= 1');
  if (!Number.isInteger(dependants) || dependants < 0) throw new RangeError('dependants must be an integer >= 0');
  return p.livingExpenseFirstAdultCents + (adults - 1) * p.livingExpenseExtraAdultCents + dependants * p.livingExpensePerDependantCents;
}

export interface ServiceabilityInput {
  incomes: IncomeItem[];
  liabilities: LiabilityItem[];
  adults: number;
  dependants: number;
  loan: { principalCents: number; annualRateBps: number; termYears: number; repayment: Repayment };
}
export interface ServiceabilityResult {
  assessmentRateBps: number;
  incomeMonthlyCents: number;
  commitmentsMonthlyCents: number;
  livingExpensesMonthlyCents: number;
  /** 新贷款按「评估利率」算的月供（不是客户实际要付的） */
  newRepaymentAtAssessmentCents: number;
  /** 盈余 = 收入 − 现有承担 − 生活开支 − 新月供（评估利率）。可为负。 */
  surplusCents: number;
  passes: boolean;
}

export function assessServiceability(i: ServiceabilityInput, p: ServiceabilityPolicy = DEFAULT_POLICY): ServiceabilityResult {
  assertBps('bufferBps', p.bufferBps);
  assertCents('principalCents', i.loan.principalCents);
  const assessmentRateBps = Math.min(10_000, i.loan.annualRateBps + p.bufferBps);
  const incomeMonthlyCents = assessableMonthlyIncomeCents(i.incomes, p);
  const commitmentsMonthlyCents = existingCommitmentsMonthlyCents(i.liabilities, p);
  const living = livingExpensesMonthlyCents(i.adults, i.dependants, p);
  // 评估时一律按本息（PI）算：即使客户选仅付利息，放款机构也要检验「还本金时还得起吗」
  const newRepaymentAtAssessmentCents = monthlyPaymentCents({ ...i.loan, annualRateBps: assessmentRateBps, repayment: 'PI' });
  const surplusCents = incomeMonthlyCents - commitmentsMonthlyCents - living - newRepaymentAtAssessmentCents;
  return {
    assessmentRateBps, incomeMonthlyCents, commitmentsMonthlyCents, livingExpensesMonthlyCents: living,
    newRepaymentAtAssessmentCents, surplusCents, passes: surplusCents >= 0,
  };
}

/**
 * 最大可贷额（整数分）：能通过评估的最大本金。盈余随本金单调递减，所以用二分查找。
 * 先扣掉收入中无法负担任何贷款的部分；一分钱都借不了返回 0。
 */
export function maxLoanCents(i: Omit<ServiceabilityInput, 'loan'> & { loan: Omit<ServiceabilityInput['loan'], 'principalCents'> }, p: ServiceabilityPolicy = DEFAULT_POLICY): number {
  const ok = (principalCents: number) => assessServiceability({ ...i, loan: { ...i.loan, principalCents } }, p).passes;
  if (!ok(0)) return 0;
  let lo = 0;
  let hi = 100_000_000_000; // $10 亿，远超任何现实上限
  if (ok(hi)) return hi;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (ok(mid)) lo = mid; else hi = mid;
  }
  return lo;
}
