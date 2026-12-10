// 金额一律用「整数分」存储和传输，避免浮点误差。只在输入/展示时转换。
export const dollarsToCents = (dollars: number): number => Math.round(dollars * 100);
export const centsToDollars = (cents: number): number => cents / 100;

export function formatMoney(cents: number | null | undefined): string {
  if (cents == null) return '—';
  return '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
