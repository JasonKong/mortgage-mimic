import { expect, login, test } from './support';

test('未登录访问会被带到登录页', async ({ page }) => {
  await page.goto('/clients');
  await page.waitForURL('**/login**');
});

test('客户角色看不到经纪人功能', async ({ page }) => {
  await login(page, 'sam@mimic.test');
  await expect(page.getByRole('heading', { name: 'Sam Client' })).toBeVisible();
  for (const name of ['看板', '佣金', '报表']) await expect(page.getByRole('link', { name })).toHaveCount(0);
});

test('另一家经纪公司看不到、也打不开本公司的客户', async ({ page, browser }) => {
  await login(page, 'broker1@mimic.test');
  const href = await page.getByRole('link', { name: 'Alice Anderson' }).getAttribute('href');

  const other = await (await browser.newContext()).newPage();
  await login(other, 'admin@rival.test');
  await expect(other.getByRole('link', { name: 'Carol Rival' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Alice Anderson' })).toHaveCount(0);
  expect((await other.request.get(`/api${href}`)).status()).toBe(404);
  await other.goto(href!);
  await expect(other.getByText('Alice Anderson')).toHaveCount(0);
  await other.context().close();
});
