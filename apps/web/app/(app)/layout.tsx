import Link from 'next/link';
import type { ReactNode } from 'react';
import type { AuthUser } from '@mimic/shared';
import { LogoutButton } from '@/components/logout-button';
import { label } from '@/lib/labels';
import { apiGet } from '@/lib/server-api';

// 登录后的页面共用：取当前用户（未登录会在 apiGet 里被重定向到 /login）
export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await apiGet<AuthUser>('/auth/me');
  return (
    <>
      <header className="topbar">
        <Link href="/clients"><strong>mortgage-mimic</strong></Link>
        <span className="spacer" />
        <span>{me.name} <span className="badge">{label(me.role)}</span></span>
        <LogoutButton />
      </header>
      {children}
    </>
  );
}
