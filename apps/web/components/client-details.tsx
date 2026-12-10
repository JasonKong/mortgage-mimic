'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { clientUpdateSchema, type ClientDto } from '@mimic/shared';
import { api } from '@/lib/api';

export function ClientDetails({ client, canEdit }: { client: ClientDto; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: client.name, email: client.email, phone: client.phone ?? '' });
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const parsed = clientUpdateSchema.safeParse({ name: draft.name, email: draft.email, phone: draft.phone });
    if (!parsed.success) return setError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('；'));
    const res = await api('PATCH', `/clients/${client.id}`, parsed.data);
    if (!res.ok) return setError(res.error);
    setEditing(false);
    setError(null);
    router.refresh();
  }

  if (!editing) {
    return (
      <div className="card">
        <h1>{client.name}</h1>
        <p>{client.email} · {client.phone ?? '无电话'}</p>
        {canEdit && <button onClick={() => setEditing(true)}>编辑</button>}
      </div>
    );
  }
  return (
    <div className="card row">
      <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <input value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
      <input value={draft.phone} placeholder="电话" onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
      <button onClick={save}>保存</button>
      <button onClick={() => { setEditing(false); setError(null); }}>取消</button>
      {error && <span className="error">{error}</span>}
    </div>
  );
}
