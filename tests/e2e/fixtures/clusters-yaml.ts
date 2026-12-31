import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  STUB_API_URL,
  STUB_API_URL_B,
  STUB_MGMT_URL,
  STUB_MGMT_URL_B,
} from "./cache-stub";

/** The cluster registry the app under test reads. */
export const CLUSTERS_YAML_PATH = join(
  tmpdir(),
  "hypercache-monitor-e2e-clusters.yaml",
);

export const DEFAULT_CLUSTER_NAME = "Default cluster";
export const SECONDARY_CLUSTER_NAME = "Secondary cluster";

const yaml = `default:
  name: "${DEFAULT_CLUSTER_NAME}"
  apiBaseUrl: "${STUB_API_URL}"
  mgmtBaseUrl: "${STUB_MGMT_URL}"
secondary:
  name: "${SECONDARY_CLUSTER_NAME}"
  apiBaseUrl: "${STUB_API_URL_B}"
  mgmtBaseUrl: "${STUB_MGMT_URL_B}"
`;

// Written when this module loads, not in global setup: Playwright starts
// the app and global setup at the same time, and the app reads the file as
// soon as it serves its first request. The config imports this module, so
// the file is there before the app is spawned.
writeFileSync(CLUSTERS_YAML_PATH, yaml, "utf-8");
