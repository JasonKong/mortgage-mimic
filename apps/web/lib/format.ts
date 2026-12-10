// 利率在系统里是整数基点（619 = 6.19%），只在显示/输入时转换
export const formatRate = (bps: number) => `${(bps / 100).toFixed(2)}%`;
/** 用户输入的百分比文本 → 基点；非法返回 null */
export function percentToBps(text: string): number | null {
  const v = Number(text);
  if (!text.trim() || !Number.isFinite(v) || v < 0 || v > 100) return null;
  return Math.round(v * 100);
}
