import type { ApplicationStatus } from './enums';

// 贷款申请状态机：只列出「允许的」流转，其余一律拒绝。
//
//   DRAFT ─▶ SUBMITTED ─▶ DOCUMENT_REVIEW ─▶ SUBMITTED_TO_LENDER ─▶ CONDITIONALLY_APPROVED ─▶ APPROVED ─▶ SETTLED
//                 │             │  ▲(要求补材料)        │                       │                │
//                 └─────────────┴──┴───────────────────┴───────────────────────┴────────────────┴──▶ DECLINED
//
// DECLINED 与 SETTLED 是终态，不能再流转。
export const TRANSITIONS: Readonly<Record<ApplicationStatus, readonly ApplicationStatus[]>> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['DOCUMENT_REVIEW', 'DECLINED'],
  DOCUMENT_REVIEW: ['SUBMITTED_TO_LENDER', 'SUBMITTED', 'DECLINED'],
  SUBMITTED_TO_LENDER: ['CONDITIONALLY_APPROVED', 'APPROVED', 'DECLINED'],
  CONDITIONALLY_APPROVED: ['APPROVED', 'DECLINED'],
  APPROVED: ['SETTLED', 'DECLINED'],
  DECLINED: [],
  SETTLED: [],
};

export const canTransition = (from: ApplicationStatus, to: ApplicationStatus): boolean =>
  TRANSITIONS[from].includes(to);

export const isTerminal = (status: ApplicationStatus): boolean => TRANSITIONS[status].length === 0;

/**
 * 经纪人可以手动触发的下一步。DRAFT → SUBMITTED 不在其中：
 * 它必须走「提交」接口，因为提交时要校验申请内容是否完整。
 */
export const manualTransitions = (from: ApplicationStatus): readonly ApplicationStatus[] =>
  from === 'DRAFT' ? [] : TRANSITIONS[from];
