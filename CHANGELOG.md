# Changelog

All notable changes to this project. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). The current
version is the one in `package.json`.

## [Unreleased]

### Added

- **Cluster screen at `/`**, the new landing screen. It states the cluster's
  health in one sentence, draws the hash ring with one track per node (solid
  where the node is the primary owner of a slice, tinted where it holds a
  replica), finds any key on the ring and names its owners, and lists the
  nodes with their state and their share of the hash space. Below that it
  shows the cluster's settings and four charts of the connected node's
  activity.
- **Top bar on every screen**, replacing the sidebar: navigation, cluster
  picker, the cluster's state (alive nodes out of all), an account menu, and
  a command palette (Cmd+K or Ctrl+K) that jumps to a screen, opens a key, or
  switches cluster or theme.
- **Keys**: the list of the cluster's keys loads without a search, filters
  by prefix or glob, and pages 100 keys at a time. The selected key shows
  its expiry as a countdown, its version and owners, and its value as
  indented JSON, text, hex or base64, with copy and download. Keys are
  created and edited in a dialog that takes text or a file and a time to
  live. The filter and the selection are in the URL (`?q=`, `?key=`; the
  former `?k=` still works).
- **Metrics**: seven charts of per-second rates with a crosshair readout,
  three ratios (copies confirmed per write, writes that missed quorum,
  heartbeats missed), and a counter table grouped by subject. Each counter
  has a description, its value, its rate and a trend; counters at zero are
  hidden until asked for, and a filter searches all of them. Samples are
  kept for 15 minutes and survive moving between screens.
- The metrics `Evictions`, `EvictionsFromPeers`, `RefusedClusterTooSmall`,
  `WriteApplyRefused`, `RebalanceScans` and `MembersLeft`, and the kind and
  latest value of each `/stats` entry.
- **Bulk**: read, write and delete tabs. Write takes CSV that is pasted or
  loaded from a file. Every run shows its progress, can be stopped between
  requests, and lists a result per key; read results download as CSV.
- **Maintenance**: expiry and eviction passes run on one click. Clearing
  the cache requires typing the cluster's name.
- **Access** screen: the signed-in identity, its scopes and what each
  allows.
- **API** screen: every operation of the cache's OpenAPI document, grouped
  by tag, with parameters, request body, responses and examples, a filter,
  and a link to download the document.
- Light and dark themes. The default follows the system setting.
- TypeScript 7.1 as the compiler (`tsc`), installed under the alias
  `@typescript/native`.

### Changed

- `make dev` writes an `.env.local` for the local cluster when there is
  none, so it starts without any setup. A missing variable is reported as
  "not set", with where to set it.
- The interface is redesigned throughout. Typefaces are Atkinson
  Hyperlegible Next and Atkinson Hyperlegible Mono.
- Screens were renamed, and the old addresses redirect: `/topology` to `/`,
  `/admin` to `/maintenance`, `/auth-info` to `/access`, `/spec` to
  `/reference`. Signing in lands on `/`.
- The `typescript` package is now `@typescript/typescript6`. ESLint needs
  TypeScript's programming interface, which TypeScript 7 does not ship and
  typescript-eslint does not support yet, and `next build` runs that
  package's compiler for its own check. The code is checked by both
  versions.
- The results table uses the TanStack Table 9 API. The upgrade to version 9
  had left the build failing.
- Answers from the cache are read tolerantly, so a monitor and a cache of
  different versions keep working together. A member state the monitor does
  not know is shown as unknown, a metric the cache does not send is marked
  "Not reported", and a metric the monitor has no name for is listed under
  its own name.
- The request proxy (`src/proxy.ts`) covers every path except the sign-in
  page, the API routes and static files, instead of a list of screens.
- Queries that poll are not retried, because the next poll is the retry.
  Other requests are retried only after a network error or a 5xx answer; a
  4xx answer or an answer in an unexpected format is reported at once.
- The API screen lists write operations too. It used to show read
  operations only.
- Members are listed in node ID order. The cache returns them in a
  different order on every call.
- The end-to-end suite is rewritten for the new screens. Its stand-in for
  the cache answers in the cache's current format, and the accessibility
  checks now include colour contrast, in the light and the dark theme.

### Fixed

- With two tabs open, a tab that still showed one cluster kept sending its
  requests to whichever cluster another tab had switched the session to,
  so a key could be written, or the cache cleared, on the wrong cluster.
  The proxy now refuses a request for a cluster that is not the session's
  active one, and the tab moves on to the session's cluster and says so.
- Saving a key whose value is binary after changing only its time to live
  replaced the value with nothing. The value is now sent again unchanged.
- The key editor trimmed the key's name, so editing a key with spaces
  around its name wrote a different key.
- The key editor worked out the time a key has left from the browser's
  clock. With a clock running ahead, saving removed the expiry. It now
  uses the time to live the cache reports, as does the countdown.
