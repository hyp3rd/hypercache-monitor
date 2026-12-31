import { load } from "js-yaml";
import { readFileSync } from "node:fs";
import "server-only";
import { z } from "zod";
import type { Cluster } from "./types";

// Where the list of clusters comes from: a YAML file named by
// HYPERCACHE_MONITOR_CLUSTERS (see `clusters.example.yaml`), or else a
// single cluster called "default" built from HYPERCACHE_API_URL and
// HYPERCACHE_MGMT_URL. The file wins when both are set, and loading fails
// when neither is.

export const DEFAULT_CLUSTER_ID = "default";

// A bare hostname: no scheme, port or path. The value is only ever
// compared with the lowercased Host header.
const hostnameRegex = /^[a-z0-9.-]+$/;

const clusterEntrySchema = z.object({
  name: z.string().min(1, "cluster name is required"),
  apiBaseUrl: z.string().url("apiBaseUrl must be a valid URL"),
  mgmtBaseUrl: z.string().url("mgmtBaseUrl must be a valid URL"),
  // Hostnames under which the sign-in page preselects this cluster. A
  // default for the form; it plays no part in authentication.
  hosts: z
    .array(
      z
        .string()
        .min(1, "host cannot be empty")
        .regex(
          hostnameRegex,
          "host must be a bare lowercase hostname (no scheme, no port)",
        ),
    )
    .optional(),
});

const clustersFileSchema = z
  .record(
    // A cluster ID appears in URL paths (`/api/clusters/<id>/...`), so it
    // is limited to characters that are safe there.
    z
      .string()
      .min(1, "cluster id cannot be empty")
      .regex(/^[a-zA-Z0-9_-]+$/, "cluster id must match [a-zA-Z0-9_-]+"),
    clusterEntrySchema,
  )
  .refine((map) => Object.keys(map).length > 0, {
    message: "clusters file must define at least one cluster",
  })
  .superRefine((map, ctx) => {
    // A host claimed by two clusters would make the preselected cluster
    // depend on the order of the file.
    const seen = new Map<string, string>();
    for (const [clusterId, entry] of Object.entries(map)) {
      for (const host of entry.hosts ?? []) {
        const owner = seen.get(host);
        if (owner !== undefined) {
          ctx.addIssue({
            code: "custom",
            path: [clusterId, "hosts"],
            message: `host "${host}" is already claimed by cluster "${owner}"`,
          });
          continue;
        }
        seen.set(host, clusterId);
      }
    }
  });

export class ClusterLoaderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClusterLoaderError";
  }
}

interface LoaderInput {
  clustersPath: string | undefined;
  apiUrl: string | undefined;
  mgmtUrl: string | undefined;
  /** Receives warnings. Defaults to console.warn. */
  warn?: (message: string) => void;
  /** Reads the file. Defaults to fs.readFileSync. */
  readFile?: (path: string) => string;
}

/**
 * Loads the clusters and returns them frozen. Throws `ClusterLoaderError`
 * when the file cannot be read or parsed, when it does not match the
 * schema, or when nothing is configured.
 */
export function loadClusters(input: LoaderInput): Record<string, Cluster> {
  const { clustersPath, apiUrl, mgmtUrl } = input;
  const warn = input.warn ?? ((m: string) => console.warn(m));
  const readFile = input.readFile ?? ((p: string) => readFileSync(p, "utf-8"));

  if (clustersPath !== undefined && clustersPath !== "") {
    if (apiUrl !== undefined || mgmtUrl !== undefined) {
      warn(
        "[clusters] Both HYPERCACHE_MONITOR_CLUSTERS and HYPERCACHE_API_URL/HYPERCACHE_MGMT_URL are set; " +
          "YAML wins, env vars are ignored. Unset the env vars to silence this warning.",
      );
    }
    return parseYamlFile(clustersPath, readFile);
  }

  if (
    apiUrl !== undefined &&
    apiUrl !== "" &&
    mgmtUrl !== undefined &&
    mgmtUrl !== ""
  ) {
    return Object.freeze({
      [DEFAULT_CLUSTER_ID]: {
        id: DEFAULT_CLUSTER_ID,
        name: "Local cluster",
        apiBaseUrl: apiUrl,
        mgmtBaseUrl: mgmtUrl,
      },
    }) satisfies Record<string, Cluster>;
  }

  throw new ClusterLoaderError(
    "no cluster registry configured: set HYPERCACHE_MONITOR_CLUSTERS to a YAML path, " +
      "or set both HYPERCACHE_API_URL and HYPERCACHE_MGMT_URL for the single-cluster fallback",
  );
}

function parseYamlFile(
  path: string,
  readFile: (p: string) => string,
): Record<string, Cluster> {
  let text: string;
  try {
    text = readFile(path);
  } catch (err) {
    throw new ClusterLoaderError(
      `failed to read clusters file at ${path}: ${(err as Error).message}`,
    );
  }

  let raw: unknown;
  try {
    raw = load(text);
  } catch (err) {
    throw new ClusterLoaderError(
      `failed to parse clusters YAML at ${path}: ${(err as Error).message}`,
    );
  }

  const parsed = clustersFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new ClusterLoaderError(
      `invalid clusters YAML at ${path}:\n${issues}`,
    );
  }

  // The file keys clusters by ID; a Cluster carries its ID as a field.
  const out: Record<string, Cluster> = {};
  for (const [id, entry] of Object.entries(parsed.data)) {
    out[id] = { id, ...entry };
  }
  return Object.freeze(out);
}
