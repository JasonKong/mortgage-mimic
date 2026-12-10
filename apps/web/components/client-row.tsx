'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApiUrl, toErrorMessage, type Client } from '@/lib/api';

export function ClientRow({ client }: { client: Client }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: client.name, email: client.email, phone: client.phone ?? '' });
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const res = await fetch(`${browserApiUrl()}/clients/${client.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim() }),
    });
    if (!res.ok) return setError(await toErrorMessage(res));
    setEditing(false);
    router.refresh();
  }

  async function remove() {
    if (!confirm(`删除客户「${client.name}」？`)) return;
    const res = await fetch(`${browserApiUrl()}/clients/${client.id}`, { method: 'DELETE' });
    if (!res.ok) return setError(await toErrorMessage(res));
    router.refresh();
  }

  if (editing) {
    return (
      <tr>
        <td><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></td>
        <td><input value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></td>
        <td><input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></td>
        <td className="actions">
          <button onClick={save}>保存</button>
          <button onClick={() => { setEditing(false); setError(null); }}>取消</button>
          {error && <span className="error">{error}</span>}
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td>{client.name}</td>
      <td>{client.email}</td>
      <td>{client.phone ?? '—'}</td>
      <td className="actions">
        <button onClick={() => setEditing(true)}>编辑</button>
        <button onClick={remove}>删除</button>
        {error && <span className="error">{error}</span>}
      </td>
    </tr>
  );
}
