import { expect, test } from '@playwright/test';

test('Appwrite production site renders its application shell and resend-verification action', async ({ page }) => {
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

  // A fresh browser context is signed out. The normal sign-in screen must expose
  // the resend action after the app has completed its initial loading/animation.
  await expect(
    page.getByRole('button', { name: 'Resend verification email', exact: true }),
    'Signed-out users should be able to find the resend-verification action',
  ).toBeVisible({ timeout: 45_000 });

  await expect(page).toHaveTitle(/.+/);
  expect(uncaughtPageErrors, 'The page should not throw uncaught JavaScript errors').toEqual([]);
});
