import { expect, test } from "@playwright/test";
import { openPalette, signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("getting around", () => {
  test("the main navigation reaches every screen and marks the current one", async ({
    page,
  }) => {
    await signIn(page);
    const nav = page.getByRole("navigation", { name: "Main" });

    for (const [link, heading, path] of [
      ["Keys", "Keys", "/keys"],
      ["Metrics", "Metrics", "/metrics"],
      ["Bulk", "Bulk", "/bulk"],
      ["Maintenance", "Maintenance", "/maintenance"],
      ["API", "API", "/reference"],
      ["Cluster", "Cluster", "/"],
    ] as const) {
      await nav.getByRole("link", { name: link, exact: true }).click();
      await expect(
        page.getByRole("heading", { name: heading, level: 1 }),
      ).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(path);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(link);
    }
  });

  test("the command palette opens a key from anywhere", async ({ page }) => {
    await stub.seed([{ key: "user:0042", value: "found me" }]);
    await signIn(page);
    await page.goto("/metrics");

    const palette = await openPalette(page);

    await palette.getByRole("combobox").fill("user:0042");
    await palette.getByRole("option", { name: "Open key user:0042" }).click();

    await expect(page).toHaveURL(/\/keys\?key=user%3A0042$/);
    await expect(
      page
        .getByRole("article", { name: "Key user:0042" })
        .getByRole("tabpanel"),
    ).toHaveText("found me");
  });

  test("the command palette jumps to a screen and lists matching keys", async ({
    page,
  }) => {
    await stub.seed([
      { key: "user:0001", value: "a" },
      { key: "user:0002", value: "b" },
      { key: "other", value: "c" },
    ]);
    await signIn(page);

    await page.getByRole("button", { name: /^Go to a screen or key/ }).click();
    const palette = page.getByRole("dialog", { name: "Go to" });
    await palette.getByRole("combobox").fill("evict");
    await palette.getByRole("option", { name: "Maintenance" }).click();
    await expect(page).toHaveURL(/\/maintenance$/);

    await openPalette(page);
    await palette.getByRole("combobox").fill("user:");
    await palette
      .getByRole("option", { name: "List keys matching user:" })
      .click();
    await expect(page).toHaveURL(/\/keys\?q=user%3A$/);
    await expect(page.getByText("2 of the keys match")).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Filter keys" }),
    ).toHaveValue("user:");
  });

  test("the old addresses lead to the screens that replaced them", async ({
    page,
  }) => {
    await signIn(page);

    for (const [from, to] of [
      ["/topology", "/"],
      ["/admin", "/maintenance"],
      ["/auth-info", "/access"],
      ["/spec", "/reference"],
    ] as const) {
      await page.goto(from);
      expect(new URL(page.url()).pathname, from).toBe(to);
      await expect(page.getByRole("main")).toBeVisible();
    }
  });

  test("the theme button switches between light and dark", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    const html = page.locator("html");
    await expect(html).not.toHaveClass(/dark/);

    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await expect(html).toHaveClass(/dark/);

    await page.getByRole("button", { name: "Switch to light mode" }).click();
    await expect(html).not.toHaveClass(/dark/);
  });
});
