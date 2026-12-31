import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, openPalette, signIn, stub } from "./helpers";

// cspell:ignore Alimits

// Every screen is checked against WCAG 2.1 A and AA with axe, colour
// contrast included, in both colour schemes.

const screens: Array<{
  name: string;
  path: string;
  /** Something that is on the screen once its data has arrived. */
  ready: (page: Page) => Promise<void>;
}> = [
  {
    name: "Cluster",
    path: "/",
    ready: async (page) => {
      await expect(
        page.getByRole("main").getByText("All 5 nodes are alive"),
      ).toBeVisible();
      await page.getByLabel("Find a key on the ring").fill("greeting");
      await expect(page.getByTestId("key-needle")).toBeVisible();
    },
  },
  {
    name: "Keys",
    path: "/keys?key=config%3Alimits",
    ready: (page) =>
      expect(
        page
          .getByRole("article", { name: "Key config:limits" })
          .getByRole("tabpanel"),
      ).toBeVisible(),
  },
  {
    name: "Metrics",
    path: "/metrics",
    ready: (page) =>
      expect(page.locator('tr[data-metric="WriteAttempts"]')).toBeVisible(),
  },
  {
    name: "Bulk",
    path: "/bulk",
    ready: (page) => expect(page.getByLabel("Keys to read")).toBeVisible(),
  },
  {
    name: "Maintenance",
    path: "/maintenance",
    ready: (page) =>
      expect(
        page.getByRole("button", { name: "Run expiry pass" }),
      ).toBeVisible(),
  },
  {
    name: "Access",
    path: "/access",
    ready: (page) =>
      expect(page.locator('tr[data-scope="admin"]')).toBeVisible(),
  },
  {
    name: "API",
    path: "/reference",
    ready: async (page) => {
      await page.locator("details#putCacheItem summary").click();
      await expect(
        page.getByRole("table", { name: "PutResponse" }),
      ).toBeVisible();
    },
  },
];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`accessibility, ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test.beforeEach(async () => {
      await stub.reset();
      await stub.seed([
        { key: "config:limits", value: '{"rps":50,"burst":100}' },
        { key: "session:live", value: "x", ttlMs: 600_000 },
      ]);
    });

    test("the sign-in page", async ({ page }) => {
      await page.goto("/login");
      await expect(page.getByLabel("Cache token")).toBeVisible();
      await expectAccessible(page);
    });

    for (const screen of screens) {
      test(`the ${screen.name} screen`, async ({ page }) => {
        await signIn(page);
        await page.goto(screen.path);
        await screen.ready(page);
        await expect(page.locator("html")).toHaveClass(
          scheme === "dark" ? /dark/ : /^(?!.*dark)/,
        );
        await expectAccessible(page);
      });
    }

    test("dialogs: new key, delete key, clear cache, command palette", async ({
      page,
    }) => {
      await signIn(page);

      await page.goto("/keys?key=config%3Alimits");
      await page.getByRole("button", { name: "New key" }).click();
      await expect(page.getByRole("dialog", { name: "New key" })).toBeVisible();
      await expectAccessible(page);
      await page.keyboard.press("Escape");

      await page
        .getByRole("article", { name: "Key config:limits" })
        .getByRole("button", { name: "Delete" })
        .click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await expectAccessible(page);
      await page.keyboard.press("Escape");

      await page.goto("/maintenance");
      await page.getByRole("button", { name: "Clear the cache" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectAccessible(page);
      await page.keyboard.press("Escape");

      await openPalette(page);
      await expectAccessible(page);
    });
  });
}
