import { NextResponse } from 'next/server';
import { TOKEN_COOKIE } from '@/lib/server-api';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(TOKEN_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
}
