import { NextRequest, NextResponse } from 'next/server';
import { TOKEN_COOKIE, apiBase } from '@/lib/server-api';

// 登录：把凭据转给 NestJS，拿到 JWT 后写入 httpOnly cookie；响应体里只返回用户信息，不返回 token。
export async function POST(req: NextRequest) {
  const upstream = await fetch(`${apiBase()}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: await req.text(),
    cache: 'no-store',
  });
  const data = await upstream.json().catch(() => ({ message: 'Login failed' }));
  if (!upstream.ok) return NextResponse.json(data, { status: upstream.status });

  const res = NextResponse.json({ user: data.user });
  res.cookies.set(TOKEN_COOKIE, data.accessToken, {
    httpOnly: true, // JS 读不到，XSS 偷不走
    sameSite: 'lax', // 跨站请求不带 cookie，防 CSRF
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60, // 与 JWT 的 1 小时有效期一致
  });
  return res;
}
