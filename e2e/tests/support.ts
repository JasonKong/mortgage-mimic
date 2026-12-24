import { expect, test as base, type Page } from '@playwright/test';

export const PASSWORD = 'Passw0rd!demo'; // 种子数据里的开发密码

/** 任何页面抛出的脚本错误或控制台 error 都算失败（hydration 不一致就是这样漏掉过的） */
export const test = base.extend<{ consoleGuard: void }>({
  consoleGuard: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      // 浏览器对 4xx 响应自动打的日志不算应用错误
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text());
    });
    await use();
    expect(errors, '浏览器控制台不应有错误').toEqual([]);
  }, { auto: true }],
});
export { expect };

export async function login(page: Page, email: string) {
  await page.goto('/login');
  // 等 React 接管表单再填写，否则会触发浏览器原生提交
  await page.waitForLoadState('networkidle');
  await page.getByPlaceholder('邮箱').fill(email);
  await page.getByPlaceholder('密码').fill(PASSWORD);
  await page.getByRole('button', { name: '登录' }).click();
  await page.waitForURL('**/clients**');
}
