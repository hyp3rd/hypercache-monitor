import { getCluster } from "@/lib/clusters/registry";
import { load } from "js-yaml";
import "server-only";
import { buildReference, type ApiReference } from "./reference";

/**
 * Reads the OpenAPI document the cluster serves at `/v1/openapi.yaml`.
 * The cache serves it without a token, so none is sent. Cached for a
 * minute: the document only changes with the cache's version.
 */
export async function fetchReference(clusterId: string): Promise<ApiReference> {
  const cluster = getCluster(clusterId);
  if (cluster === undefined) {
    throw new Error(`Unknown cluster: ${clusterId}`);
  }

  const response = await fetch(
    new URL("/v1/openapi.yaml", cluster.apiBaseUrl),
    {
      headers: { accept: "application/yaml,text/yaml,*/*" },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(8_000),
    },
  );
  if (!response.ok) {
    throw new Error(
      `The cache answered HTTP ${response.status} for its OpenAPI document.`,
    );
  }

  return buildReference(load(await response.text()));
}
