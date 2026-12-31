import { expect, test } from "@playwright/test";
import { signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("Metrics screen", () => {
  test("draws a chart for each group of rates", async ({ page }) => {
    await signIn(page);
    await page.goto("/metrics");

    for (const title of [
      "Requests forwarded",
      "Writes",
      "Repair",
      "Hinted handoff",
      "Heartbeats",
      "Rebalancing",
      "Eviction",
    ]) {
      await expect(
        page.getByRole("group", { name: new RegExp(`^${title}\\.`) }),
      ).toBeVisible();
    }

    // 1812 acknowledgements for 604 writes in the stub: three copies each.
    await expect(page.getByText("3.00")).toBeVisible();
  });

  test("keeps counters at zero out of the way until asked", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/metrics");

    const row = (name: string) => page.locator(`tr[data-metric="${name}"]`);
    await expect(row("WriteAttempts")).toContainText("Writes coordinated");
    await expect(row("WriteQuorumFailures")).toHaveCount(0);
    await expect(page.getByText(/^\d+ at zero not shown$/)).toBeVisible();

    await page.getByRole("switch", { name: "Show metrics at zero" }).click();
    await expect(row("WriteQuorumFailures")).toContainText("Quorum failures");
    await expect(page.getByText(/at zero not shown/)).toHaveCount(0);
  });

  test("finds a counter at zero through the filter", async ({ page }) => {
    await signIn(page);
    await page.goto("/metrics");
    await expect(page.locator('tr[data-metric="WriteAttempts"]')).toBeVisible();

    await page.getByRole("textbox", { name: "Filter metrics" }).fill("quorum");

    const rows = page.locator("tr[data-metric]");
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Quorum failures");

    await page.getByRole("textbox", { name: "Filter metrics" }).fill("zzzz");
    await expect(page.getByText("No metric matches")).toBeVisible();
  });

  test("shows the rate of a counter once two samples are in", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/metrics");

    // The stub adds 80 writes between two samples taken five seconds apart.
    await expect(page.locator('tr[data-metric="WriteAttempts"]')).toContainText(
      /1[5-7]\/s/,
      { timeout: 15_000 },
    );
  });

  test("names the metrics an older cache does not report", async ({ page }) => {
    await stub.omitMetrics(["Evictions", "RebalanceScans"]);
    await signIn(page);
    await page.goto("/metrics");

    await expect(
      page.getByText("This cache does not report 2 metrics this monitor knows"),
    ).toBeVisible();
    await expect(page.locator('tr[data-metric="Evictions"]')).toContainText(
      "Not reported",
    );
    await expect(
      page.locator('tr[data-metric="RebalanceScans"]'),
    ).toContainText("Not reported");
    // The rest of the screen is unaffected.
    await expect(page.locator('tr[data-metric="WriteAttempts"]')).toBeVisible();
  });

  test("shows the reason when the management listener answers in plain text", async ({
    page,
  }) => {
    await signIn(page);
    // What a proxy in front of the cache, or the cache itself, may send:
    // an error that is neither JSON nor carries a code.
    await page.route("**/mgmt/dist/metrics", (route) =>
      route.fulfill({
        status: 503,
        contentType: "text/plain",
        body: "Service Unavailable\n",
      }),
    );
    await page.goto("/metrics");

    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("The metrics could not be read", {
      timeout: 15_000,
    });
    await expect(alert).toContainText("Service Unavailable");
  });

  test("lists what the cache records about its background work", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/metrics");

    const table = page.getByRole("table", {
      name: "Statistics the cache records",
    });
    await expect(
      table.getByRole("row", { name: /expiration_loop_duration/ }),
    ).toContainText("256 µs");
    await expect(table.getByRole("row", { name: /^item_count/ })).toContainText(
      "185",
    );
  });
});
