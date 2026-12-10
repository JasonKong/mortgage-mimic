'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { browserApiUrl, toErrorMessage } from '@/lib/api';

export function ClientForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const phone = String(data.get('phone') ?? '').trim();
    setBusy(true);
    setError(null);
    const res = await fetch(`${browserApiUrl()}/clients`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: String(data.get('name')).trim(),
        email: String(data.get('email')).trim(),
        ...(phone ? { phone } : {}),
      }),
    });
    setBusy(false);
    if (!res.ok) return setError(await toErrorMessage(res));
    form.reset();
    router.refresh(); // 让 Server Component 重新取数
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
