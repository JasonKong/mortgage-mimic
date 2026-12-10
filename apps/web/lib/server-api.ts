// 仅在服务器端使用（Server Component / Route Handler）：带上 cookie 里的 JWT 直接访问 NestJS。
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';

export const TOKEN_COOKIE = 'mimic_token';
export const apiBase = () => process.env.API_URL ?? 'http://localhost:3001';

export async function getToken(): Promise<string | undefined> {
  return (await cookies()).get(TOKEN_COOKIE)?.value;
}

/** GET 并解析 JSON。未登录/过期 → 跳登录页；404 → Next 的 404 页。 */
export async function apiGet<T>(path: string): Promise<T> {
  const token = await getToken();
  if (!token) redirect('/login');
  const res = await fetch(`${apiBase()}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (res.status === 401) redirect('/login');
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`API ${path} failed: ${res.status}`);
  return (await res.json()) as T;
}

/** 和 apiGet 一样，但把 4xx 交给调用方处理（如 422「信息不全」），而不是抛错。401/404 仍按全局规则处理。 */
export async function apiTry<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string }> {
  const token = await getToken();
  if (!token) redirect('/login');
  const res = await fetch(`${apiBase()}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (res.status === 401) redirect('/login');
  if (res.status === 404) notFound();
  if (res.status >= 500) throw new Error(`API ${path} failed: ${res.status}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return { ok: false, status: res.status, message: Array.isArray(body.message) ? body.message.join('；') : (body.message ?? res.statusText) };
  }
  return { ok: true, data: (await res.json()) as T };
}
