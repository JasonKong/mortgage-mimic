'use client';

import { useState, type FormEvent } from 'react';
import { formatMoney } from '@mimic/shared';
import { api } from '@/lib/api';
import { percentToBps } from '@/lib/format';

interface Capacity {
  maxLoanCents: number; assessmentRateBps: number; incomeMonthlyCents: number;
  commitmentsMonthlyCents: number; livingExpensesMonthlyCents: number;
}

export function CapacityCard({ clientId }: { clientId: string }) {
  const [result, setResult] = useState<Capacity | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function calc(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const bps = percentToBps(String(data.get('rate')));
    if (bps === null) return setError('请输入 0–100 之间的利率');
    const res = await api<Capacity>('GET', `/clients/${clientId}/capacity?rateBps=${bps}&termYears=${Number(data.get('term')) || 30}`);
    if (!res.ok) return setError(res.error);
    setError(null); setResult(res.data);
  }

  return (
    <div className="card">
      <h2>还款能力</h2>
      <form className="row" onSubmit={calc}>
        <label>利率 % <input name="rate" defaultValue="6.49" size={5} onChange={() => setError(null)} /></label>
        <label>年限 <input name="term" defaultValue="30" size={3} /></label>
        <button>估算最大可贷额</button>
        {error && <span className="error">{error}</span>}
      </form>
      {result && (
        <dl className="summary">
          <dt>最大可贷额</dt><dd><strong>{formatMoney(result.maxLoanCents)}</strong></dd>
          <dt>可计入月收入</dt><dd>{formatMoney(result.incomeMonthlyCents)}</dd>
          <dt>现有负债月承担</dt><dd>{formatMoney(result.commitmentsMonthlyCents)}</dd>
          <dt>生活开支（基准）</dt><dd>{formatMoney(result.livingExpensesMonthlyCents)}</dd>
          <dt>评估利率</dt><dd>{(result.assessmentRateBps / 100).toFixed(2)}%（含 3% 缓冲）</dd>
        </dl>
      )}
    </div>
  );
}
