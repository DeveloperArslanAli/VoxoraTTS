import { test } from './fixtures';
import { expectRedirectToLogin } from './helpers';

test.describe('S6.03 Subscription Route Smoke Journeys', () => {
  test('plans route redirects unauthenticated users to login', async ({
    page,
    ensureSignedOut,
    gotoApp,
  }) => {
    await ensureSignedOut();
    await gotoApp('/plans');

    await expectRedirectToLogin(page, '/plans');
  });

  test('tokens route redirects unauthenticated users to login', async ({
    page,
    ensureSignedOut,
    gotoApp,
  }) => {
    await ensureSignedOut();
    await gotoApp('/tokens');

    await expectRedirectToLogin(page, '/tokens');
  });
});
