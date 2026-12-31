import { expect, test } from "@playwright/test";
import { STUB_READ_TOKEN } from "./fixtures/cache-stub";
import { DEFAULT_CLUSTER_NAME } from "./fixtures/clusters-yaml";
import { signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("Maintenance screen", () => {
  test("requests an expiry pass and says when", async ({ page }) => {
    await signIn(page);
    await page.getByRole("link", { name: "Maintenance" }).click();

    await page.getByRole("button", { name: "Run expiry pass" }).click();

    await expect(page.getByText("Expiry pass requested")).toBeVisible();
    await expect(page.getByText(/^Requested at \d\d:\d\d:\d\d$/)).toBeVisible();
    expect(await stub.calls()).toEqual(["trigger-expiration"]);
  });

  test("requests an eviction pass", async ({ page }) => {
    await signIn(page);
    await page.goto("/maintenance");

    await page.getByRole("button", { name: "Run eviction pass" }).click();

    await expect(page.getByText("Eviction pass requested")).toBeVisible();
    expect(await stub.calls()).toEqual(["evict"]);
  });

  test("clears the cache only after the cluster's name is typed", async ({
    page,
  }) => {
    await stub.seed([
      { key: "a", value: "1" },
      { key: "b", value: "2" },
    ]);
    await signIn(page);
    await page.goto("/maintenance");

    await page.getByRole("button", { name: "Clear the cache" }).click();
    const dialog = page.getByRole("dialog", {
      name: `Clear ${DEFAULT_CLUSTER_NAME}?`,
    });
    await expect(dialog).toContainText(
      "This deletes all 2 keys on every node.",
    );

    const confirm = dialog.getByRole("button", { name: "Clear the cache" });
    await expect(confirm).toBeDisabled();
    await dialog.getByRole("textbox").fill("default cluster");
    await expect(confirm).toBeDisabled();
    await dialog.getByRole("textbox").fill(DEFAULT_CLUSTER_NAME);
    await confirm.click();

    await expect(page.getByText("The cache is empty")).toBeVisible();
    expect(await stub.calls()).toEqual(["clear"]);
    expect(await stub.has("a")).toBe(false);
  });

  test("backing out of the clear dialog changes nothing", async ({ page }) => {
    await stub.seed([{ key: "a", value: "1" }]);
    await signIn(page);
    await page.goto("/maintenance");

    await page.getByRole("button", { name: "Clear the cache" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Keep the keys" })
      .click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await stub.calls()).toEqual([]);
    expect(await stub.has("a")).toBe(true);
  });

  test("is switched off for a token without the admin scope", async ({
    page,
  }) => {
    await signIn(page, { token: STUB_READ_TOKEN });
    await page.goto("/maintenance");

    await expect(
      page.getByText("These operations need the admin scope"),
    ).toBeVisible();
    for (const name of [
      "Run expiry pass",
      "Run eviction pass",
      "Clear the cache",
    ]) {
      await expect(page.getByRole("button", { name })).toBeDisabled();
    }

    // The server refuses as well, whatever the page shows.
    const response = await page.request.post(
      "/api/clusters/default/mgmt/control/clear",
      { headers: { "sec-fetch-site": "same-origin" } },
    );
    expect(response.status()).toBe(403);
    expect(await stub.calls()).toEqual([]);
  });
});
