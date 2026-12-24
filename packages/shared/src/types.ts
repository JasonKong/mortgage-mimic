// API 响应的形状（后端返回、前端消费）。日期在 JSON 里是 ISO 字符串。
import type {
  ApplicationPurpose, ApplicationStatus, AssetType, DocumentKind, DocumentStatus, Frequency,
  CommissionStatus, IncomeType, IntegrationKind, IntegrationStatus, LiabilityType, NotificationKind, Relationship, Role,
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
  // 由后台任务在上传后填写：内容指纹，以及「文件头是否与声明的类型一致」
  sha256: string | null; contentVerified: boolean | null;
}
export interface ApplicationListItem extends ApplicationDto { client: { id: string; name: string } }
export interface AuditEventDto {
  id: string; at: string; actorId: string | null; actorName: string | null; action: string;
  entityType: string; entityId: string | null; clientId: string | null;
  before: unknown; after: unknown; meta: unknown;
}
export interface NoteDto {
  id: string; clientId: string; applicationId: string | null; authorId: string; authorName: string;
  body: string; createdAt: string;
}
export interface TaskDto {
  id: string; clientId: string; clientName: string; applicationId: string | null; assigneeId: string;
  title: string; dueAt: string | null; doneAt: string | null; createdAt: string;
}
export interface NotificationDto {
  id: string; kind: NotificationKind; title: string; body: string; link: string | null;
  readAt: string | null; createdAt: string;
}

export interface ProductDto {
  id: string; lenderId: string; lenderName: string; name: string; rateType: 'FIXED' | 'VARIABLE';
  fixedTermYears: number | null; repayment: 'PI' | 'IO'; rateBps: number; comparisonRateBps: number;
  upfrontFeeCents: number; annualFeeCents: number; active: boolean;
  rules: Array<{ field: string; op: string; value: unknown; message: string }>;
}
export interface ProductMatchDto {
  product: ProductDto;
  eligible: boolean;
  failures: Array<{ field: string; message: string }>;
  monthlyRepaymentCents: number;
  /** 前 5 年的利息 + 费用（便于横向比较真实成本） */
  fiveYearCostCents: number;
  totalInterestCents: number;
  surplusCents: number;
}
export interface MatchScenarioDto {
  loanCents: number; propertyValueCents: number; termYears: number; purpose: string;
  lvr: number; dti: number; incomeMonthlyCents: number; adults: number; dependants: number;
  hasSelfEmployedIncome: boolean;
}
export interface ProductMatchesDto { scenario: MatchScenarioDto; matches: ProductMatchDto[] }

export interface IntegrationRequestDto {
  id: string; kind: IntegrationKind; clientId: string; applicationId: string | null; status: IntegrationStatus;
  providerRef: string | null; attempts: number; lastError: string | null; createdAt: string; updatedAt: string;
}
export interface CommissionDto {
  id: string; applicationId: string; clientName: string; brokerId: string; lenderName: string; productName: string;
  loanCents: number; upfrontCents: number; brokerCents: number; trailAnnualCents: number; status: CommissionStatus;
  accruedAt: string; payableAt: string | null; paidAt: string | null;
}

export interface ReportsDto {
  performance: {
    brokerId: string; brokerName: string; clients: number; applications: number; settled: number;
    settledLoanCents: number; winRatePercent: number | null;
  }[];
  funnel: { status: ApplicationStatus; count: number; loanCents: number }[];
  commission: { status: CommissionStatus; count: number; upfrontCents: number; brokerCents: number }[];
}
