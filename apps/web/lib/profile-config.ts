import {
  ASSET_TYPES, FREQUENCIES, INCOME_TYPES, LIABILITY_TYPES, RELATIONSHIPS,
  assetSchema, householdMemberSchema, incomeSchema, liabilitySchema,
} from '@mimic/shared';
import type { ZodType } from 'zod';

export type ProfileKind = 'household' | 'incomes' | 'assets' | 'liabilities';

export interface Field {
  key: string;
  label: string;
  input: 'text' | 'select' | 'money' | 'date' | 'checkbox';
  options?: readonly string[];
  optional?: boolean;
}

// 一张配置表驱动「表格展示 + 新增表单 + 前端校验」，与后端 ProfileService 的思路一致。
export const PROFILE_CONFIG: Record<ProfileKind, { title: string; schema: ZodType; fields: Field[] }> = {
  household: {
    title: '家庭成员',
    schema: householdMemberSchema,
    fields: [
      { key: 'name', label: '姓名', input: 'text' },
      { key: 'relationship', label: '关系', input: 'select', options: RELATIONSHIPS },
      { key: 'dateOfBirth', label: '出生日期', input: 'date', optional: true },
      { key: 'isDependant', label: '受抚养', input: 'checkbox' },
    ],
  },
  incomes: {
    title: '收入',
    schema: incomeSchema,
    fields: [
      { key: 'type', label: '类型', input: 'select', options: INCOME_TYPES },
      { key: 'description', label: '说明', input: 'text' },
      { key: 'amountCents', label: '金额', input: 'money' },
      { key: 'frequency', label: '频率', input: 'select', options: FREQUENCIES },
    ],
  },
  assets: {
    title: '资产',
    schema: assetSchema,
    fields: [
      { key: 'type', label: '类型', input: 'select', options: ASSET_TYPES },
      { key: 'description', label: '说明', input: 'text' },
      { key: 'valueCents', label: '价值', input: 'money' },
    ],
  },
  liabilities: {
    title: '负债',
    schema: liabilitySchema,
    fields: [
      { key: 'type', label: '类型', input: 'select', options: LIABILITY_TYPES },
      { key: 'description', label: '说明', input: 'text' },
      { key: 'balanceCents', label: '余额', input: 'money' },
      { key: 'limitCents', label: '额度', input: 'money', optional: true },
      { key: 'monthlyRepaymentCents', label: '月供', input: 'money' },
    ],
  },
};
