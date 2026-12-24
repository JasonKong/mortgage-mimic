import { expect, login, test } from './support';

test('经纪人：建客户 → 身份核验 → 申请 → 递交放款机构 → 批准 → 报表', async ({ page }) => {
  const stamp = Date.now();
  const name = `E2E ${stamp}`;
  await login(page, 'broker1@mimic.test');

  await page.getByPlaceholder('姓名').fill(name);
  await page.getByPlaceholder('邮箱').fill(`e2e-${stamp}@example.test`);
  await page.getByRole('button', { name: '添加' }).click();
  await page.getByRole('link', { name }).click();
  await page.waitForURL('**/clients/*');
  const clientId = new URL(page.url()).pathname.split('/')[2];

  await page.getByPlaceholder('8 或 9 位数字').fill('123456789');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByPlaceholder('8 或 9 位数字')).toHaveValue('');
  await page.getByRole('button', { name: '查看' }).click();
  await expect(page.getByText('123456789')).toBeVisible();

  await page.getByRole('button', { name: '发起核验' }).click();
  await expect(page.getByRole('cell', { name: '成功' })).toBeVisible({ timeout: 60_000 });

  // 录收入与申请走接口（表单本身不是这条用例的重点），与页面共用登录 cookie
  const post = async (path: string, data: object = {}) => {
    const res = await page.request.post(`/api${path}`, { data });
    expect(res.ok(), `${path} → ${res.status()} ${await res.text()}`).toBeTruthy();
    return res.json();
  };
  await post(`/clients/${clientId}/profile/incomes`, { type: 'SALARY', description: 'Salary', amountCents: 12_000_000, frequency: 'ANNUAL' });
  const app = await post(`/clients/${clientId}/applications`, {
    purpose: 'PURCHASE', propertyAddress: '9 Playwright Lane', propertyValueCents: 80_000_000, loanAmountCents: 40_000_000, termYears: 30,
  });
  await post(`/applications/${app.id}/submit`);
  await post(`/applications/${app.id}/transition`, { to: 'DOCUMENT_REVIEW' });

  await page.goto(`/clients/${clientId}/applications/${app.id}`);
  await page.getByRole('button', { name: '递交放款机构', exact: true }).click();
  await expect(page.getByRole('heading', { name: /贷款申请 已批准/ })).toBeVisible({ timeout: 60_000 });

  await page.getByRole('link', { name: '佣金' }).click();
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('预计');
  await page.getByRole('link', { name: '报表' }).click();
  await expect(page.getByRole('heading', { name: '经纪人业绩' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Brenda Broker' })).toBeVisible();
});
