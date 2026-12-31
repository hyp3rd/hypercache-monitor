import { expect, test } from "@playwright/test";
import { STUB_READ_TOKEN } from "./fixtures/cache-stub";
import { signIn, stub } from "./helpers";

test.beforeEach(() => stub.reset());

test.describe("Bulk screen", () => {
  test("writes rows from CSV, reads them back and deletes them", async ({
    page,
  }) => {
    await signIn(page);
    await page.getByRole("link", { name: "Bulk" }).click();

    await page.getByRole("tab", { name: "Write" }).click();
    await page
      .getByLabel("Rows to write, as CSV")
      .fill(
        "key,value,ttl_ms\nbulk:a,alpha,\nbulk:b,beta,60000\nbulk:c,gamma,",
      );
    await page.getByRole("button", { name: "Write 3 keys" }).click();

    await expect(page.getByText("3 stored")).toBeVisible();
    const written = page.getByRole("table", { name: "Keys written" });
    await expect(written.getByRole("row", { name: /bulk:b/ })).toContainText(
      "Stored",
    );
    expect(await stub.has("bulk:b")).toBe(true);

    await page.getByRole("tab", { name: "Read" }).click();
    await page
      .getByLabel("Keys to read")
      .fill("bulk:a\nbulk:b\n# a comment\nbulk:c\nbulk:missing");
    await page.getByRole("button", { name: "Read 4 keys" }).click();

    await expect(page.getByText("3 found")).toBeVisible();
    await expect(page.getByText(", 1 missing")).toBeVisible();
    const read = page.getByRole("table", { name: "Keys read" });
    await expect(read.getByRole("row", { name: /bulk:a/ })).toContainText(
      "alpha",
    );
    await expect(read.getByRole("row", { name: /bulk:b/ })).toContainText(
      /in \d+ s/,
    );
    await expect(read.getByRole("row", { name: /bulk:missing/ })).toContainText(
      "Missing",
    );

    await page.getByRole("textbox", { name: "Filter results" }).fill("missing");
    await expect(read.locator("tbody tr")).toHaveCount(1);

    await page.getByRole("tab", { name: "Delete" }).click();
    await page.getByLabel("Keys to delete").fill("bulk:a\nbulk:b\nbulk:c");
    await page.getByRole("button", { name: "Delete 3 keys" }).click();

    const confirm = page.getByRole("alertdialog", { name: "Delete 3 keys?" });
    await confirm.getByRole("button", { name: "Delete 3 keys" }).click();

    await expect(page.getByText("3 deleted")).toBeVisible();
    expect(await stub.has("bulk:a")).toBe(false);
    expect(await stub.has("bulk:b")).toBe(false);
  });

  test("leaves the keys alone when the deletion is not confirmed", async ({
    page,
  }) => {
    await stub.seed([{ key: "keep:me", value: "x" }]);
    await signIn(page);
    await page.goto("/bulk");

    await page.getByRole("tab", { name: "Delete" }).click();
    await page.getByLabel("Keys to delete").fill("keep:me");
    await page.getByRole("button", { name: "Delete 1 key" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Keep them" })
      .click();

    await expect(
      page.getByRole("tabpanel").getByText("No results yet"),
    ).toBeVisible();
    expect(await stub.has("keep:me")).toBe(true);
  });

  test("names the line of a CSV row it cannot use", async ({ page }) => {
    await signIn(page);
    await page.goto("/bulk");
    await page.getByRole("tab", { name: "Write" }).click();

    const csv = page.getByLabel("Rows to write, as CSV");
    await csv.fill("key,value\ngood,1\n,2");
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toHaveText("Line 3: the key is empty.");
    await expect(
      page.getByRole("button", { name: "Write 0 keys" }),
    ).toBeDisabled();

    await csv.fill("name,value\nk,1");
    await expect(alert).toContainText(
      "The header needs the columns key and value",
    );

    await csv.fill("key,value,ttl_ms\nk,1,soon");
    await expect(alert).toContainText("Line 2: ttl_ms");
  });

  test("lets a token without the write scope read but not change", async ({
    page,
  }) => {
    await stub.seed([{ key: "greeting", value: "hello" }]);
    await signIn(page, { token: STUB_READ_TOKEN });
    await page.goto("/bulk");

    await page.getByLabel("Keys to read").fill("greeting");
    await page.getByRole("button", { name: "Read 1 key" }).click();
    await expect(page.getByText("1 found")).toBeVisible();

    for (const tab of ["Write", "Delete"]) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(
        page
          .getByRole("tabpanel")
          .getByText("Your token does not have the write scope"),
      ).toBeVisible();
    }
  });

  test("keeps a tab's results while another tab is looked at", async ({
    page,
  }) => {
    await stub.seed([{ key: "greeting", value: "hello" }]);
    await signIn(page);
    await page.goto("/bulk");

    await page.getByLabel("Keys to read").fill("greeting\nabsent");
    await page.getByRole("button", { name: "Read 2 keys" }).click();
    const panel = page.getByRole("tabpanel");
    await expect(panel.getByText("1 found")).toBeVisible();

    await page.getByRole("tab", { name: "Delete" }).click();
    await expect(panel.getByText("No results yet")).toBeVisible();

    await page.getByRole("tab", { name: "Read" }).click();
    await expect(panel.getByText("1 found")).toBeVisible();
    await expect(panel.getByRole("link", { name: "greeting" })).toBeVisible();
  });

  test("downloads what was read as a file the Write tab takes back", async ({
    page,
  }) => {
    await stub.seed([{ key: "greeting", value: "hello, world" }]);
    await signIn(page);
    await page.goto("/bulk");

    await page.getByLabel("Keys to read").fill("greeting\nabsent");
    await page.getByRole("button", { name: "Read 2 keys" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download as CSV" }).click();
    const file = await (await download).createReadStream();
    const csv = Buffer.concat(await file.toArray()).toString("utf-8");
    expect(csv.split(/\r?\n/)[0]).toBe(
      "key,found,value,value_encoding,ttl_ms,version,owners",
    );

    // Written back, the key that was not found is not created.
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Rows to write, as CSV").fill(csv);
    await page.getByRole("button", { name: "Write 1 key" }).click();
    await expect(
      page.getByRole("tabpanel").getByText("1 stored"),
    ).toBeVisible();
    expect(await stub.has("absent")).toBe(false);
  });
});
