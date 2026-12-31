import { withBasePath } from "@/lib/url/base-path";
import { readApiError } from "./errors";

/** The management operations that change the cache. All need the admin scope. */
export type ControlOp = "evict" | "trigger-expiration" | "clear";

export async function runControl(
  clusterId: string,
  op: ControlOp,
): Promise<void> {
  const response = await fetch(
    withBasePath(
      `/api/clusters/${encodeURIComponent(clusterId)}/mgmt/control/${op}`,
    ),
    { method: "POST", credentials: "same-origin", cache: "no-store" },
  );
  if (!response.ok) throw await readApiError(response);
}
