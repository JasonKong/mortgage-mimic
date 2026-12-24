import { createHmac, timingSafeEqual } from 'node:crypto';

// 回调签名：HMAC-SHA256(secret, "<时间戳>.<原始请求体>")。
// 时间戳参与签名并限制有效期，截获的旧回调无法重放；必须对「原始字节」验签，解析后再序列化会改变内容。
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export const signWebhook = (secret: string, timestamp: number, rawBody: string | Buffer): string =>
  createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');

export function verifyWebhook(
  secret: string, timestamp: string | undefined, signature: string | undefined, rawBody: Buffer,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  const ts = Number(timestamp);
  if (Math.abs(nowSeconds - ts) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(signWebhook(secret, ts, rawBody));
  const given = Buffer.from(signature);
  // timingSafeEqual 要求等长；比较耗时与内容无关，避免逐字节猜签名
  return given.length === expected.length && timingSafeEqual(given, expected);
}
