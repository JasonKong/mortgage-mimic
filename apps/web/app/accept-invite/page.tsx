'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { toErrorMessage } from '@/lib/api';

function AcceptInvite() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const password = String(data.get('password'));
    if (password.length < 8) return setError('密码至少 8 位');
    if (password !== data.get('confirm')) return setError('两次输入的密码不一致');
    setBusy(true); setError(null);
    const res = await fetch('/api/auth/accept-invite', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, password }),
    });
    setBusy(false);
    if (!res.ok) return setError(await toErrorMessage(res));
    router.push('/clients');
    router.refresh();
  }

  if (!token) return <p className="error">邀请链接不完整。</p>;
  return (
    <form onSubmit={onSubmit} className="stack">
      <p>设置密码以开通账号：</p>
      <input name="password" type="password" placeholder="密码（至少 8 位）" autoComplete="new-password" required onChange={() => setError(null)} />
      <input name="confirm" type="password" placeholder="再次输入密码" autoComplete="new-password" required onChange={() => setError(null)} />
      <button disabled={busy}>开通并登录</button>
      {error && <span className="error">{error}</span>}
    </form>
  );
}

export default function AcceptInvitePage() {
  return (
    <div className="login">
      <h1>mortgage-mimic</h1>
      <Suspense><AcceptInvite /></Suspense>
    </div>
  );
}