- A bulk run kept going unseen, and could not be stopped, after switching
  to another tab of the Bulk screen. Tabs now keep their run and results,
  and leaving the screen stops a run after the request in flight.
- The CSV a bulk read downloads could not be written back: binary values
  came back empty and keys that were not found were created. The file now
  marks binary values as base64, and the bulk write skips rows that were
  not found.
- Built for a path prefix (`BASE_URL`), the app sent its own requests and
  the sign-in redirect to the root. They now carry the prefix.
- A session that ended while a screen was open left the screen showing
  errors. It now goes to the sign-in page.
- A cluster that had never answered made the Cluster screen and the top
  bar alternate between their error and loading states on every poll.
- A node pinned on the ring stayed pinned, with every track dimmed, after
  it left the ring.
- The Base64 view of a large value ignored the display limit.
- A cache node that accepted connections but did not answer left requests
  hanging, and the screens kept showing the last healthy state. Requests to
  the cache now give up when no answer has started within 8 seconds for a
  read, 30 for a write and 60 for clearing the cache; a stream that has
  started is not cut off. The top bar then says "Unreachable", and the
  Cluster screen says that it shows the last known state.
- A key containing `/`, `?`, `#` or `%` was sent to the wrong upstream path
  by the proxy, so it could not be read, and a write or delete could reach
  a different key.
- A member in state `left` made the member list fail to parse.
- The key list failed to parse because the cache no longer sends
  `truncated`.
- Errors from the management listener lost their message and showed as
  `HTTP <status>`.
- "Write quorum rate" showed acknowledgements per write as a percentage,
  such as 300%. It is replaced by "Copies confirmed per write" and "Writes
  that missed quorum".
- The key form rejected a time to live with more than one unit, such as
  `2h30m`.
- A node ID containing a colon was split in the wrong place when reading
  ring entries.
- The bulk read reported zero keys found whatever the result.
- A CSV file starting with a byte order mark was refused for a missing
  `key` column.
- Single sign-on signed in to the cluster named in the page's URL, not to
  the one selected on the sign-in page.

### Removed

- The generated Hey API client (`src/lib/api/generated/`), its
  configuration, the `codegen` and `codegen:check` npm scripts and the
  `codegen` and `codegen-check` Makefile targets. Nothing imported the
  client.
- The dependencies `@hey-api/client-fetch`, `@hey-api/openapi-ts`,
  `recharts`, `react-hook-form` and `@hookform/resolvers`, the direct
  dependencies on `@eslint/eslintrc` and `eslint-plugin-jsx-a11y`, and the
  npm override for `@hey-api/json-schema-ref-parser`.
- The UI primitives nothing used: badge, card, chart, popover, progress,
  select, separator, skeleton and table.
- `HYPERCACHE_MONITOR_ENABLE_ADMIN_OPS` from the OIDC example and the
  documentation. The variable has had no effect since 0.8.0.

## [0.11.0]

### Added

- OIDC access tokens are refreshed against the identity provider's token
  endpoint when they are within 30 seconds of expiry. The endpoint comes
  from the provider's discovery document, and a rotated refresh token is
  adopted. A failed refresh ends the session.
- Requests to the cache use the refreshed token without rewriting the
  session cookie.
- Signing out calls the identity provider's `end_session_endpoint` with
  `id_token_hint`, so the provider's session ends too.
- `examples/oidc/`: a Docker Compose stack with Keycloak, a five-node cache
  cluster and the monitor, started with `make start-oidc`.

### Changed

- `AUTH_URL` is required in production when OIDC is enabled.
- Redirects are built from the request's `X-Forwarded-Host` or `Host`
  header through `baseFromHost`, because Next's standalone server builds
  request URLs from its listen address.

### Fixed

- After signing in, the browser was redirected to `http://0.0.0.0:3000`
  when the monitor ran in Docker.

## [0.10.0]

### Added

- Optional OIDC sign-in beside the token form, enabled by
  `AUTH_OIDC_ISSUER`, `AUTH_OIDC_CLIENT_ID`, `AUTH_OIDC_CLIENT_SECRET` and
  `AUTH_SECRET`, using next-auth 5 (a beta release). Any provider with a
  discovery document works, and one provider serves all clusters. After the
  provider's redirect, `/api/auth/oidc-callback` checks the access token
  against the cluster's `/v1/me` and stores it in the session.
- `POST /api/auth/logout?cluster=<id>` signs out of one cluster and keeps
  the sessions of the others.

### Changed

- next-auth runs with `trustHost: true`. The monitor is expected to run
  behind a proxy that sets the host headers, or on localhost.

## [0.9.0]

### Added

- The topology screen follows the cache's `GET /cluster/events` stream
  instead of polling every two seconds. Polling continues while the stream
  is down, which is also what happens with a cache that lacks the endpoint.

