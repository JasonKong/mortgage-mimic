// 产品准入规则引擎：规则是「数据」（存在数据库里），引擎是一个小解释器。
// 新增/调整规则不用改代码、不用发版；每条规则自带不合格时展示给用户的原因。
export type Operator = 'lte' | 'gte' | 'lt' | 'gt' | 'eq' | 'in' | 'notIn';
export type Scalar = number | string | boolean;
export interface Rule {
  field: string;
  op: Operator;
  value: Scalar | Scalar[];
  /** 不满足时展示的原因 */
  message: string;
}
export type Scenario = Record<string, Scalar | undefined>;
export interface RuleFailure { field: string; message: string }
export interface RuleResult { eligible: boolean; failures: RuleFailure[] }

function holds(actual: Scalar, rule: Rule): boolean {
  const { op, value } = rule;
  switch (op) {
    case 'in': return Array.isArray(value) && value.includes(actual);
    case 'notIn': return Array.isArray(value) && !value.includes(actual);
    case 'eq': return actual === value;
    default: {
      // 大小比较只对数字有意义；类型不对 → 不满足
      if (typeof actual !== 'number' || typeof value !== 'number') return false;
      if (op === 'lte') return actual <= value;
      if (op === 'gte') return actual >= value;
      if (op === 'lt') return actual < value;
      return actual > value;
    }
  }
}

/**
 * 逐条检查。**失败即关闭（fail closed）**：场景里缺少规则需要的字段时，
 * 视为不合格并给出原因，而不是悄悄放行——误判「合格」比误判「不合格」代价大得多。
 * 返回所有不满足的规则，而不是遇到第一条就停，这样界面能一次性告诉经纪人全部原因。
 */
export function evaluateRules(scenario: Scenario, rules: Rule[]): RuleResult {
  const failures: RuleFailure[] = [];
  for (const rule of rules) {
    const actual = scenario[rule.field];
    if (actual === undefined) failures.push({ field: rule.field, message: `${rule.message}（缺少数据：${rule.field}）` });
    else if (!holds(actual, rule)) failures.push({ field: rule.field, message: rule.message });
  }
  return { eligible: failures.length === 0, failures };
}
