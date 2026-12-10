'use client';

import { useMemo, useState } from 'react';
import { amortisationSchedule, type Repayment } from '@mimic/calc';
import { dollarsToCents, formatMoney } from '@mimic/shared';
import { percentToBps } from '@/lib/format';

// 纯前端计算器：直接使用和后端同一个 @mimic/calc 包，所以页面上的数字与匹配结果一致。
export function Calculator() {
  const [amount, setAmount] = useState('500000');
  const [rate, setRate] = useState('6.19');
  const [term, setTerm] = useState('30');
  const [repayment, setRepayment] = useState<Repayment>('PI');

  const out = useMemo(() => {
    const dollars = Number(amount);
    const bps = percentToBps(rate);
    const years = Number(term);
    if (!Number.isFinite(dollars) || dollars < 0 || dollars > 20_000_000) return { error: '贷款额请输入 0–2000 万之间的数字' };
    if (bps === null) return { error: '利率请输入 0–100 之间的数字' };
    if (!Number.isInteger(years) || years < 1 || years > 40) return { error: '年限请输入 1–40 的整数' };
    const rows = amortisationSchedule({ principalCents: dollarsToCents(dollars), annualRateBps: bps, termYears: years, repayment });
    const totalInterest = rows.reduce((s, r) => s + r.interestCents, 0);
    const yearly = Array.from({ length: years }, (_, y) => {
      const slice = rows.slice(y * 12, y * 12 + 12);
      return { year: y + 1, interest: slice.reduce((s, r) => s + r.interestCents, 0), principal: slice.reduce((s, r) => s + r.principalCents, 0), balance: slice.at(-1)!.balanceCents };
    });
    return { monthly: rows[0].paymentCents, totalInterest, total: dollarsToCents(dollars) + totalInterest, yearly };
  }, [amount, rate, term, repayment]);

  return (
    <>
      <div className="row">
        <label>贷款额 $ <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></label>
        <label>利率 % <input value={rate} onChange={(e) => setRate(e.target.value)} size={6} inputMode="decimal" /></label>
        <label>年限 <input value={term} onChange={(e) => setTerm(e.target.value)} size={4} inputMode="numeric" /></label>
        <label>方式
          <select value={repayment} onChange={(e) => setRepayment(e.target.value as Repayment)}>
            <option value="PI">本息</option><option value="IO">仅付利息</option>
          </select>
        </label>
      </div>
      {'error' in out ? <p className="error">{out.error}</p> : (
        <>
          <div className="card">
            <dl className="summary">
              <dt>每月还款</dt><dd><strong>{formatMoney(out.monthly)}</strong></dd>
              <dt>全期利息</dt><dd>{formatMoney(out.totalInterest)}</dd>
              <dt>全期总还款</dt><dd>{formatMoney(out.total)}</dd>
            </dl>
          </div>
          <table>
            <thead><tr><th>年</th><th>当年利息</th><th>当年还本金</th><th>年末余额</th></tr></thead>
            <tbody>
              {out.yearly.map((y) => (
                <tr key={y.year}><td>{y.year}</td><td>{formatMoney(y.interest)}</td><td>{formatMoney(y.principal)}</td><td>{formatMoney(y.balance)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
