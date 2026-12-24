'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { NoteDto } from '@mimic/shared';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

// 内部备注：仅经纪人/管理员可见
export function NotesSection({ clientId, notes }: { clientId: string; notes: NoteDto[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = String(new FormData(form).get('body') ?? '').trim();
    if (!body) return setError('备注不能为空');
    const res = await api('POST', `/clients/${clientId}/notes`, { body });
    if (!res.ok) return setError(res.error);
    form.reset(); setError(null); router.refresh();
  }

  return (
    <div className="card">
      <h2>内部备注 <span className="muted">（客户看不到）</span></h2>
      <form className="row" onSubmit={add}>
        <input name="body" placeholder="记录沟通要点…" style={{ flex: 1 }} maxLength={2000} onChange={() => setError(null)} />
        <button>添加</button>
        {error && <span className="error">{error}</span>}
      </form>
      {notes.length === 0 ? <p className="muted">暂无备注</p> : (
        <ul className="timeline">
          {notes.map((n) => (
            <li key={n.id}>
              <div>{n.body}</div>
              <div className="when">{formatDateTime(n.createdAt)} · {n.authorName}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
