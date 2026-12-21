import { expect, test } from '@playwright/test';

test('Appwrite production site renders its application shell on desktop and mobile', async ({ page }) => {
  const uncaughtPageErrors: string[] = [];
  page.on('pageerror', error => uncaughtPageErrors.push(error.message));

  const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(response, 'Production URL should return a document').not.toBeNull();
  expect(response!.ok(), 'Production document should return a successful HTTP status').toBeTruthy();

  const root = page.locator('#root');
  await expect(root).toBeVisible();
  await expect.poll(async () => (await root.innerText()).trim().length, {
    message: 'The React application should render visible content, not an empty root',
    timeout: 20_000,
  }).toBeGreaterThan(0);

  await expect(page).toHaveTitle(/.+/);
  expect(uncaughtPageErrors, 'The page should not throw uncaught JavaScript errors').toEqual([]);
});
