import { test } from './fixtures';
import { expectRedirectToLogin } from './helpers';

test.describe('S6.03 TTS Route Smoke Journeys', () => {
  test('generate route redirects unauthenticated users to login', async ({
    page,
    ensureSignedOut,
    gotoApp,
  }) => {
    await ensureSignedOut();
    await gotoApp('/generate');

    await expectRedirectToLogin(page, '/generate');
  });

  test('history route redirects unauthenticated users to login', async ({
    page,
    ensureSignedOut,
    gotoApp,
  }) => {
    await ensureSignedOut();
    await gotoApp('/history');

    await expectRedirectToLogin(page, '/history');
  });
});
