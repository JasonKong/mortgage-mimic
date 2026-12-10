import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { AuthUser, ClientDto } from '@mimic/shared';
import { ClientForm } from '@/components/client-form';
import { ClientDeleteButton } from '@/components/client-delete-button';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function ClientsPage() {
  const [me, clients] = await Promise.all([apiGet<AuthUser>('/auth/me'), apiGet<ClientDto[]>('/clients')]);
  const canEdit = me.role !== 'CLIENT';
  // 客户角色只能看到自己，直接进入自己的档案
  if (!canEdit && clients.length === 1) redirect(`/clients/${clients[0].id}`);

  return (
    <>
      <h1>客户</h1>
      {canEdit && <ClientForm />}
      {clients.length === 0 ? (
        <p className="muted">还没有客户，先添加一个。</p>
      ) : (
        <table>
          <thead>
            <tr><th>姓名</th><th>邮箱</th><th>电话</th><th /></tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/clients/${c.id}`}>{c.name}</Link></td>
                <td>{c.email}</td>
                <td>{c.phone ?? '—'}</td>
                <td className="actions">{canEdit && <ClientDeleteButton id={c.id} name={c.name} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
