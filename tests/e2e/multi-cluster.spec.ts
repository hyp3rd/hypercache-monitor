import { expect, test } from "@playwright/test";
import {
  STUB_IDENTITY_A,
  STUB_IDENTITY_B,
  STUB_VALID_TOKEN,
} from "./fixtures/cache-stub";
import {
  DEFAULT_CLUSTER_NAME,
  SECONDARY_CLUSTER_NAME,
} from "./fixtures/clusters-yaml";
import { openPalette, signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("several clusters", () => {
  test("switching to a cluster asks for its token once, then goes back and forth", async ({
    page,
  }) => {
    await signIn(page);
    const banner = page.getByRole("banner");
    await expect(
      banner.getByRole("button", { name: `Account: ${STUB_IDENTITY_A}` }),
    ).toBeVisible();

    // No session for the second cluster yet: the picker sends us to sign in
    // with that cluster preselected.
    await banner
      .getByRole("button", {
        name: `Cluster: ${DEFAULT_CLUSTER_NAME}. Switch cluster`,
      })
      .click();
    await page.getByRole("menuitem", { name: SECONDARY_CLUSTER_NAME }).click();

    await expect(page).toHaveURL(/\/login\?cluster=secondary$/);
    await expect(page.getByLabel("Cluster")).toHaveValue("secondary");

    await page.getByLabel("Cache token").fill(STUB_VALID_TOKEN);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      banner.getByRole("button", { name: `Account: ${STUB_IDENTITY_B}` }),
    ).toBeVisible();

    // Both sessions exist now: switching back needs no token.
    await banner
      .getByRole("button", {
        name: `Cluster: ${SECONDARY_CLUSTER_NAME}. Switch cluster`,
      })
      .click();
    await page.getByRole("menuitem", { name: DEFAULT_CLUSTER_NAME }).click();
    await expect(
      banner.getByRole("button", { name: `Account: ${STUB_IDENTITY_A}` }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/");

    // The menu stays open while it switches; close it to reach the rest.
    await page.keyboard.press("Escape");
    await banner
      .getByRole("button", { name: `Account: ${STUB_IDENTITY_A}` })
      .click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Signing out ends the sessions of both clusters.
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("each cluster shows its own data", async ({ page }) => {
    await stub.seed([{ key: "only-on-default", value: "x" }]);
    await signIn(page);
    await page.goto("/keys");
    await expect(page.getByText("1 key", { exact: true })).toBeVisible();

    await signIn(page, { cluster: "secondary" });
    await page.goto("/keys");
    await expect(page.getByText("The cache is empty")).toBeVisible();
  });

  test("the command palette switches cluster too", async ({ page }) => {
    await signIn(page);
    await signIn(page, { cluster: "secondary" });
    const banner = page.getByRole("banner");
    await expect(
      banner.getByRole("button", { name: `Account: ${STUB_IDENTITY_B}` }),
    ).toBeVisible();

    const palette = await openPalette(page);
    await palette.getByRole("combobox").fill("default");
    await palette
      .getByRole("option", { name: new RegExp(DEFAULT_CLUSTER_NAME) })
      .click();

    await expect(
      banner.getByRole("button", { name: `Account: ${STUB_IDENTITY_A}` }),
    ).toBeVisible();
  });

  test("a tab left on one cluster does not act on another after the session moves", async ({
    page,
    context,
  }) => {
    await signIn(page, { cluster: "secondary" });
    await signIn(page);
    await page.goto("/maintenance");
    const banner = page.getByRole("banner");
    await expect(
      banner.getByRole("button", {
        name: `Cluster: ${DEFAULT_CLUSTER_NAME}. Switch cluster`,
      }),
    ).toBeVisible();

    // A second tab moves the session to the other cluster.
    const other = await context.newPage();
    const switched = await other.request.post("/api/auth/switch-cluster", {
      data: { clusterId: "secondary" },
      headers: { "sec-fetch-site": "same-origin" },
    });
    expect(switched.status()).toBe(200);
    await other.close();

    // The first tab still shows the first cluster. Its request is refused
    // and the tab moves on to the cluster the session is on.
    await page.getByRole("button", { name: "Run expiry pass" }).click();
    await expect(
      banner.getByRole("button", {
        name: `Cluster: ${SECONDARY_CLUSTER_NAME}. Switch cluster`,
      }),
    ).toBeVisible();
    expect(await stub.calls()).toEqual([]);
  });
});
