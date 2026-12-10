import Link from 'next/link';
import type {
  ApplicationDto, AuthUser, ClientDto, DocumentDto,
} from '@mimic/shared';
import { ApplicationsSection } from '@/components/applications-section';
import { ClientDeleteButton } from '@/components/client-delete-button';
import { ClientDetails } from '@/components/client-details';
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

  return (
    <>
      {canEdit && <p><Link href="/clients">← 全部客户</Link></p>}
      <ClientDetails client={client} canEdit={canEdit} />
      <ProfileSection clientId={id} kind="household" items={profile.household} canEdit={canEdit} />
      <ProfileSection clientId={id} kind="incomes" items={profile.incomes} canEdit={canEdit} />
      <ProfileSection clientId={id} kind="assets" items={profile.assets} canEdit={canEdit} />
      <ProfileSection clientId={id} kind="liabilities" items={profile.liabilities} canEdit={canEdit} />
      <ApplicationsSection clientId={id} applications={applications} canEdit={canEdit} />
      <DocumentsSection clientId={id} documents={documents} canDelete={canEdit} />
      {canEdit && (
        <p className="top-gap"><ClientDeleteButton id={id} name={client.name} redirectTo="/clients" /></p>
      )}
    </>
  );
}
