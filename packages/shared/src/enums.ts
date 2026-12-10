// 枚举值的唯一来源：zod schema、Prisma schema、前端下拉框都对齐这里。
export const ROLES = ['ADMIN', 'BROKER', 'CLIENT'] as const;
export const RELATIONSHIPS = ['SPOUSE', 'CHILD', 'PARENT', 'OTHER'] as const;
export const INCOME_TYPES = ['SALARY', 'SELF_EMPLOYED', 'RENTAL', 'OTHER'] as const;
export const FREQUENCIES = ['WEEKLY', 'FORTNIGHTLY', 'MONTHLY', 'ANNUAL'] as const;
export const ASSET_TYPES = ['PROPERTY', 'SAVINGS', 'INVESTMENTS', 'VEHICLE', 'OTHER'] as const;
export const LIABILITY_TYPES = [
  'MORTGAGE', 'CREDIT_CARD', 'PERSONAL_LOAN', 'CAR_LOAN', 'STUDENT_LOAN', 'OTHER',
] as const;
export const APPLICATION_PURPOSES = ['PURCHASE', 'REFINANCE'] as const;
export const APPLICATION_STATUSES = ['DRAFT', 'SUBMITTED'] as const; // 阶段 2 扩展为完整状态机
export const DOCUMENT_KINDS = ['ID', 'PAYSLIP', 'BANK_STATEMENT', 'OTHER'] as const;
export const DOCUMENT_STATUSES = ['PENDING_UPLOAD', 'UPLOADED'] as const;

export const ALLOWED_CONTENT_TYPES = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export type Role = (typeof ROLES)[number];
export type Relationship = (typeof RELATIONSHIPS)[number];
export type IncomeType = (typeof INCOME_TYPES)[number];
export type Frequency = (typeof FREQUENCIES)[number];
export type AssetType = (typeof ASSET_TYPES)[number];
export type LiabilityType = (typeof LIABILITY_TYPES)[number];
export type ApplicationPurpose = (typeof APPLICATION_PURPOSES)[number];
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
