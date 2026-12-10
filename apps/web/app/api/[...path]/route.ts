import { NextRequest } from 'next/server';
import { TOKEN_COOKIE, apiBase } from '@/lib/server-api';

// 通用代理：浏览器 → /api/<path> → (加上 Authorization) → NestJS /<path>
// /api/auth/login 与 /api/auth/logout 有各自专门的路由，优先级高于本文件。
async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const target = path.join('/');

  // 注册没有对应界面，且响应里带 token，不允许经代理暴露给浏览器
  if (target.startsWith('auth/login') || target.startsWith('auth/register') || target.startsWith('auth/accept-invite')) {
    return Response.json({ message: 'Not found' }, { status: 404 });
  }
  const token = req.cookies.get(TOKEN_COOKIE)?.value;
  if (!token) return Response.json({ message: 'Not authenticated' }, { status: 401 });

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const upstream = await fetch(`${apiBase()}/${target}${req.nextUrl.search}`, {
    method: req.method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(hasBody ? { 'content-type': 'application/json' } : {}),
    },
    body: hasBody ? await req.text() : undefined,
    cache: 'no-store',
  });
  return new Response(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  });
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT, proxy as DELETE };
