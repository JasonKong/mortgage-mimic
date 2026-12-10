'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { loginSchema } from '@mimic/shared';
import { toErrorMessage } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const parsed = loginSchema.safeParse({ email: data.get('email'), password: data.get('password') });
    if (!parsed.success) return setError(parsed.error.issues.map((i) => i.message).join('；'));
    setBusy(true);
    setError(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(parsed.data),
    });
    setBusy(false);
    if (!res.ok) return setError(await toErrorMessage(res));
    router.push('/clients');
    router.refresh();
  }

  return (
    <div className="login">
      <h1>mortgage-mimic</h1>
      <form onSubmit={onSubmit} className="stack">
        <input name="email" type="email" placeholder="邮箱" autoComplete="username" required />
        <input name="password" type="password" placeholder="密码" autoComplete="current-password" required />
        <button disabled={busy}>登录</button>
        {error && <span className="error">{error}</span>}
      </form>
      <p className="muted">
        开发账号（密码均为 <code>Passw0rd!demo</code>）：<br />
        admin@mimic.test · broker1@mimic.test · broker2@mimic.test · sam@mimic.test（客户）
      </p>
    </div>
  );
}
