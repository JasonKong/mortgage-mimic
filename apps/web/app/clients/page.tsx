import { ClientForm } from '@/components/client-form';
import { ClientRow } from '@/components/client-row';
import { serverApiUrl, type Client } from '@/lib/api';

// 每次请求都取最新数据，不缓存
export const dynamic = 'force-dynamic';

export default async function ClientsPage() {
  const res = await fetch(`${serverApiUrl()}/clients`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load clients: ${res.status}`);
  const clients: Client[] = await res.json();

  return (
    <>
      <h1>客户</h1>
      <ClientForm />
      {clients.length === 0 ? (
        <p className="muted">还没有客户，先添加一个。</p>
      ) : (
        <table>
          <thead>
            <tr><th>姓名</th><th>邮箱</th><th>电话</th><th /></tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <ClientRow key={c.id} client={c} />
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
