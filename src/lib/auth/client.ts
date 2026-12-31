import { withBasePath } from "@/lib/url/base-path";

// Calls to this app's own session routes, from the browser.

export type SwitchResult =
  | { ok: true }
  /** There is no session for that cluster yet; the user has to sign in. */
  | { ok: false; needsLogin: true }
  | { ok: false; needsLogin: false; message: string };

export async function switchCluster(clusterId: string): Promise<SwitchResult> {
  let response: Response;
  try {
    response = await fetch(withBasePath("/api/auth/switch-cluster"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clusterId }),
    });
  } catch (err) {
    return { ok: false, needsLogin: false, message: (err as Error).message };
  }

  if (response.ok) return { ok: true };
  if (response.status === 401) return { ok: false, needsLogin: true };

  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return {
    ok: false,
    needsLogin: false,
    message: body.error ?? `HTTP ${response.status}`,
  };
}

export async function signOut(): Promise<void> {
  await fetch(withBasePath("/api/auth/logout"), { method: "POST" });
}
