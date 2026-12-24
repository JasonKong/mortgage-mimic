import { D, assertBps, assertCents, toCents } from './decimal';

export interface CommissionInput {
  loanCents: number;
  /** 放款机构付给经纪公司的一次性佣金（基点） */
  upfrontBps: number;
  /** 每年的尾随佣金（基点） */
  trailBps: number;
  /** 经纪人从一次性佣金里分到的比例（基点，10000 = 100%） */
  brokerShareBps: number;
}
export interface CommissionAmounts { upfrontCents: number; brokerCents: number; trailAnnualCents: number }

export function commissionAmounts(i: CommissionInput): CommissionAmounts {
  assertCents('loanCents', i.loanCents);
  assertBps('upfrontBps', i.upfrontBps);
  assertBps('trailBps', i.trailBps);
  assertBps('brokerShareBps', i.brokerShareBps);
  const ofBps = (cents: number, bps: number) => toCents(new D(cents).mul(bps).div(10_000));
  const upfrontCents = ofBps(i.loanCents, i.upfrontBps);
  // 分成按「已舍入到分的总佣金」计算：经纪人所得 + 公司所得恰好等于总额
  return { upfrontCents, brokerCents: ofBps(upfrontCents, i.brokerShareBps), trailAnnualCents: ofBps(i.loanCents, i.trailBps) };
}
