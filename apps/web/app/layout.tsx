import type { ReactNode } from 'react';
import './globals.css';

export const metadata = { title: 'mortgage-mimic' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <main>{children}</main>
      </body>
    </html>
  );
}
