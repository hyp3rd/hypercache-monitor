import { expect, test } from "@playwright/test";
import { STUB_IDENTITY_A } from "./fixtures/cache-stub";
import { stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("single sign-on", () => {
  test("the sign-in page offers the identity provider beside the token form", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(
      page.getByRole("button", { name: "Sign in with Test IdP" }),
    ).toBeVisible();
    await expect(page.getByLabel("Cache token")).toBeVisible();
  });

  test("the redirect through the identity provider ends on the Cluster screen", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Sign in with Test IdP" }).click();

    await expect(
      page.getByRole("heading", { name: "Cluster", level: 1 }),
    ).toBeVisible({ timeout: 15_000 });
    expect(new URL(page.url()).pathname).toBe("/");
    // The identity is what the cache says about the token it was handed.
    await expect(
      page
        .getByRole("banner")
        .getByRole("button", { name: `Account: ${STUB_IDENTITY_A}` }),
    ).toBeVisible();

    await page.goto("/access");
    await expect(page.getByText("Single sign-on")).toBeVisible();
  });

  test("signing out ends the identity provider's session as well", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Sign in with Test IdP" }).click();
    await expect(
      page.getByRole("heading", { name: "Cluster", level: 1 }),
    ).toBeVisible({ timeout: 15_000 });

    const response = await page.request.post("/api/auth/logout");
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, mode: "all" });

    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });
});
