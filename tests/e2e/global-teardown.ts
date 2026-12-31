import { rmSync } from "node:fs";
import { CLUSTERS_YAML_PATH } from "./fixtures/clusters-yaml";

async function globalTeardown(): Promise<void> {
  await Promise.all(
    [
      globalThis.__cacheStub,
      globalThis.__cacheStubB,
      globalThis.__oidcStub,
    ].map((stub) => stub?.close()),
  );
  globalThis.__cacheStub = undefined;
  globalThis.__cacheStubB = undefined;
  globalThis.__oidcStub = undefined;

  // `force` so that a run after one that crashed does not fail here.
  rmSync(CLUSTERS_YAML_PATH, { force: true });
}

export default globalTeardown;
