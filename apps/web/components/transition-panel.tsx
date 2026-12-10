'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ApplicationStatus } from '@mimic/shared';
import { api } from '@/lib/api';
import { label } from '@/lib/labels';

// 只显示状态机允许的下一步（由服务端页面用 manualTransitions 算好传进来）；
// 真正的校验在 API，这里只是不给用户点不通的按钮。
export function TransitionPanel({ applicationId, options }: { applicationId: string; options: readonly ApplicationStatus[] }) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (options.length === 0) return <p className="muted">该申请已是终态，不能再变更状态。</p>;

  async function go(to: ApplicationStatus) {
    if (to === 'DECLINED' && !confirm('确认拒绝该申请？拒绝后不能再变更。')) return;
    setBusy(true); setError(null);
    const res = await api('POST', `/applications/${applicationId}/transition`, { to, note: note.trim() || undefined });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setNote('');
    router.refresh();
  }

  return (
    <div className="card">
      <h2>推进状态</h2>
      <div className="row">
        <input value={note} onChange={(e) => { setNote(e.target.value); setError(null); }} placeholder="备注（可选，会记录在时间线并通知客户）" style={{ flex: 1 }} maxLength={500} />
      </div>
      <div className="actions">
        {options.map((to) => <button key={to} disabled={busy} onClick={() => go(to)}>→ {label(to)}</button>)}
        {error && <span className="error">{error}</span>}
      </div>
    </div>
  );
}
