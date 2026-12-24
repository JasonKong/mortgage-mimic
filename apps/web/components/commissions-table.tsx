'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatMoney, type CommissionDto } from '@mimic/shared';
import { api } from '@/lib/api';

const STATUS = { EXPECTED: '预计', PAYABLE: '应付', PAID: '已付', CANCELLED: '已取消' } as const;

export function CommissionsTable({ items, isAdmin }: { items: CommissionDto[]; isAdmin: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  async function pay(id: string) {
    const res = await api('POST', `/commissions/${id}/pay`);
    if (!res.ok) return setError(res.error);
    setError(null); router.refresh();
  }
  const total = (s: CommissionDto['status']) => items.filter((c) => c.status === s).reduce((n, c) => n + c.brokerCents, 0);
  return (
    <>
      <div className="row">
        {(['EXPECTED', 'PAYABLE', 'PAID'] as const).map((s) => (
          <div className="card" key={s}><span className="muted">经纪人佣金 · {STATUS[s]}</span><br /><strong>{formatMoney(total(s))}</strong></div>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {items.length === 0 ? <p className="muted">还没有佣金记录。申请经放款机构批准后会自动计提。</p> : (
        <table>
          <thead><tr><th>客户</th><th>产品</th><th>贷款额</th><th>一次性</th><th>经纪人所得</th><th>年尾随</th><th>状态</th>{isAdmin && <th></th>}</tr></thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td>{c.clientName}</td>
                <td>{c.lenderName}<br /><span className="muted">{c.productName}</span></td>
                <td>{formatMoney(c.loanCents)}</td>
                <td>{formatMoney(c.upfrontCents)}</td>
                <td>{formatMoney(c.brokerCents)}</td>
                <td>{formatMoney(c.trailAnnualCents)}</td>
                <td><span className={`badge ${c.status === 'PAID' || c.status === 'PAYABLE' ? 'ok' : ''}`}>{STATUS[c.status]}</span></td>
                {isAdmin && <td>{c.status === 'PAYABLE' && <button onClick={() => pay(c.id)}>标记已付</button>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
