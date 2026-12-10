// API 响应的形状（后端返回、前端消费）。日期在 JSON 里是 ISO 字符串。
import type {
  ApplicationPurpose, ApplicationStatus, AssetType, DocumentKind, DocumentStatus, Frequency,
  IncomeType, LiabilityType, Relationship, Role,
} from './enums';

export interface AuthUser { id: string; email: string; name: string; role: Role }
export interface ClientDto {
  id: string; name: string; email: string; phone: string | null;
  brokerId: string; userId: string | null; createdAt: string; updatedAt: string;
}
export interface HouseholdMemberDto {
  id: string; clientId: string; name: string; relationship: Relationship;
  dateOfBirth: string | null; isDependant: boolean;
}
export interface IncomeDto {
  id: string; clientId: string; type: IncomeType; description: string;
  amountCents: number; frequency: Frequency;
}
export interface AssetDto { id: string; clientId: string; type: AssetType; description: string; valueCents: number }
export interface LiabilityDto {
  id: string; clientId: string; type: LiabilityType; description: string;
  balanceCents: number; limitCents: number | null; monthlyRepaymentCents: number;
}
export interface ApplicationDto {
  id: string; clientId: string; status: ApplicationStatus;
  purpose: ApplicationPurpose | null; propertyAddress: string | null;
  propertyValueCents: number | null; depositCents: number | null;
  loanAmountCents: number | null; termYears: number | null; notes: string | null;
  submittedAt: string | null; createdAt: string; updatedAt: string;
}
export interface DocumentDto {
  id: string; clientId: string; applicationId: string | null; kind: DocumentKind;
  filename: string; contentType: string; sizeBytes: number; status: DocumentStatus; createdAt: string;
}
