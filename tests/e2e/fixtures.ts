import { expect, test as base } from '@playwright/test';

type E2EFixtures = {
  ensureSignedOut: () => Promise<void>;
  gotoApp: (path: string) => Promise<void>;
  assertPath: (path: string) => Promise<void>;
};

export const test = base.extend<E2EFixtures>({
  ensureSignedOut: async ({ context }, runFixture) => {
    await runFixture(async () => {
      await context.clearCookies();
    });
  },

  gotoApp: async ({ page }, runFixture) => {
    await runFixture(async (path: string) => {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
    });
  },

  assertPath: async ({ page }, runFixture) => {
    await runFixture(async (path: string) => {
      const escapedPath = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      await expect(page).toHaveURL(new RegExp(`${escapedPath}(?:[/?#].*)?$`));
    });
  },
});

export { expect };
