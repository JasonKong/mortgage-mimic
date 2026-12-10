// 枚举值 → 中文展示文案。枚举本身定义在 @mimic/shared，这里只管显示。
import { APPLICATION_STATUS_LABELS } from '@mimic/shared';

export const LABELS: Record<string, string> = {
  ...APPLICATION_STATUS_LABELS,
  // 角色
  ADMIN: '管理员', BROKER: '经纪人', CLIENT: '客户',
  // 家庭关系
  SPOUSE: '配偶', CHILD: '子女', PARENT: '父母',
  // 收入
  SALARY: '工资', SELF_EMPLOYED: '自雇', RENTAL: '租金',
  // 频率
  WEEKLY: '每周', FORTNIGHTLY: '每两周', MONTHLY: '每月', ANNUAL: '每年',
  // 资产
  PROPERTY: '房产', SAVINGS: '存款', INVESTMENTS: '投资', VEHICLE: '车辆',
  // 负债
  MORTGAGE: '房贷', CREDIT_CARD: '信用卡', PERSONAL_LOAN: '个人贷款', CAR_LOAN: '车贷', STUDENT_LOAN: '学生贷款',
  // 申请
  PURCHASE: '购房', REFINANCE: '转按揭', DRAFT: '草稿', SUBMITTED: '已提交',
  // 文档
  ID: '身份证明', PAYSLIP: '工资单', BANK_STATEMENT: '银行流水', PENDING_UPLOAD: '待上传', UPLOADED: '已上传',
  OTHER: '其他',
  // 产品
  FIXED: '固定', VARIABLE: '浮动',
};
export const label = (v: string | null | undefined) => (v ? (LABELS[v] ?? v) : '—');
