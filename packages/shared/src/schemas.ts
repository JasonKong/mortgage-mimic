import { z } from 'zod';
import {
  ALLOWED_CONTENT_TYPES, APPLICATION_PURPOSES, APPLICATION_STATUSES, ASSET_TYPES, DOCUMENT_KINDS, FREQUENCIES,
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

// 申请状态流转：目标不能是 DRAFT；DRAFT → SUBMITTED 走专门的提交接口
export const transitionSchema = z.object({
  to: z.enum(APPLICATION_STATUSES).exclude(['DRAFT']),
  note: z.string().trim().max(500).optional(),
});
export const applicationListQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});

// ---- 备注 / 待办 ----
export const noteCreateSchema = z.object({ body: text(2000), applicationId: z.uuid().optional() });
export const taskCreateSchema = z.object({
  title: text(200),
  dueAt: z.iso.datetime().optional(), // UTC ISO 字符串，前端用 new Date(x).toISOString() 生成
  applicationId: z.uuid().optional(),
});
export const taskUpdateSchema = z.object({
  title: text(200).optional(),
  dueAt: z.iso.datetime().nullable().optional(),
  done: z.boolean().optional(),
});

// ---- 邀请客户 ----
export const acceptInviteSchema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(8).max(72),
});

// ---- 产品 / 准入规则 ----
const ruleScalar = z.union([z.string(), z.number(), z.boolean()]);
// 与 @mimic/calc 的 Rule 结构一致。数据库里的 rules 是 Json，读出来后必须先过这个 schema 再交给规则引擎。
export const ruleSchema = z.object({
  field: z.string().min(1).max(50),
  op: z.enum(['lte', 'gte', 'lt', 'gt', 'eq', 'in', 'notIn']),
  value: z.union([ruleScalar, z.array(ruleScalar)]),
  message: z.string().min(1).max(200),
});
export const rulesSchema = z.array(ruleSchema).max(50);
// 管理员只能调整利率与上下架；规则与结构变更走迁移/种子（见阶段 3 报告）
export const productUpdateSchema = z.object({
  rateBps: z.number().int().min(0).max(2000).optional(),
  comparisonRateBps: z.number().int().min(0).max(2000).optional(),
  active: z.boolean().optional(),
});
export const calcScenarioSchema = z.object({
  loanCents: cents, propertyValueCents: cents.min(1), termYears: z.number().int().min(1).max(40),
  annualRateBps: z.number().int().min(0).max(10_000), repayment: z.enum(['PI', 'IO']).default('PI'),
});

// ---- 外部集成 ----
export const lenderSubmissionSchema = z.object({ productId: z.uuid() });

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
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
export type LenderSubmissionInput = z.infer<typeof lenderSubmissionSchema>;
export type TransitionInput = z.infer<typeof transitionSchema>;
export type ApplicationListQuery = z.infer<typeof applicationListQuerySchema>;
export type NoteCreateInput = z.infer<typeof noteCreateSchema>;
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>;
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

export const taxNumberSchema = z.object({
  taxNumber: z.string().regex(/^\d{8,9}$/, 'Tax number must be 8 or 9 digits').nullable(),
});
export type TaxNumberInput = z.infer<typeof taxNumberSchema>;
