import Link from 'next/link';
import type { ReactNode } from 'react';
import type { AuthUser } from '@mimic/shared';
import { LogoutButton } from '@/components/logout-button';
import { NotificationBell } from '@/components/notification-bell';
import { label } from '@/lib/labels';
import { apiGet } from '@/lib/server-api';

// 登录后的页面共用：取当前用户（未登录会在 apiGet 里被重定向到 /login）
export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await apiGet<AuthUser>('/auth/me');
  const staff = me.role !== 'CLIENT';
  return (
    <>
      <header className="topbar">
        <Link href="/clients"><strong>mortgage-mimic</strong></Link>
        {staff && <Link href="/clients">客户</Link>}
        {staff && <Link href="/board">看板</Link>}
        {staff && <Link href="/tasks">待办</Link>}
        {staff && <Link href="/products">产品</Link>}
        {staff && <Link href="/calculator">计算器</Link>}
        {staff && <Link href="/commissions">佣金</Link>}
        {staff && <Link href="/reports">报表</Link>}
        <span className="spacer" />
        <NotificationBell />
        <span>{me.name} <span className="badge">{label(me.role)}</span></span>
        <LogoutButton />
      </header>
      {children}
    </>
  );
}
