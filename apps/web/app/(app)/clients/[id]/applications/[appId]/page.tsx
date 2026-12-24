import Link from 'next/link';
import {
  formatMoney, manualTransitions, type ApplicationDto, type AuditEventDto, type AuthUser, type IntegrationRequestDto, type ProductMatchesDto,
} from '@mimic/shared';
import { ApplicationWizard } from '@/components/application-wizard';
import { ApplicationIntegrations } from '@/components/integrations-panel';
import { ProductMatches } from '@/components/product-matches';
import { Timeline } from '@/components/timeline';
import { TransitionPanel } from '@/components/transition-panel';
import { label } from '@/lib/labels';
import { apiGet, apiTry } from '@/lib/server-api';
import { formatDateTime } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function ApplicationPage({ params }: { params: Promise<{ id: string; appId: string }> }) {
  const { id, appId } = await params;
  const [me, app] = await Promise.all([apiGet<AuthUser>('/auth/me'), apiGet<ApplicationDto>(`/applications/${appId}`)]);
  const staff = me.role !== 'CLIENT';
  const editable = app.status === 'DRAFT' && staff;
  // 审计时间线含内部操作，客户不可见（API 也会拒绝）
  const history = staff ? await apiGet<AuditEventDto[]>(`/applications/${appId}/history`) : [];

  // 产品匹配：申请信息不全时 API 返回 422，界面提示去补全，而不是报错
  const matches = staff ? await apiTry<ProductMatchesDto>(`/applications/${appId}/product-matches`) : null;

  const integrations = staff ? await apiGet<IntegrationRequestDto[]>(`/applications/${appId}/integrations`) : [];

  return (
    <>
      <p><Link href={`/clients/${id}`}>← 返回客户</Link></p>
      <h1>贷款申请 <span className={`badge ${app.status !== 'DRAFT' && app.status !== 'DECLINED' ? 'ok' : ''}`}>{label(app.status)}</span></h1>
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
            {app.submittedAt && <><dt>提交时间</dt><dd>{formatDateTime(app.submittedAt)}</dd></>}
          </dl>
        </div>
      )}
      {matches && (matches.ok
        ? <ProductMatches data={matches.data} />
        : <div className="card"><h2>产品匹配</h2><p className="muted">{matches.message}</p></div>)}
      {staff && app.status !== 'DRAFT' && (
        <ApplicationIntegrations applicationId={appId} status={app.status} requests={integrations} matches={matches?.ok ? matches.data : null} />
      )}
      {staff && app.status !== 'DRAFT' && <TransitionPanel applicationId={appId} options={manualTransitions(app.status)} />}
      {staff && (
        <div className="card">
          <h2>时间线</h2>
          <Timeline events={history} />
        </div>
      )}
    </>
  );
}