## [0.8.0]

### Added

- `/admin` screen with eviction, expiration and clear controls, each behind
  a confirmation. It is offered to sessions with the `admin` scope.

### Changed

- The control route `/api/clusters/[clusterId]/mgmt/control/[op]` forwards
  to the cache when the session has the `admin` scope, which the cache
  checks as well. The route used to answer with status 501.

### Removed

- `HYPERCACHE_MONITOR_ENABLE_ADMIN_OPS`. Setting it has no effect.

## [0.7.1]

### Added

- Sign-in reads the identity and the scopes from the cache's `GET /v1/me`
  and stores those in the session, replacing an assumed grant of all three
  scopes. A cache without `/v1/me` is reported as too old.
- `hosts` in the clusters file: the sign-in page preselects the cluster
  whose list names the host the page was opened on. A `?cluster=` parameter
  takes precedence. Two clusters cannot claim the same host, and the host is
  not used for any access decision.
- The clusters file is reloaded while the monitor runs. A file that fails
  to load leaves the previous list in place.

## [0.7.0]

### Added

- `HYPERCACHE_MONITOR_CLUSTERS`: the path of a YAML file that lists
  clusters, each with a name and the base URLs of its client API and
  management listener. See `clusters.example.yaml`.
- Sign-in per cluster. The sign-in form has a cluster selector when more
  than one cluster is configured, and `POST /api/auth/login` accepts a
  `clusterId`.
- `POST /api/auth/switch-cluster` and a cluster picker. Switching to a
  cluster without a session leads to `/login?cluster=<id>`.

### Changed

- `HYPERCACHE_API_URL` and `HYPERCACHE_MGMT_URL` are optional. One cluster
  source must be configured, and the clusters file wins when both are set.

## [0.6.0]

### Added

- `/auth-info`: the session's identity and scopes, and the security schemes
  of the cache's OpenAPI document. The token is never shown.
- `/spec`: a viewer for the cache's OpenAPI document, limited to read
  operations.
- Smoke scripts for the single-key and management endpoints. `make smoke`
  runs them, with the batch script, against a live cluster.
- An npm override that pins `postcss` to `^8.5.10`
  ([GHSA-qx2v-qp2m-jg93](https://github.com/advisories/GHSA-qx2v-qp2m-jg93)).

### Changed

- End-to-end tests run the app on port 3100, so they cannot pick up a dev
  server on port 3000.

## [0.5.0]

### Added

- `/bulk`: batch fetch, put from CSV, and delete, sent in requests of 1,000
  items, with per-item results in a table that sorts, filters and pages.
- A smoke script for the batch endpoints.

## [0.4.0]

### Added

- `/metrics`: polls `/stats`, `/config` and `/dist/metrics` every 5 seconds
  (every 30 in a background tab) and shows per-second rates as sparklines.
  A counter that resets shows as a gap.

## [0.3.0]

### Added

- `/keys`: reads, writes and deletes a single key, with a time to live in
  Go duration syntax, the value as text, hex or base64, a download, and the
  key's owners. The key is kept in the URL (`?k=`).

## [0.2.0]

### Added

- A Makefile with the quality gates. `make ci` runs the format check, lint,
  type check, tests, audit and build.
- Vitest unit tests, and Playwright end-to-end tests with axe-core
  accessibility checks.
- Roboto typefaces, served by the app through `next/font/google`.
- ESLint, Prettier and a CI workflow.

### Fixed

- The build failed on missing environment variables. Validation is now
  skipped during `next build` and runs when the server starts.

## [0.1.0]

### Added

- The app: Next.js 16, React 19, TypeScript and Tailwind 4 with shadcn/ui
  components.
- Sign-in with a cache bearer token, kept in an encrypted, `httpOnly`
  iron-session cookie. A server-side proxy at
  `/api/clusters/[clusterId]/{api,mgmt}/[...path]` attaches the token, so
  the browser never holds it.
- `/topology`: members, hash ring and heartbeat figures, polled every 2
  seconds (every 30 in a background tab).
- Cross-origin protection for requests that change something:
  `Sec-Fetch-Site`, with a comparison of `Origin` and `Host` where the
  browser does not send it.

[0.6.0]: https://github.com/hyp3rd/hypercache-monitor/releases/tag/v0.6.0
[0.5.0]: https://github.com/hyp3rd/hypercache-monitor/releases/tag/v0.5.0
[0.4.0]: https://github.com/hyp3rd/hypercache-monitor/releases/tag/v0.4.0
[0.3.0]: https://github.com/hyp3rd/hypercache-monitor/releases/tag/v0.3.0
[0.2.0]: https://github.com/hyp3rd/hypercache-monitor/releases/tag/v0.2.0
[0.1.0]: https://github.com/hyp3rd/hypercache-monitor/releases/tag/v0.1.0
