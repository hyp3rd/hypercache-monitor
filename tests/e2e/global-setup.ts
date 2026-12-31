import {
  startCacheStub,
  STUB_API_PORT_B,
  STUB_API_URL_B,
  STUB_IDENTITY_B,
  STUB_MGMT_PORT_B,
  STUB_MGMT_URL_B,
  type StubHandle,
} from "./fixtures/cache-stub";
import { startOIDCStub, type OIDCStubHandle } from "./fixtures/oidc-stub";

declare global {
  var __cacheStub: StubHandle | undefined;
  var __cacheStubB: StubHandle | undefined;
  var __oidcStub: OIDCStubHandle | undefined;
}

// Two cache stubs, one per cluster of the test registry, and an identity
// provider. They live in Playwright's main process for the whole run.
async function globalSetup(): Promise<void> {
  globalThis.__cacheStub = await startCacheStub();
  globalThis.__cacheStubB = await startCacheStub({
    apiPort: STUB_API_PORT_B,
    mgmtPort: STUB_MGMT_PORT_B,
    apiUrl: STUB_API_URL_B,
    mgmtUrl: STUB_MGMT_URL_B,
    identity: STUB_IDENTITY_B,
  });
  globalThis.__oidcStub = await startOIDCStub();
}

export default globalSetup;
