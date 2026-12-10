'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { clientCreateSchema } from '@mimic/shared';
import { api } from '@/lib/api';

export function ClientForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const phone = String(data.get('phone') ?? '').trim();
    // 与后端共用同一份 schema：不合法的输入在浏览器里就被拦下
    const parsed = clientCreateSchema.safeParse({
      name: data.get('name'),
      email: data.get('email'),
      ...(phone ? { phone } : {}),
    });
    if (!parsed.success) return setError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('；'));
    setBusy(true);
    setError(null);
    const res = await api('POST', '/clients', parsed.data);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} onChange={() => error && setError(null)} className="row">
      <input name="name" placeholder="姓名" required />
      <input name="email" type="email" placeholder="邮箱" required />
      <input name="phone" placeholder="电话（可选）" />
      <button disabled={busy}>添加</button>
      {error && <span className="error">{error}</span>}
    </form>
  );
}
