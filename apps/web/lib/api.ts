// 浏览器端的 API 调用：全部走同源的 /api/*（Next.js 代理会从 httpOnly cookie 取出 JWT 转发给 NestJS）。
// 浏览器永远拿不到 token，也不需要 CORS。

/** 把后端的错误响应转成可读文案（zod 校验失败时 message 是数组） */
export async function toErrorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return Array.isArray(body.message) ? body.message.join('；') : (body.message ?? res.statusText);
  } catch {
    return res.statusText;
  }
}

type Result<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

/** 调用 /api/<path>。成功返回 data，失败返回可直接展示的错误文案；401 时跳回登录页。 */
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<Result<T>> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && typeof window !== 'undefined') window.location.href = '/login';
  if (!res.ok) return { ok: false, status: res.status, error: await toErrorMessage(res) };
  const data = res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  return { ok: true, data };
}
