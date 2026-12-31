import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import {
  STUB_API_URL,
  STUB_MGMT_URL,
  STUB_VALID_TOKEN,
  type StubMember,
} from "./fixtures/cache-stub";

/** Signs in with a cache token and waits for the Cluster screen. */
export async function signIn(
  page: Page,
  opts: { token?: string; cluster?: string } = {},
): Promise<void> {
  await page.goto(opts.cluster ? `/login?cluster=${opts.cluster}` : "/login");
  await page.getByLabel("Cache token").fill(opts.token ?? STUB_VALID_TOKEN);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Cluster", level: 1 }),
  ).toBeVisible();
}

/**
 * Opens the command palette with its shortcut. The shortcut is installed
 * when the page hydrates, which a test can get ahead of right after a
 * navigation; the theme button only appears at that point, so it is the
 * sign that keys are listened to.
 */
export async function openPalette(page: Page) {
  await expect(
    page.getByRole("button", { name: /^Switch to (dark|light) mode$/ }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: "Go to" });
  await expect(palette).toBeVisible();
  return palette;
}

async function control(
  path: string,
  body: unknown,
  base = STUB_MGMT_URL,
): Promise<void> {
  const response = await fetch(`${base}/__stub/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(response.status, `stub ${path}`).toBe(204);
}

/** Changes what the default cluster's cache stub holds and answers. */
export const stub = {
  /** Back to an empty cache with five members alive. */
  reset: () => control("reset", {}),

  /** Replaces the member list and pushes it over the event stream. */
  setMembers: (members: StubMember[]) => control("members", { members }),

  /** Leaves these metrics out of `/dist/metrics`, as an older cache would. */
  omitMetrics: (omit: string[]) => control("metrics", { omit }),

  seed: (items: Array<{ key: string; value: string; ttlMs?: number }>) =>
    control("keys", { items }),

  /** The management operations the stub received since the last reset. */
  async calls(): Promise<string[]> {
    const response = await fetch(`${STUB_MGMT_URL}/__stub/calls`);
    return ((await response.json()) as { calls: string[] }).calls;
  },

  /** Asks the stub's client API for a key, as the cache would be asked. */
  async has(key: string): Promise<boolean> {
    const response = await fetch(
      `${STUB_API_URL}/v1/cache/${encodeURIComponent(key)}`,
      { headers: { authorization: `Bearer ${STUB_VALID_TOKEN}` } },
    );
    return response.status === 200;
  },
};

/** Fails with the list of WCAG 2.1 A and AA violations axe finds, if any. */
export async function expectAccessible(page: Page): Promise<void> {
  // A dialog that is still fading in is measured half transparent and
  // fails the contrast check for no reason; let finite animations end.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );

  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((violation) => ({
      rule: violation.id,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target.join(" ")),
    })),
  ).toEqual([]);
}
