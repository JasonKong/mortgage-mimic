import Link from 'next/link';
import { formatMoney, type ApplicationDto, type AuthUser } from '@mimic/shared';
import { ApplicationWizard } from '@/components/application-wizard';
import { label } from '@/lib/labels';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function ApplicationPage({ params }: { params: Promise<{ id: string; appId: string }> }) {
  const { id, appId } = await params;
  const [me, app] = await Promise.all([apiGet<AuthUser>('/auth/me'), apiGet<ApplicationDto>(`/applications/${appId}`)]);
  const editable = app.status === 'DRAFT' && me.role !== 'CLIENT';

  return (
    <>
      <p><Link href={`/clients/${id}`}>← 返回客户</Link></p>
      <h1>贷款申请 <span className={`badge ${app.status === 'SUBMITTED' ? 'ok' : ''}`}>{label(app.status)}</span></h1>
      {editable ? (
        <ApplicationWizard clientId={id} application={app} />
      ) : (
        <div className="card">
          <dl className="summary">
            <dt>贷款用途</dt><dd>{label(app.purpose)}</dd>
            <dt>物业地址</dt><dd>{app.propertyAddress ?? '—'}</dd>
            <dt>物业价值</dt><dd>{formatMoney(app.propertyValueCents)}</dd>
            <dt>首付</dt><dd>{formatMoney(app.depositCents)}</dd>
            <dt>贷款金额</dt><dd>{formatMoney(app.loanAmountCents)}</dd>
            <dt>贷款年限</dt><dd>{app.termYears ?? '—'}</dd>
            <dt>备注</dt><dd>{app.notes ?? '—'}</dd>
            {app.submittedAt && <><dt>提交时间</dt><dd>{new Date(app.submittedAt).toLocaleString()}</dd></>}
          </dl>
        </div>
      )}
    </>
  );
}
