'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { NotificationDto } from '@mimic/shared';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

export function NotificationsList({ items }: { items: NotificationDto[] }) {
  const router = useRouter();
  async function read(n: NotificationDto) {
    if (!n.readAt) await api('POST', `/notifications/${n.id}/read`);
    router.refresh();
  }
  async function readAll() {
    await api('POST', '/notifications/read-all');
    router.refresh();
  }
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <>
      <div className="row"><button onClick={readAll} disabled={unread === 0}>全部标为已读（{unread}）</button></div>
      {items.length === 0 ? <p className="muted">暂无通知</p> : (
        <table>
          <tbody>
            {items.map((n) => (
              <tr key={n.id} className={n.readAt ? '' : 'unread'}>
                <td>
                  {n.link ? <Link href={n.link} onClick={() => read(n)}>{n.title}</Link> : n.title}
                  <div className="muted">{n.body}</div>
                </td>
                <td className="muted">{formatDateTime(n.createdAt)}</td>
                <td>{!n.readAt && <button onClick={() => read(n)}>已读</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
