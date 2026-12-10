import { NextRequest, NextResponse } from 'next/server';
import { TOKEN_COOKIE, apiBase } from '@/lib/server-api';

// 接受邀请：和登录一样，JWT 只写进 httpOnly cookie，不返回给浏览器
export async function POST(req: NextRequest) {
  const upstream = await fetch(`${apiBase()}/auth/accept-invite`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: await req.text(),
    cache: 'no-store',
  });
  const data = await upstream.json().catch(() => ({ message: 'Failed' }));
  if (!upstream.ok) return NextResponse.json(data, { status: upstream.status });
  const res = NextResponse.json({ user: data.user });
  res.cookies.set(TOKEN_COOKIE, data.accessToken, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60,
  });
  return res;
}
