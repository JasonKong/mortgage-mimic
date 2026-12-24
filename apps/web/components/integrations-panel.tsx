'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { IntegrationRequestDto, ProductMatchesDto, ApplicationStatus } from '@mimic/shared';
import { api } from '@/lib/api';
import { formatDateTime, formatRate } from '@/lib/format';
import { label } from '@/lib/labels';

const KIND = { KYC: '身份核验', LENDER: '递交放款机构', ESIGN: '电子签名' } as const;
const STATUS = { PENDING: '排队中', SENT: '等待对方回复', SUCCEEDED: '成功', REJECTED: '未通过', FAILED: '发送失败' } as const;
const active = (r: IntegrationRequestDto) => r.status === 'PENDING' || r.status === 'SENT';

/** 有请求在进行中时，定时刷新页面数据，等待回调结果 */
function usePolling(on: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(t);
  }, [on, router]);
}

function useStart() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function start(path: string, body?: object) {
    setBusy(true); setError(null);
    const res = await api('POST', path, body);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }
  return { start, error, busy };
}

function RequestList({ requests }: { requests: IntegrationRequestDto[] }) {
  if (requests.length === 0) return <p className="muted">还没有记录</p>;
  return (
    <table>
      <tbody>
        {requests.map((r) => (
          <tr key={r.id}>
            <td>{KIND[r.kind]}</td>
            <td><span className={`badge ${r.status === 'SUCCEEDED' ? 'ok' : r.status === 'FAILED' || r.status === 'REJECTED' ? 'warn' : ''}`}>{STATUS[r.status]}</span></td>
            <td className="muted">{formatDateTime(r.createdAt)}</td>
            <td className="muted">{r.status === 'FAILED' ? r.lastError : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function KycPanel({ clientId, requests }: { clientId: string; requests: IntegrationRequestDto[] }) {
  const { start, error, busy } = useStart();
  const kyc = requests.filter((r) => r.kind === 'KYC');
  const running = kyc.some(active);
  usePolling(running);
  return (
    <div className="card">
      <h2>身份核验</h2>
      <div className="row">
        <button disabled={busy || running} onClick={() => start(`/clients/${clientId}/kyc`)}>发起核验</button>
        {error && <span className="error">{error}</span>}
      </div>
      <RequestList requests={kyc} />
    </div>
  );
}

export function ApplicationIntegrations({ applicationId, status, requests, matches }: {
  applicationId: string; status: ApplicationStatus; requests: IntegrationRequestDto[]; matches: ProductMatchesDto | null;
}) {
  const { start, error, busy } = useStart();
  const eligible = matches?.matches.filter((m) => m.eligible) ?? [];
  const [productId, setProductId] = useState('');
  const running = requests.some(active);
  usePolling(running);
  const chosen = productId || eligible[0]?.product.id || '';
  return (
    <div className="card">
      <h2>外部办理</h2>
      {status === 'DOCUMENT_REVIEW' && (
        <div className="row">
          <select value={chosen} onChange={(e) => setProductId(e.target.value)} disabled={eligible.length === 0}>
            {eligible.length === 0 && <option value="">没有合格的产品</option>}
            {eligible.map((m) => (
              <option key={m.product.id} value={m.product.id}>{m.product.lenderName} · {m.product.name}（{formatRate(m.product.rateBps)}）</option>
            ))}
          </select>
          <button disabled={busy || running || !chosen} onClick={() => start(`/applications/${applicationId}/lender-submission`, { productId: chosen })}>递交放款机构</button>
        </div>
      )}
      {status === 'APPROVED' && (
        <div className="row">
          <button disabled={busy || running} onClick={() => start(`/applications/${applicationId}/esign`)}>发起电子签名</button>
        </div>
      )}
      {status !== 'DOCUMENT_REVIEW' && status !== 'APPROVED' && <p className="muted">当前状态（{label(status)}）没有可发起的操作。</p>}
      {error && <p className="error">{error}</p>}
      <RequestList requests={requests} />
    </div>
  );
}
