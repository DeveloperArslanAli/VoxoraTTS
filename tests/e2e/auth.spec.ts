import { test, expect } from './fixtures';
import { expectRedirectToLogin } from './helpers';

test.describe('S6.03 Auth Smoke Journeys', () => {
  test('landing page renders and routes to login from Get Started', async ({
    page,
    ensureSignedOut,
    gotoApp,
  }) => {
    await ensureSignedOut();
    await gotoApp('/');

    await expect(page.getByRole('heading', { name: /voxora/i })).toBeVisible();

    await page.getByRole('link', { name: /get started/i }).click();

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: /sign in with google/i })).toBeVisible();
  });

  test('dashboard route redirects unauthenticated users to login with returnTo', async ({
    page,
    ensureSignedOut,
    gotoApp,
  }) => {
    await ensureSignedOut();
    await gotoApp('/dashboard');

    await expectRedirectToLogin(page, '/dashboard');
  });
});
