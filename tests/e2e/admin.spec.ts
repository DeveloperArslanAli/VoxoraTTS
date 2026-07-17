import { test } from './fixtures';
import { expectApiError, expectRedirectToLogin } from './helpers';

test.describe('S6.03 Admin Guard Smoke Journeys', () => {
  test('admin dashboard route redirects unauthenticated users to login', async ({
    page,
    ensureSignedOut,
    gotoApp,
  }) => {
    await ensureSignedOut();
    await gotoApp('/admin');

    await expectRedirectToLogin(page, '/admin');
  });

  test('admin API responds with unauthorized for unauthenticated access', async ({
    page,
    ensureSignedOut,
  }) => {
    await ensureSignedOut();

    const response = await page.request.get('/api/admin/users');
    await expectApiError(response, 401, 'UNAUTHORIZED');
  });
});
