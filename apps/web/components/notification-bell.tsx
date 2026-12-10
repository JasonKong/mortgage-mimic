'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

// 导航栏的铃铛：每 10 秒轮询一次未读数。
// 取舍：轮询最简单；要做到实时推送，可以换成 SSE 或 WebSocket（后续阶段）。
export function NotificationBell() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const res = await api<{ count: number }>('GET', '/notifications/unread-count');
      if (alive && res.ok) setCount(res.data.count);
    };
    tick();
    const t = setInterval(tick, 10_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return (
    <Link href="/notifications" className="bell" aria-label="通知">
      🔔{count > 0 && <span className="count">{count}</span>}
    </Link>
  );
}
