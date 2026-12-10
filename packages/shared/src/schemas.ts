import { z } from 'zod';
import {
  ALLOWED_CONTENT_TYPES, APPLICATION_PURPOSES, ASSET_TYPES, DOCUMENT_KINDS, FREQUENCIES,
  INCOME_TYPES, LIABILITY_TYPES, MAX_UPLOAD_BYTES, RELATIONSHIPS,
} from './enums';

// ---- 通用 ----
// 整数分；上限 20 亿分（= 2000 万），受 PostgreSQL INT 范围限制
export const cents = z.number().int().min(0).max(2_000_000_000);
const text = (max: number) => z.string().trim().min(1).max(max);

// ---- 认证 ----
export const registerSchema = z.object({
  name: text(100),
  email: z.email(),
  password: z.string().min(8).max(72),
});
export const loginSchema = z.object({ email: z.email(), password: z.string().min(1) });

// ---- 客户 ----
export const clientCreateSchema = z.object({
  name: text(100),
  email: z.email(),
  phone: z.string().trim().max(30).optional(),
  brokerId: z.uuid().optional(), // 仅 ADMIN 生效：指派给某个经纪人
});
export const clientUpdateSchema = clientCreateSchema.omit({ brokerId: true }).partial();

// ---- 客户档案（家庭成员 / 收入 / 资产 / 负债）----
export const householdMemberSchema = z.object({
  name: text(100),
  relationship: z.enum(RELATIONSHIPS),
  dateOfBirth: z.iso.date().optional(),
  isDependant: z.boolean().default(false),
});
export const incomeSchema = z.object({
  type: z.enum(INCOME_TYPES),
  description: text(200),
  amountCents: cents,
  frequency: z.enum(FREQUENCIES),
});
export const assetSchema = z.object({
  type: z.enum(ASSET_TYPES),
  description: text(200),
  valueCents: cents,
});
export const liabilitySchema = z.object({
  type: z.enum(LIABILITY_TYPES),
  description: text(200),
  balanceCents: cents,
  limitCents: cents.optional(), // 信用卡额度等
  monthlyRepaymentCents: cents,
});

// ---- 贷款申请 ----
// 草稿：所有字段可选（nullish：编辑已保存草稿时数据库里是 null）
export const applicationDraftSchema = z.object({
  purpose: z.enum(APPLICATION_PURPOSES).nullish(),
  propertyAddress: z.string().trim().max(200).nullish(),
  propertyValueCents: cents.nullish(),
  depositCents: cents.nullish(),
  loanAmountCents: cents.nullish(),
  termYears: z.number().int().min(1).max(40).nullish(),
  notes: z.string().trim().max(1000).nullish(),
});
// 提交：关键字段必填，并做跨字段校验
export const applicationSubmitSchema = z
  .object({
    purpose: z.enum(APPLICATION_PURPOSES),
    propertyAddress: text(200),
    propertyValueCents: cents.min(1),
    depositCents: cents.nullish(),
    loanAmountCents: cents.min(1),
    termYears: z.number().int().min(1).max(40),
    notes: z.string().trim().max(1000).nullish(),
  })
  .refine((a) => a.loanAmountCents <= a.propertyValueCents, {
    path: ['loanAmountCents'],
    message: 'Loan amount cannot exceed property value',
  });

// ---- 文档 ----
export const documentCreateSchema = z.object({
  kind: z.enum(DOCUMENT_KINDS),
  filename: z.string().trim().min(1).max(200),
  contentType: z.enum(ALLOWED_CONTENT_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
  applicationId: z.uuid().optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ClientCreateInput = z.infer<typeof clientCreateSchema>;
export type ClientUpdateInput = z.infer<typeof clientUpdateSchema>;
export type HouseholdMemberInput = z.input<typeof householdMemberSchema>;
export type IncomeInput = z.infer<typeof incomeSchema>;
export type AssetInput = z.infer<typeof assetSchema>;
export type LiabilityInput = z.infer<typeof liabilitySchema>;
export type ApplicationDraftInput = z.infer<typeof applicationDraftSchema>;
export type ApplicationSubmitInput = z.infer<typeof applicationSubmitSchema>;
export type DocumentCreateInput = z.infer<typeof documentCreateSchema>;
