'use client';

import { useState } from 'react';
import { api } from '@/lib/api';

export function InviteButton({ clientId, email }: { clientId: string; email: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function invite() {
    setBusy(true);
    const res = await api('POST', `/clients/${clientId}/invite`);
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: `已发送到 ${email}（开发环境请到 http://localhost:8026 查看邮件）` } : { ok: false, text: res.error });
  }
  return (
    <span className="actions">
      <button onClick={invite} disabled={busy}>邀请客户开通登录</button>
      {msg && <span className={msg.ok ? 'muted' : 'error'}>{msg.text}</span>}
    </span>
  );
}
