import { formatMoney, type ReportsDto } from '@mimic/shared';
import { label } from '@/lib/labels';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';
const COMMISSION = { EXPECTED: '预计', PAYABLE: '应付', PAID: '已付', CANCELLED: '已取消' } as const;

export default async function ReportsPage() {
  const r = await apiGet<ReportsDto>('/reports');
  const max = Math.max(1, ...r.funnel.map((f) => f.count));
  return (
    <>
      <h1>报表</h1>
      <div className="card">
        <h2>经纪人业绩</h2>
        <table>
          <thead><tr><th>经纪人</th><th>客户</th><th>申请</th><th>已放款</th><th>放款金额</th><th>成交率</th></tr></thead>
          <tbody>
            {r.performance.map((p) => (
              <tr key={p.brokerId}>
                <td>{p.brokerName}</td><td>{p.clients}</td><td>{p.applications}</td><td>{p.settled}</td>
                <td>{formatMoney(p.settledLoanCents)}</td><td>{p.winRatePercent === null ? '—' : `${p.winRatePercent}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>申请漏斗（按当前状态）</h2>
        <table>
          <tbody>
            {r.funnel.map((f) => (
              <tr key={f.status}>
                <td>{label(f.status)}</td>
                <td className="funnel"><span style={{ width: `${(f.count / max) * 100}%` }} /></td>
                <td>{f.count}</td><td className="muted">{formatMoney(f.loanCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>佣金汇总</h2>
        <table>
          <thead><tr><th>状态</th><th>笔数</th><th>一次性合计</th><th>经纪人所得</th></tr></thead>
          <tbody>
            {r.commission.map((c) => (
              <tr key={c.status}><td>{COMMISSION[c.status]}</td><td>{c.count}</td><td>{formatMoney(c.upfrontCents)}</td><td>{formatMoney(c.brokerCents)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
