import { expect, test, type Page } from "@playwright/test";
import {
  STUB_API_URL,
  STUB_READ_TOKEN,
  STUB_VALID_TOKEN,
} from "./fixtures/cache-stub";
import { signIn, stub } from "./helpers";

// cspell:ignore Alimits

test.beforeEach(() => stub.reset());

const keyList = (page: Page) => page.getByRole("list", { name: "Keys" });

test.describe("Keys screen", () => {
  test("lists the keys without anything being typed", async ({ page }) => {
    await stub.seed([
      { key: "user:0001", value: "alice" },
      { key: "user:0002", value: "bob" },
      { key: "session:9f2c", value: "token" },
    ]);
    await signIn(page);
    await page.getByRole("link", { name: "Keys" }).click();

    await expect(page.getByText("3 keys")).toBeVisible();
    await expect(keyList(page).getByRole("button")).toHaveText([
      "session:9f2c",
      "user:0001",
      "user:0002",
    ]);
  });

  test("says so when the cache is empty", async ({ page }) => {
    await signIn(page);
    await page.goto("/keys");
    await expect(page.getByText("The cache is empty")).toBeVisible();
  });

  test("filters by prefix and by pattern", async ({ page }) => {
    await stub.seed([
      { key: "user:0001", value: "a" },
      { key: "user:0002", value: "b" },
      { key: "session:9f2c", value: "c" },
    ]);
    await signIn(page);
    await page.goto("/keys");

    const filter = page.getByRole("textbox", { name: "Filter keys" });
    await filter.fill("user:");
    await expect(page.getByText("2 of the keys match")).toBeVisible();
    await expect(keyList(page).getByRole("button")).toHaveCount(2);
    await expect(page).toHaveURL(/\/keys\?q=user%3A$/);

    await filter.fill("*:9f2c");
    await expect(page.getByText("1 of the keys match")).toBeVisible();
    await expect(keyList(page).getByRole("button")).toHaveText([
      "session:9f2c",
    ]);

    await filter.fill("nothing-like-this");
    await expect(page.getByText("No key matches")).toBeVisible();
  });

  test("explains a pattern the cache refuses", async ({ page }) => {
    await signIn(page);
    await page.goto("/keys");
    await page.getByRole("textbox", { name: "Filter keys" }).fill("user:[");

    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("That filter did not work");
    await expect(alert).toContainText("invalid glob pattern");
  });

  test("warns when a node did not answer the listing", async ({ page }) => {
    await signIn(page);
    await page.route("**/api/v1/cache/keys*", (route) =>
      route.fulfill({
        json: {
          keys: ["user:0001"],
          next_cursor: "",
          total_matched: 1,
          node: "node-1",
          partial_nodes: ["node-4"],
        },
      }),
    );
    await page.goto("/keys");

    await expect(
      page.getByText("node-4 did not answer. Keys held only there are missing"),
    ).toBeVisible();
    await expect(keyList(page).getByRole("button")).toHaveText(["user:0001"]);
  });

  test("pages through more keys than fit in one request", async ({ page }) => {
    await stub.seed(
      Array.from({ length: 230 }, (_, i) => ({
        key: `item:${String(i + 1).padStart(4, "0")}`,
        value: "x",
      })),
    );
    await signIn(page);
    await page.goto("/keys");

    await expect(page.getByText("230 keys")).toBeVisible();
    await expect(keyList(page).getByRole("button")).toHaveCount(100);

    await page.getByRole("button", { name: "Show 100 more" }).click();
    await expect(keyList(page).getByRole("button")).toHaveCount(200);

    await page.getByRole("button", { name: "Show 30 more" }).click();
    await expect(keyList(page).getByRole("button")).toHaveCount(230);
    await expect(keyList(page).getByRole("button").last()).toHaveText(
      "item:0230",
    );
    await expect(
      page.getByRole("button", { name: /Show \d+ more/ }),
    ).toHaveCount(0);
  });

  test("shows a selected key with its JSON value indented", async ({
    page,
  }) => {
    await stub.seed([
      { key: "config:limits", value: '{"rps":50,"burst":100}' },
    ]);
    await signIn(page);
    await page.goto("/keys");
    await keyList(page).getByRole("button", { name: "config:limits" }).click();

    await expect(page).toHaveURL(/\/keys\?key=config%3Alimits$/);
    const detail = page.getByRole("article", { name: "Key config:limits" });
    await expect(detail.getByRole("tab", { name: "JSON" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(detail.getByRole("tabpanel")).toHaveText(
      '{\n  "rps": 50,\n  "burst": 100\n}',
    );
    await expect(detail.getByText("Never")).toBeVisible();
    await expect(detail.getByText("node-1 primary")).toBeVisible();

    await detail.getByRole("tab", { name: "Hex" }).click();
    await expect(detail.getByRole("tabpanel")).toContainText(
      "00000000  7b 22 72 70 73 22 3a 35",
    );
  });

  test("counts down to the expiry of a key with a time to live", async ({
    page,
  }) => {
    await stub.seed([{ key: "session:live", value: "x", ttlMs: 90_000 }]);
    await signIn(page);
    await page.goto("/keys?key=session%3Alive");

    const detail = page.getByRole("article", { name: "Key session:live" });
    await expect(detail.getByText(/^in 1 min \d+ s$/)).toBeVisible();
  });

  test("creates, reads and deletes a key made of awkward characters", async ({
    page,
  }) => {
    const key = "odd/key?with#all 100% of it";
    await signIn(page);
    await page.goto("/keys");

    await page.getByRole("button", { name: "New key" }).click();
    const dialog = page.getByRole("dialog", { name: "New key" });
    await dialog.getByLabel("Key", { exact: true }).fill(key);
    await dialog.getByLabel("Value", { exact: true }).fill("still here");
    await dialog.getByLabel("Time to live").fill("2h30m");
    await dialog.getByRole("button", { name: "Store key" }).click();

    await expect(page.getByText("Key stored")).toBeVisible();
    const detail = page.getByRole("article", { name: `Key ${key}` });
    await expect(detail.getByRole("tabpanel")).toHaveText("still here");
    await expect(detail.getByText(/^in 2 h 29 min$/)).toBeVisible();
    // The cache holds it under exactly this name, not under a piece of it.
    expect(await stub.has(key)).toBe(true);
    expect(await stub.has("odd")).toBe(false);

    // The address of the screen is enough to come back to the key.
    await page.reload();
    await expect(detail.getByRole("tabpanel")).toHaveText("still here");
    await expect(keyList(page).getByRole("button")).toHaveText([key]);

    await detail.getByRole("button", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete this key?" });
    await expect(confirm).toContainText(key);
    await confirm.getByRole("button", { name: "Delete key" }).click();

    await expect(page.getByText("Key deleted")).toBeVisible();
    await expect(page.getByText("The cache is empty")).toBeVisible();
    expect(await stub.has(key)).toBe(false);
  });

  test("edits a key in place", async ({ page }) => {
    await stub.seed([{ key: "greeting", value: "hello" }]);
    await signIn(page);
    await page.goto("/keys?key=greeting");

    const detail = page.getByRole("article", { name: "Key greeting" });
    await detail.getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit key" });
    await expect(dialog.getByLabel("Value", { exact: true })).toHaveValue(
      "hello",
    );
    await dialog.getByLabel("Value", { exact: true }).fill("hello again");
    await dialog.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByText("Changes saved")).toBeVisible();
    await expect(detail.getByRole("tabpanel")).toHaveText("hello again");
  });

  test("refuses a time to live it cannot read, before asking the cache", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/keys");
    await page.getByRole("button", { name: "New key" }).click();
    const dialog = page.getByRole("dialog", { name: "New key" });
    await dialog.getByLabel("Key", { exact: true }).fill("k");
    await dialog.getByLabel("Time to live").fill("soon");
    await dialog.getByRole("button", { name: "Store key" }).click();

    await expect(dialog.getByRole("alert")).toContainText("30s, 5m or 2h30m");
    expect(await stub.has("k")).toBe(false);
  });

  test("offers to create a key that does not exist", async ({ page }) => {
    await signIn(page);
    await page.goto("/keys?key=not-there-yet");

    await expect(page.getByText("No key with this name")).toBeVisible();
    await page.getByRole("button", { name: "Create it" }).click();

    const dialog = page.getByRole("dialog", { name: "New key" });
    await expect(dialog.getByLabel("Key", { exact: true })).toHaveValue(
      "not-there-yet",
    );
    await dialog.getByLabel("Value", { exact: true }).fill("now it is");
    await dialog.getByRole("button", { name: "Store key" }).click();

    await expect(
      page
        .getByRole("article", { name: "Key not-there-yet" })
        .getByRole("tabpanel"),
    ).toHaveText("now it is");
  });

  test("opens a key from an address written the old way", async ({ page }) => {
    await stub.seed([{ key: "greeting", value: "hello" }]);
    await signIn(page);
    await page.goto("/keys?k=greeting");
    await expect(
      page.getByRole("article", { name: "Key greeting" }).getByRole("tabpanel"),
    ).toHaveText("hello");
  });

  test("gives a token without the write scope nothing to change", async ({
    page,
  }) => {
    await stub.seed([{ key: "greeting", value: "hello" }]);
    await signIn(page, { token: STUB_READ_TOKEN });
    await page.goto("/keys?key=greeting");

    const detail = page.getByRole("article", { name: "Key greeting" });
    await expect(detail.getByRole("tabpanel")).toHaveText("hello");
    await expect(page.getByRole("button", { name: "New key" })).toHaveCount(0);
    await expect(detail.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await expect(detail.getByRole("button", { name: "Delete" })).toHaveCount(0);
  });

  test("changes the expiry of a binary value without touching the value", async ({
    page,
  }) => {
    const bytes = new Uint8Array([0xff, 0x00, 0xfe, 0x10]);
    const put = await fetch(`${STUB_API_URL}/v1/cache/blob`, {
      method: "PUT",
      headers: { authorization: `Bearer ${STUB_VALID_TOKEN}` },
      body: bytes,
    });
    expect(put.status).toBe(200);

    await signIn(page);
    await page.goto("/keys?key=blob");
    await page.getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit key" });
    await dialog.getByLabel("Time to live").fill("90s");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved")).toBeVisible();

    const stored = await fetch(`${STUB_API_URL}/v1/cache/blob`, {
      headers: { authorization: `Bearer ${STUB_VALID_TOKEN}` },
    });
    const envelope = (await stored.json()) as {
      value: string;
      ttl_ms?: number;
    };
    expect([...Buffer.from(envelope.value, "base64")]).toEqual([...bytes]);
    // The time left, a moment after 90 seconds were set.
    expect(envelope.ttl_ms).toBeGreaterThan(85_000);
    expect(envelope.ttl_ms).toBeLessThanOrEqual(90_000);
  });

  test("edits a key whose name has spaces around it under that very name", async ({
    page,
  }) => {
    await stub.seed([{ key: " spaced ", value: "before" }]);
    await signIn(page);
    await page.goto(`/keys?key=${encodeURIComponent(" spaced ")}`);

    await page.getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit key" });
    await dialog.getByRole("textbox", { name: "Value" }).fill("after");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved")).toBeVisible();

    expect(await stub.has(" spaced ")).toBe(true);
    expect(await stub.has("spaced")).toBe(false);
  });
});
