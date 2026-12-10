import Link from 'next/link';
import { APPLICATION_STATUSES, formatMoney, type ApplicationListItem } from '@mimic/shared';
import { label } from '@/lib/labels';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

// 看板：每个状态一列。筛选走 URL 查询参数（GET 表单），由服务端过滤，页面可收藏/分享。
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { q = '', status = '' } = await searchParams;
  const qs = new URLSearchParams();
  if (q) qs.set('q', q);
  if (status) qs.set('status', status);
  const apps = await apiGet<ApplicationListItem[]>(`/applications${qs.size ? `?${qs}` : ''}`);
  const columns = status ? [status] : APPLICATION_STATUSES.filter((s) => s !== 'DRAFT');

  return (
    <>
      <h1>申请看板</h1>
      <form className="row" method="GET">
        <input name="q" defaultValue={q} placeholder="按客户名搜索" />
        <select name="status" defaultValue={status}>
          <option value="">全部状态</option>
          {APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
        <button>筛选</button>
        {(q || status) && <Link href="/board">清除</Link>}
      </form>
      <div className="board">
        {columns.map((col) => {
          const items = apps.filter((a) => a.status === col);
          return (
            <div className="col" key={col}>
              <h3><span>{label(col)}</span><span className="muted">{items.length}</span></h3>
              {items.map((a) => (
                <div className="item" key={a.id}>
                  <Link href={`/clients/${a.client.id}/applications/${a.id}`}>{a.client.name}</Link>
                  <div className="muted">{a.propertyAddress ?? '（未填地址）'}</div>
                  <div>{formatMoney(a.loanAmountCents)}</div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}
