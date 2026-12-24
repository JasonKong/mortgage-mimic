'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { TaskDto } from '@mimic/shared';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

// 待办列表：客户页（带「新建」表单）和 /tasks 总览页（showClient）共用
export function TasksList({ tasks, clientId, showClient }: { tasks: TaskDto[]; clientId?: string; showClient?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const title = String(data.get('title') ?? '').trim();
    const due = String(data.get('dueAt') ?? '');
    if (!title) return setError('请填写待办内容');
    // datetime-local 是本地时间；转成 UTC ISO 再传给 API
    const res = await api('POST', `/clients/${clientId}/tasks`, { title, dueAt: due ? new Date(due).toISOString() : undefined });
    if (!res.ok) return setError(res.error);
    form.reset(); setError(null); router.refresh();
  }
  async function toggle(t: TaskDto) {
    const res = await api('PATCH', `/tasks/${t.id}`, { done: !t.doneAt });
    if (!res.ok) return setError(res.error);
    router.refresh();
  }
  async function remove(t: TaskDto) {
    const res = await api('DELETE', `/tasks/${t.id}`);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  const overdue = (t: TaskDto) => !t.doneAt && t.dueAt && new Date(t.dueAt) < new Date();
  return (
    <>
      {clientId && (
        <form className="row" onSubmit={add}>
          <input name="title" placeholder="新待办，如：催收工资单" style={{ flex: 1 }} maxLength={200} onChange={() => setError(null)} />
          <input name="dueAt" type="datetime-local" />
          <button>添加</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
      {tasks.length === 0 ? <p className="muted">暂无待办</p> : (
        <table>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id}>
                <td><input type="checkbox" checked={!!t.doneAt} onChange={() => toggle(t)} aria-label="完成" /></td>
                <td className={t.doneAt ? 'done-task' : ''}>
                  {t.title}
                  {showClient && <> · <Link href={`/clients/${t.clientId}`}>{t.clientName}</Link></>}
                </td>
                <td className={overdue(t) ? 'error' : 'muted'}>{t.dueAt ? `${overdue(t) ? '已逾期 ' : ''}${formatDateTime(t.dueAt)}` : '无截止'}</td>
                <td><button onClick={() => remove(t)}>删除</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
