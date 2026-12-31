import { expect, test } from "@playwright/test";
import {
  STUB_IDENTITY_A,
  STUB_READ_TOKEN,
  STUB_VALID_TOKEN,
} from "./fixtures/cache-stub";
import { DEFAULT_CLUSTER_NAME } from "./fixtures/clusters-yaml";
import { signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("Access screen", () => {
  test("shows who is signed in and every scope as granted", async ({
    page,
  }) => {
    await signIn(page);
    await page
      .getByRole("button", { name: `Account: ${STUB_IDENTITY_A}` })
      .click();
    await page.getByRole("menuitem", { name: "Access and scopes" }).click();

    await expect(
      page.getByRole("heading", { name: "Access", level: 1 }),
    ).toBeVisible();
    const main = page.getByRole("main");
    await expect(
      main.getByText(STUB_IDENTITY_A, { exact: true }),
    ).toBeVisible();
    await expect(main.getByText(DEFAULT_CLUSTER_NAME)).toBeVisible();
    await expect(main.getByText("A cache token")).toBeVisible();

    for (const scope of ["read", "write", "admin"]) {
      await expect(page.locator(`tr[data-scope="${scope}"]`)).toContainText(
        "Granted",
      );
      await expect(page.locator(`tr[data-scope="${scope}"]`)).not.toContainText(
        "Not granted",
      );
    }
    // What the cache's own API description says about authentication.
    await expect(
      main.getByText("The cache expects a bearer token."),
    ).toBeVisible();
  });

  test("marks the scopes a read-only token lacks", async ({ page }) => {
    await signIn(page, { token: STUB_READ_TOKEN });
    await page.goto("/access");

    await expect(page.locator('tr[data-scope="read"]')).toHaveAttribute(
      "data-granted",
      "true",
    );
    for (const scope of ["write", "admin"]) {
      await expect(page.locator(`tr[data-scope="${scope}"]`)).toContainText(
        "Not granted",
      );
    }
  });

  test("never sends the token to the browser", async ({ page }) => {
    const bodies: string[] = [];
    page.on("response", (response) => {
      if (new URL(response.url()).origin !== "http://localhost:3100") return;
      void response.text().then(
        (text) => bodies.push(text),
        () => {},
      );
    });

    await signIn(page);
    for (const path of ["/access", "/keys", "/metrics", "/"]) {
      await page.goto(path);
      await expect(page.getByRole("main")).toBeVisible();
      expect(await page.content(), path).not.toContain(STUB_VALID_TOKEN);
    }
    await page.waitForLoadState("networkidle").catch(() => {});

    expect(bodies.length).toBeGreaterThan(10);
    expect(bodies.filter((body) => body.includes(STUB_VALID_TOKEN))).toEqual(
      [],
    );
    const cookies = await page.context().cookies();
    expect(
      cookies.filter((cookie) => cookie.value.includes(STUB_VALID_TOKEN)),
    ).toEqual([]);
  });
});
