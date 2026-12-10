'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatMoney, type ProductDto } from '@mimic/shared';
import { api } from '@/lib/api';
import { formatRate, percentToBps } from '@/lib/format';
import { label } from '@/lib/labels';

export function ProductsTable({ products, isAdmin }: { products: ProductDto[]; isAdmin: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function patch(id: string, body: object) {
    const res = await api('PATCH', `/products/${id}`, body);
    if (!res.ok) return setError(res.error);
    setError(null); router.refresh();
  }
  function editRate(p: ProductDto) {
    const text = prompt(`新的利率（%）— ${p.lenderName} ${p.name}`, (p.rateBps / 100).toFixed(2));
    if (text === null) return;
    const bps = percentToBps(text);
    if (bps === null || bps > 2000) return setError('利率需在 0–20% 之间');
    patch(p.id, { rateBps: bps });
  }

  return (
    <>
      {error && <p className="error">{error}</p>}
      <table>
        <thead><tr><th>放款机构 / 产品</th><th>类型</th><th>利率</th><th>费用</th><th>准入规则</th>{isAdmin && <th></th>}</tr></thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id} style={p.active ? undefined : { opacity: 0.5 }}>
              <td>{p.lenderName}<br /><span className="muted">{p.name}{!p.active && '（已下架）'}</span></td>
              <td>{label(p.rateType)}{p.fixedTermYears ? ` ${p.fixedTermYears} 年` : ''} · {p.repayment === 'IO' ? '仅付利息' : '本息'}</td>
              <td>{formatRate(p.rateBps)}<br /><span className="muted">比较 {formatRate(p.comparisonRateBps)}</span></td>
              <td>开办 {formatMoney(p.upfrontFeeCents)}<br />年费 {formatMoney(p.annualFeeCents)}</td>
              <td><ul className="reasons">{p.rules.filter((r) => r.field !== 'surplusCents').map((r, i) => <li key={i}>{r.message}</li>)}</ul></td>
              {isAdmin && (
                <td className="actions">
                  <button onClick={() => editRate(p)}>改利率</button>
                  <button onClick={() => patch(p.id, { active: !p.active })}>{p.active ? '下架' : '上架'}</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
