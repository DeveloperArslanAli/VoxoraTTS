import { test } from './fixtures';
import { expectApiError, expectRedirectToLogin } from './helpers';

test.describe('S6.03 TTS-Only Guard Journeys', () => {
  test('disabled voice route falls back to login with generate returnTo', async ({
    page,
    ensureSignedOut,
    gotoApp,
  }) => {
    await ensureSignedOut();
    await gotoApp('/voices/library');

    await expectRedirectToLogin(page, '/generate');
  });

  test('disabled voice API returns FEATURE_DISABLED', async ({ page, ensureSignedOut }) => {
    await ensureSignedOut();

    const response = await page.request.get('/api/voices/library');
    await expectApiError(response, 410, 'FEATURE_DISABLED');
  });
});
