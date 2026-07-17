import { expect, type APIResponse, type Page } from '@playwright/test';

export async function expectRedirectToLogin(page: Page, expectedReturnTo: string) {
  await expect(page).toHaveURL(/\/login/);

  const url = new URL(page.url());
  expect(url.pathname).toBe('/login');
  expect(url.searchParams.get('returnTo')).toBe(expectedReturnTo);
}

export async function expectApiError(response: APIResponse, status: number, errorCode: string) {
  expect(response.status()).toBe(status);

  const json = await response.json();
  expect(json.success).toBe(false);
  expect(json.error?.code).toBe(errorCode);
}
