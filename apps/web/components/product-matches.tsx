'use client';

import { useState } from 'react';
import { formatMoney, type ProductMatchesDto } from '@mimic/shared';
import { formatRate } from '@/lib/format';
import { label } from '@/lib/labels';

// 匹配结果 + 最多 3 个产品并排对比。数据全部来自 API（后端用 @mimic/calc 计算），这里只负责展示。
export function ProductMatches({ data }: { data: ProductMatchesDto }) {
  const [picked, setPicked] = useState<string[]>([]);
  const { scenario: s, matches } = data;
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 3 ? [...p, id] : p));
  const chosen = matches.filter((m) => picked.includes(m.product.id));
  const eligibleCount = matches.filter((m) => m.eligible).length;

  return (
    <div className="card">
      <h2>产品匹配 <span className="muted">（{eligibleCount} / {matches.length} 个合格）</span></h2>
      <p className="muted">
        贷款 {formatMoney(s.loanCents)} · 物业 {formatMoney(s.propertyValueCents)} · LVR {s.lvr}% · DTI {s.dti < 0 ? '—' : `${s.dti} 倍`} ·
        {' '}{s.termYears} 年 · 可计入月收入 {formatMoney(s.incomeMonthlyCents)} · {s.adults} 位成人 {s.dependants} 位被抚养人
      </p>
      <table>
        <thead><tr><th></th><th>产品</th><th>利率</th><th>月供</th><th>前 5 年成本</th><th>结果</th></tr></thead>
        <tbody>
          {matches.map((m) => (
            <tr key={m.product.id} style={m.eligible ? undefined : { opacity: 0.75 }}>
              <td>
                <input type="checkbox" checked={picked.includes(m.product.id)} onChange={() => toggle(m.product.id)}
                  disabled={!picked.includes(m.product.id) && picked.length >= 3} aria-label={`对比 ${m.product.name}`} />
              </td>
              <td>{m.product.lenderName}<br /><span className="muted">{m.product.name}</span></td>
              <td>{formatRate(m.product.rateBps)}<br /><span className="muted">比较 {formatRate(m.product.comparisonRateBps)}</span></td>
              <td>{formatMoney(m.monthlyRepaymentCents)}</td>
              <td>{formatMoney(m.fiveYearCostCents)}</td>
              <td>
                {m.eligible ? <span className="badge ok">合格</span> : (
                  <>
                    <span className="badge warn">不合格</span>
                    <ul className="reasons">{m.failures.map((f, i) => <li key={i}>{f.message}</li>)}</ul>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">勾选最多 3 个产品并排对比（{picked.length}/3）。</p>

      {chosen.length >= 2 && (
        <table className="compare">
          <thead><tr><th></th>{chosen.map((m) => <th key={m.product.id}>{m.product.lenderName}<br />{m.product.name}</th>)}</tr></thead>
          <tbody>
            <Row name="结果" cells={chosen.map((m) => (m.eligible ? '合格' : '不合格'))} />
            <Row name="利率类型" cells={chosen.map((m) => `${label(m.product.rateType === 'FIXED' ? 'FIXED' : 'VARIABLE')}${m.product.fixedTermYears ? `（${m.product.fixedTermYears} 年）` : ''}`)} />
            <Row name="还款方式" cells={chosen.map((m) => (m.product.repayment === 'IO' ? '仅付利息' : '本息'))} />
            <Row name="利率" cells={chosen.map((m) => formatRate(m.product.rateBps))} best={chosen.map((m) => m.product.rateBps)} />
            <Row name="比较利率" cells={chosen.map((m) => formatRate(m.product.comparisonRateBps))} best={chosen.map((m) => m.product.comparisonRateBps)} />
            <Row name="月供" cells={chosen.map((m) => formatMoney(m.monthlyRepaymentCents))} best={chosen.map((m) => m.monthlyRepaymentCents)} />
            <Row name="前 5 年利息+费用" cells={chosen.map((m) => formatMoney(m.fiveYearCostCents))} best={chosen.map((m) => m.fiveYearCostCents)} />
            <Row name="全期利息" cells={chosen.map((m) => formatMoney(m.totalInterestCents))} best={chosen.map((m) => m.totalInterestCents)} />
            <Row name="开办费" cells={chosen.map((m) => formatMoney(m.product.upfrontFeeCents))} best={chosen.map((m) => m.product.upfrontFeeCents)} />
            <Row name="年费" cells={chosen.map((m) => formatMoney(m.product.annualFeeCents))} best={chosen.map((m) => m.product.annualFeeCents)} />
            <Row name="月度盈余（评估利率）" cells={chosen.map((m) => formatMoney(m.surplusCents))} best={chosen.map((m) => -m.surplusCents)} />
          </tbody>
        </table>
      )}
    </div>
  );
}

// best：数值越小越好；最优的格子高亮（并列最优都高亮）
function Row({ name, cells, best }: { name: string; cells: string[]; best?: number[] }) {
  const min = best ? Math.min(...best) : null;
  return (
    <tr>
      <th>{name}</th>
      {cells.map((c, i) => <td key={i} className={best && best[i] === min ? 'best' : ''}>{c}</td>)}
    </tr>
  );
}
