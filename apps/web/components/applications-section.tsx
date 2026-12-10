'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatMoney, type ApplicationDto } from '@mimic/shared';
import { api } from '@/lib/api';
import { label } from '@/lib/labels';

export function ApplicationsSection({
  clientId, applications, canEdit,
}: { clientId: string; applications: ApplicationDto[]; canEdit: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function create() {
    const res = await api<ApplicationDto>('POST', `/clients/${clientId}/applications`, {});
    if (!res.ok) return setError(res.error);
    router.push(`/clients/${clientId}/applications/${res.data.id}`);
  }

  async function remove(id: string) {
    const res = await api('DELETE', `/applications/${id}`);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  return (
    <section className="card">
      <h2>贷款申请</h2>
      {applications.length === 0 ? (
        <p className="muted">暂无申请</p>
      ) : (
        <table>
          <thead>
            <tr><th>状态</th><th>用途</th><th>物业地址</th><th>贷款额</th><th>年限</th><th /></tr>
          </thead>
          <tbody>
            {applications.map((a) => (
              <tr key={a.id}>
                <td><span className={`badge ${a.status === 'SUBMITTED' ? 'ok' : ''}`}>{label(a.status)}</span></td>
                <td>{label(a.purpose)}</td>
                <td>{a.propertyAddress ?? '—'}</td>
                <td>{formatMoney(a.loanAmountCents)}</td>
                <td>{a.termYears ?? '—'}</td>
                <td className="actions">
                  <Link href={`/clients/${clientId}/applications/${a.id}`}>
                    {a.status === 'DRAFT' && canEdit ? '继续填写' : '查看'}
                  </Link>
                  {canEdit && a.status === 'DRAFT' && <button onClick={() => remove(a.id)}>删除</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {canEdit && <div className="top-gap"><button onClick={create}>新建申请</button></div>}
      {error && <span className="error">{error}</span>}
    </section>
  );
}
