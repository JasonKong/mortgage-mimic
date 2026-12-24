'use client';

import { useState } from 'react';
import { api } from '@/lib/api';

/** 税号默认不显示；点「查看」才向服务端解密，每次查看都记审计 */
export function TaxNumber({ clientId }: { clientId: string }) {
  const [shown, setShown] = useState<string | null | undefined>(undefined);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function reveal() {
    const res = await api<{ taxNumber: string | null }>('GET', `/clients/${clientId}/tax-number`);
    if (!res.ok) return setError(res.error);
    setError(null); setShown(res.data.taxNumber);
  }
  async function save() {
    const res = await api('PUT', `/clients/${clientId}/tax-number`, { taxNumber: value || null });
    if (!res.ok) return setError(res.error);
    setError(null); setValue(''); setShown(undefined);
  }

  return (
    <div className="card">
      <h2>税号（加密存储）</h2>
      <div className="row">
        <span>{shown === undefined ? '•••••••••' : (shown ?? '未登记')}</span>
        {shown === undefined ? <button onClick={reveal}>查看</button> : <button onClick={() => setShown(undefined)}>隐藏</button>}
      </div>
      <div className="row">
        <input placeholder="8 或 9 位数字" value={value} inputMode="numeric" onChange={(e) => setValue(e.target.value)} />
        <button onClick={save}>保存</button>
        {error && <span className="error">{error}</span>}
      </div>
    </div>
  );
}
