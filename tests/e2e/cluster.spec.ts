import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_MEMBERS, type StubMember } from "./fixtures/cache-stub";
import { signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

// The headline is also in the top bar's status link, for screen readers;
// this is the one on the screen itself.
const headline = (page: Page, text: string) =>
  page.getByRole("main").getByText(text, { exact: true });

function membersWith(states: Record<string, string>): StubMember[] {
  return DEFAULT_MEMBERS.map((member) => ({
    ...member,
    State: states[member.ID] ?? member.State,
  }));
}

test.describe("Cluster screen", () => {
  test("sums up a healthy cluster", async ({ page }) => {
    await signIn(page);

    await expect(headline(page, "All 5 nodes are alive")).toBeVisible();
    await expect(
      page.getByRole("banner").getByRole("link", { name: /5\/5 nodes alive/ }),
    ).toBeVisible();

    // The stub lists members out of order; the table sorts them.
    const rows = page.getByRole("table", { name: "Nodes" }).locator("tbody tr");
    await expect(rows).toHaveCount(5);
    await expect(rows.locator("td").first()).toHaveText("node-1");
    for (const index of [0, 1, 2, 3, 4]) {
      await expect(rows.nth(index)).toContainText(`node-${index + 1}`);
      await expect(rows.nth(index)).toContainText("Alive");
      // Forty evenly spread vnodes with three copies of each key.
      await expect(rows.nth(index)).toContainText("20% primary, 60% held");
    }

    await expect(page.getByText("2 of 3 copies")).toBeVisible();
  });

  test("draws one ring track per node", async ({ page }) => {
    await signIn(page);

    const ring = page.getByRole("img", { name: /Hash ring of 5 nodes/ });
    await expect(ring).toBeVisible();
    await expect(ring.locator("g[data-node]")).toHaveCount(5);
    for (const id of ["node-1", "node-2", "node-3", "node-4", "node-5"]) {
      await expect(ring.locator(`g[data-node="${id}"]`)).toHaveCount(1);
    }
    await expect(page.getByTestId("key-needle")).toHaveCount(0);
  });

  test("shows where a key belongs on the ring", async ({ page }) => {
    await signIn(page);

    // xxhash64("greeting") is e7c5ca42cd4bed7f, 90.5% of the way round:
    // past the 36th of the stub's 40 vnodes, so it belongs to the 37th
    // (node-2) and the next two nodes.
    await page.getByLabel("Find a key on the ring").fill("greeting");

    await expect(
      page.getByText("Held by node-2 (primary), node-3, node-4."),
    ).toBeVisible();
    await expect(page.getByTestId("key-needle")).toBeVisible();
    await expect(page.getByTestId("key-needle").locator("circle")).toHaveCount(
      3,
    );

    await page.getByRole("link", { name: "Open key" }).click();
    await expect(page).toHaveURL(/\/keys\?key=greeting$/);
  });

  test("follows a member that turns suspect, without a reload", async ({
    page,
  }) => {
    await signIn(page);
    await expect(headline(page, "All 5 nodes are alive")).toBeVisible();

    // With polling cut off, only the event stream can bring the change.
    await page.route("**/mgmt/cluster/members", (route) => route.abort());
    await stub.setMembers(membersWith({ "node-3": "suspect" }));

    await expect(
      headline(page, "node-3 is not answering heartbeats"),
    ).toBeVisible();
    await expect(
      page.getByRole("banner").getByRole("link", { name: /4\/5 nodes alive/ }),
    ).toBeVisible();
    await expect(
      page.locator('tr[data-node="node-3"]').getByText("Suspect"),
    ).toBeVisible();
  });

  test("reports a dead member as down", async ({ page }) => {
    await stub.setMembers(membersWith({ "node-2": "dead" }));
    await signIn(page);

    await expect(headline(page, "node-2 is down")).toBeVisible();
    await expect(
      page.locator('tr[data-node="node-2"]').getByText("Dead"),
    ).toBeVisible();
  });

  test("copes with a member that left and with a state it does not know", async ({
    page,
  }) => {
    await stub.setMembers(
      membersWith({ "node-4": "left", "node-5": "quarantined" }),
    );
    await signIn(page);

    await expect(
      headline(page, "node-5 is in a state this monitor does not know"),
    ).toBeVisible();
    await expect(
      page.locator('tr[data-node="node-4"]').getByText("Left"),
    ).toBeVisible();
    await expect(
      page.locator('tr[data-node="node-5"]').getByText("Unknown"),
    ).toBeVisible();
    // The member that left is not counted among the cluster's nodes.
    await expect(
      page.getByRole("banner").getByRole("link", { name: /3\/4 nodes alive/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("img", { name: /Hash ring/ }).locator("g[data-node]"),
    ).toHaveCount(5);
  });

  test("says so when the cluster does not answer, and recovers", async ({
    page,
  }) => {
    await signIn(page);
    let down = true;
    await page.route("**/mgmt/cluster/**", (route) =>
      down
        ? route.fulfill({
            status: 502,
            json: {
              error: "upstream fetch failed: connect ECONNREFUSED",
              code: "UPSTREAM_FAILURE",
            },
          })
        : route.continue(),
    );
    await page.reload();

    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("The cluster does not answer", {
      timeout: 15_000,
    });
    await expect(alert).toContainText("connect ECONNREFUSED");
    await expect(
      page.getByRole("banner").getByRole("link", { name: "Unreachable" }),
    ).toBeVisible();

    down = false;
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(headline(page, "All 5 nodes are alive")).toBeVisible();
  });

  test("fits a phone without scrolling sideways", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await expect(page.getByRole("table", { name: "Nodes" })).toBeVisible();

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
