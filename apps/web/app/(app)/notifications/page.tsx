import type { NotificationDto } from '@mimic/shared';
import { NotificationsList } from '@/components/notifications-list';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
  const items = await apiGet<NotificationDto[]>('/notifications');
  return (
    <>
      <h1>通知</h1>
      <NotificationsList items={items} />
    </>
  );
}
