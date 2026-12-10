'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';

export function ClientDeleteButton({ id, name, redirectTo }: { id: string; name: string; redirectTo?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!confirm(`删除客户「${name}」？其档案、申请和文档记录会一并删除。`)) return;
    const res = await api('DELETE', `/clients/${id}`);
    if (!res.ok) return setError(res.error);
    if (redirectTo) router.push(redirectTo);
    router.refresh();
  }

  return (
    <>
      <button onClick={remove}>删除</button>
      {error && <span className="error">{error}</span>}
    </>
  );
}
