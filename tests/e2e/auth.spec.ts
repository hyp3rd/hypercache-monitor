import { expect, test } from "@playwright/test";
import { STUB_IDENTITY_A } from "./fixtures/cache-stub";
import { signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("signing in and out", () => {
  test("a wrong token is refused with the reason", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Cache token").fill("not-a-real-token");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "invalid token",
    );
    await expect(page).toHaveURL(/\/login$/);
    // The rejected token is not left in the field.
    await expect(page.getByLabel("Cache token")).toHaveValue("");
  });

  test("screens send a visitor without a session to the sign-in page", async ({
    page,
  }) => {
    for (const path of ["/", "/keys", "/metrics", "/maintenance"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login$/);
    }
  });

  test("a valid token lands on the Cluster screen, and signing out returns", async ({
    page,
  }) => {
    await signIn(page);
    await expect(page).toHaveURL(/\/$/);

    await page
      .getByRole("button", { name: `Account: ${STUB_IDENTITY_A}` })
      .click();
    await expect(page.getByRole("menu")).toContainText(
      "Can read, write, admin",
    );
    await page.getByRole("menuitem", { name: "Sign out" }).click();

    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/keys");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("goes to sign-in when the session ends while a screen is open", async ({
    page,
    context,
  }) => {
    await signIn(page);
    await page.goto("/maintenance");

    // The next poll of the cluster's state is refused, and that is enough.
    await context.clearCookies();

    await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 });
  });
});
