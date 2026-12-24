import Link from 'next/link';
import type {
  ApplicationDto, AuthUser, ClientDto, DocumentDto, IntegrationRequestDto, NoteDto, TaskDto,
} from '@mimic/shared';
import { ApplicationsSection } from '@/components/applications-section';
import { CapacityCard } from '@/components/capacity-card';
import { ClientDeleteButton } from '@/components/client-delete-button';
import { ClientDetails } from '@/components/client-details';
import { KycPanel } from '@/components/integrations-panel';
import { TaxNumber } from '@/components/tax-number';
import { InviteButton } from '@/components/invite-button';
import { NotesSection } from '@/components/notes-section';
import { TasksList } from '@/components/tasks-list';
import { DocumentsSection } from '@/components/documents-section';
import { ProfileSection } from '@/components/profile-section';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

interface Profile {
  household: Array<{ id: string } & Record<string, unknown>>;
  incomes: Array<{ id: string } & Record<string, unknown>>;
  assets: Array<{ id: string } & Record<string, unknown>>;
  liabilities: Array<{ id: string } & Record<string, unknown>>;
}

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, client, profile, applications, documents] = await Promise.all([
    apiGet<AuthUser>('/auth/me'),
    apiGet<ClientDto>(`/clients/${id}`),
    apiGet<Profile>(`/clients/${id}/profile`),
    apiGet<ApplicationDto[]>(`/clients/${id}/applications`),
    apiGet<DocumentDto[]>(`/clients/${id}/documents`),
  ]);
  const canEdit = me.role !== 'CLIENT';
  // 备注与待办是内部协作数据，只有员工能取（API 对客户角色返回 403）
  const [notes, tasks] = canEdit
    ? await Promise.all([apiGet<NoteDto[]>(`/clients/${id}/notes`), apiGet<TaskDto[]>(`/clients/${id}/tasks`)])
    : [[], []];

  const integrations = canEdit ? await apiGet<IntegrationRequestDto[]>(`/clients/${id}/integrations`) : [];

  return (
    <>
      {canEdit && <p><Link href="/clients">← 全部客户</Link></p>}
      <ClientDetails client={client} canEdit={canEdit} />
      {canEdit && !client.userId && <p><InviteButton clientId={id} email={client.email} /></p>}
      <ProfileSection clientId={id} kind="household" items={profile.household} canEdit={canEdit} />
      <ProfileSection clientId={id} kind="incomes" items={profile.incomes} canEdit={canEdit} />
      <ProfileSection clientId={id} kind="assets" items={profile.assets} canEdit={canEdit} />
      <ProfileSection clientId={id} kind="liabilities" items={profile.liabilities} canEdit={canEdit} />
      {canEdit && <TaxNumber clientId={id} />}
      {canEdit && <KycPanel clientId={id} requests={integrations} />}
      {canEdit && <CapacityCard clientId={id} />}
      <ApplicationsSection clientId={id} applications={applications} canEdit={canEdit} />
      <DocumentsSection clientId={id} documents={documents} canDelete={canEdit} />
      {canEdit && <NotesSection clientId={id} notes={notes} />}
      {canEdit && <div className="card"><h2>待办</h2><TasksList tasks={tasks} clientId={id} /></div>}
      {canEdit && (
        <p className="top-gap"><ClientDeleteButton id={id} name={client.name} redirectTo="/clients" /></p>
      )}
    </>
  );
}
