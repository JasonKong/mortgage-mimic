import Decimal from 'decimal.js';

// 独立的 Decimal 构造器（clone），不去改全局配置。
// 40 位精度远超金融计算需要；舍入统一为「四舍五入（0.5 进位）」。
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;

/** 金额的唯一舍入点：Decimal（单位：分）→ 整数分 */
export const toCents = (v: Dec): number => v.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

export function assertCents(name: string, v: number): void {
  if (!Number.isSafeInteger(v) || v < 0) throw new RangeError(`${name} must be a non-negative integer number of cents (got ${v})`);
}
export function assertBps(name: string, v: number): void {
  if (!Number.isInteger(v) || v < 0 || v > 10_000) throw new RangeError(`${name} must be an integer in basis points 0..10000 (got ${v})`);
}
