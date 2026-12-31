import { expect, test } from "@playwright/test";
import { signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("API screen", () => {
  test("lists the operations of the cache's API by tag", async ({ page }) => {
    await signIn(page);
    await page.getByRole("link", { name: "API", exact: true }).click();

    await expect(page).toHaveURL(/\/reference$/);
    await expect(
      page.getByRole("heading", { name: "API", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText("HyperCache HTTP API, version 0.0.0-stub"),
    ).toBeVisible();
    // Only the first paragraph of the description is shown.
    await expect(page.getByText("This second paragraph")).toHaveCount(0);

    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "Cache",
      "Meta",
    ]);
    const cache = page.getByRole("region", { name: "Cache" });
    await expect(cache.locator("details")).toHaveCount(2);
    const first = cache.locator("summary").first();
    await expect(first).toContainText("GET");
    await expect(first).toContainText("/v1/cache/{key}");
    await expect(first).toContainText("Retrieve a value.");
  });

  test("opens an operation to its parameters, body and responses", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/reference");

    const put = page.locator("details#putCacheItem");
    await put.locator("summary").click();

    const parameters = put.getByRole("table", {
      name: "Parameters of PUT /v1/cache/{key}",
    });
    // `key` comes from the path item through a reference, `ttl` from the
    // operation.
    await expect(parameters.getByRole("row", { name: /^key/ })).toContainText(
      "string, in path, required",
    );
    await expect(parameters.getByRole("row", { name: /^ttl/ })).toContainText(
      "Time to live as a Go duration.",
    );

    await expect(put.getByText("Raw value bytes. Required.")).toBeVisible();
    await expect(put.getByText("application/octet-stream")).toBeVisible();

    const fields = put.getByRole("table", { name: "PutResponse" });
    await expect(fields.getByRole("row", { name: /^bytes/ })).toContainText(
      "Size of the stored value.",
    );
    await expect(put.locator("pre")).toContainText('"key": "greeting"');
  });

  test("narrows the list with the filter", async ({ page }) => {
    await signIn(page);
    await page.goto("/reference");
    await expect(page.locator("details")).toHaveCount(3);

    const filter = page.getByRole("textbox", { name: "Filter operations" });
    await filter.fill("healthz");
    await expect(page.locator("details")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Meta"]);

    await filter.fill("put");
    await expect(page.locator("details")).toHaveCount(1);
    await expect(page.locator("details")).toHaveAttribute("id", "putCacheItem");

    await filter.fill("no such thing");
    await expect(page.getByText("No operation matches")).toBeVisible();
  });

  test("offers the description file through the app's own route", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/reference");

    const link = page.getByRole("link", { name: "Download openapi.yaml" });
    await expect(link).toHaveAttribute(
      "href",
      "/api/clusters/default/api/v1/openapi.yaml",
    );
    const response = await page.request.get((await link.getAttribute("href"))!);
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain("openapi: 3.1.0");
  });
});
