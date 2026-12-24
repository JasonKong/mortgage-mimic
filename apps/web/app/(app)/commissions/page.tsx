import type { AuthUser, CommissionDto } from '@mimic/shared';
import { CommissionsTable } from '@/components/commissions-table';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function CommissionsPage() {
  const [me, items] = await Promise.all([apiGet<AuthUser>('/auth/me'), apiGet<CommissionDto[]>('/commissions')]);
  return (
    <>
      <h1>佣金</h1>
      <CommissionsTable items={items} isAdmin={me.role === 'ADMIN'} />
    </>
  );
}
