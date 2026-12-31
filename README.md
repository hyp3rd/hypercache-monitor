# HyperCache Monitor

A web console for operating [HyperCache](https://github.com/hyp3rd/hypercache)
clusters. It shows whether a cluster is healthy, where each key lives and what
it holds, and what the nodes are doing, and it runs the few maintenance
operations the cache offers.

## Screens

| Screen      | Path           | What it is for                                                                                                                                                   |
| ----------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cluster     | `/`            | Health in one sentence, the hash ring with one track per node, the node table, the cluster's settings, and live rates. Type a key to see which nodes hold it.    |
| Keys        | `/keys`        | Every key of the cluster, filtered by prefix or glob. Selecting one shows its value (JSON, text, hex, base64), expiry, version and owners. Create, edit, delete. |
| Metrics     | `/metrics`     | Rates over the last 15 minutes as charts, then every counter the node reports, grouped and explained. Counters at zero are hidden until asked for.               |
| Bulk        | `/bulk`        | Read, write (from CSV) or delete many keys. Work goes out in requests of 1,000 keys and can be stopped.                                                          |
| Maintenance | `/maintenance` | Run an expiry or eviction pass, or clear the cache. Needs the `admin` scope.                                                                                     |
| API         | `/reference`   | The cluster's own OpenAPI document, rendered: every operation with its parameters, body and responses.                                                           |
| Access      | `/access`      | Who you are signed in as and which scopes your token has. Reached from the account menu.                                                                         |

`Cmd+K` or `Ctrl+K` opens a palette that jumps to a screen, opens a key by
name, switches cluster or theme. `/` focuses the key filter on the Keys
screen.

## How it talks to the cache

```text
┌─────────┐  session cookie  ┌─────────────────┐  bearer token  ┌────────────────────┐
│ Browser │ ───────────────▶ │ Monitor         │ ─────────────▶ │ HyperCache node    │
│         │                  │ (Next.js server)│                │  client API        │
└─────────┘                  └─────────────────┘                │  management API    │
                                                                └────────────────────┘
```

The browser never talks to the cache and never holds the token:

- The token is checked against the cluster at sign-in and then kept in an
  encrypted, `httpOnly` cookie ([iron-session](https://github.com/vvo/iron-session)).
- Every request to the cache goes through
  [`src/lib/api/proxy.ts`](src/lib/api/proxy.ts), which requires a session,
  checks the scope a route needs, refuses cross-origin writes, and attaches
  the token.
- [`src/proxy.ts`](src/proxy.ts) sends a visitor without a session to
  `/login` before any screen renders.

The monitor is configured with one client API address and one management
address per cluster, so it speaks to one node. Membership, the ring and the
key list are cluster-wide either way. The counters on the Metrics screen
are that one node's.

## Quick start

You need Node 26 (see [`.nvmrc`](.nvmrc)) and a HyperCache cluster. For a
local five-node cluster, clone the cache repository next to this one and run
`make start-dev-scaled`.

```bash
npm ci
make start-dev-scaled    # or use a cluster you already have
make dev                 # http://localhost:3000
```

The first `make dev` writes a git-ignored `.env.local` that points at the
local cluster and holds a generated session secret. Edit it to use another
cluster; variables set in the shell win over it.

Sign in with a bearer token of the cluster (`dev-token` for the local
cluster above).

To try single sign-on without setting up an identity provider,
[`examples/oidc/`](examples/oidc/) starts a cache cluster, a Keycloak with
three test users and the monitor with `make start-oidc`.

## Configuration

Environment variables are validated when the server starts
([`src/env/server.ts`](src/env/server.ts)); it does not start with a missing
or malformed value.

| Variable                      | Needed                | Meaning                                                                                                        |
| ----------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `IRON_SESSION_SECRET`         | always                | Key for the session cookie, at least 32 characters. `openssl rand -base64 48` makes one.                       |
| `HYPERCACHE_MONITOR_CLUSTERS` | this, or the next two | Path to a clusters file (below).                                                                               |
| `HYPERCACHE_API_URL`          | without a file        | The client API address of a node. With the next variable it defines a single cluster named `default`.          |
| `HYPERCACHE_MGMT_URL`         | without a file        | The management address of the same node.                                                                       |
| `IRON_SESSION_COOKIE_NAME`    | no                    | Cookie name, `hcm_session` by default.                                                                         |
| `BASE_URL`                    | no, at build time     | Serves the app under a path prefix such as `/monitor`.                                                         |
| `AUTH_OIDC_ISSUER`            | for single sign-on    | Issuer URL of the identity provider. Setting it turns single sign-on on and makes the next three required.     |
| `AUTH_OIDC_CLIENT_ID`         | with the issuer       | OAuth client ID.                                                                                               |
| `AUTH_OIDC_CLIENT_SECRET`     | with the issuer       | OAuth client secret.                                                                                           |
| `AUTH_SECRET`                 | with the issuer       | Signing key for the sign-on session, at least 32 characters.                                                   |
| `AUTH_URL`                    | with it in production | Public URL of the monitor, such as `https://monitor.example.com`. The redirect back from the provider uses it. |
| `AUTH_OIDC_SCOPES`            | no                    | Scopes to request, `openid profile email` by default.                                                          |
| `AUTH_OIDC_PROVIDER_NAME`     | no                    | The name on the sign-in button.                                                                                |

If both a clusters file and the URL pair are set, the file wins.

### Clusters file

One monitor can serve several clusters. Point `HYPERCACHE_MONITOR_CLUSTERS`
at a YAML file like [`clusters.example.yaml`](clusters.example.yaml):

```yaml
default:
  name: "Local cluster"
  apiBaseUrl: "http://cache:8080"
  mgmtBaseUrl: "http://cache:8081"
prod-eu:
  name: "Production EU"
  hosts: ["monitor-eu.example.com"]
  apiBaseUrl: "https://cache-eu.example.com"
  mgmtBaseUrl: "https://cache-eu.example.com:8081"
```

- A cluster ID may use letters, digits, `_` and `-`.
- Each cluster has its own token, so each needs its own sign-in. Switching
  to a cluster you have not signed in to takes you to the sign-in page for
  it.
- `hosts` is optional. A visitor who opens the sign-in page on one of these
  host names gets that cluster preselected. It decides nothing else.
- The file is read again within two seconds of a change. A file that does
  not parse is logged and the last good version stays in use.

### Single sign-on

With `AUTH_OIDC_ISSUER` set, the sign-in page offers the identity provider
next to the token field. The provider's access token is used as the bearer
token, so the cache must be set up to verify tokens from the same issuer.
The monitor refreshes the token shortly before it expires and, on sign-out,
also ends the session at the provider.

## Working with different cache versions

The monitor reads the cache's answers tolerantly, so that the two can be
upgraded separately:

- A member state it does not know is shown as "Unknown".
- A metric the cache does not report is marked "Not reported" instead of
  failing the screen; one the monitor has no description for is listed
  under its raw name.
- Sign-in needs the cache's `GET /v1/me`, which says who a token belongs
  to and what it may do.

## Security notes

- The session cookie is `httpOnly`, `SameSite=Lax`, valid for eight hours,
  and `Secure` when `AUTH_URL` is `https` (or, without `AUTH_URL`, in
  production).
- The session exists only in that cookie; there is no server-side store.
  Signing out clears it in the browser.
- Requests that change something are accepted only from the monitor's own
  origin (`Sec-Fetch-Site`, or `Origin` against `Host` where the browser
  does not send it).
- Redirects are built from the `Host` and `X-Forwarded-*` headers. Run the
  monitor behind a proxy that sets them, and set `AUTH_URL`.
- Scopes are checked twice: by the monitor before a request leaves, and by
  the cache.

## Development

Next.js 16 (App Router) with React 19, Tailwind CSS 4, Radix primitives,
TanStack Query and Table, zod, iron-session and auth.js. Charts and the
ring are plain SVG.

### TypeScript

Two TypeScript versions are installed side by side, the way the TypeScript 7
release notes describe:

- `tsc`, and so `make typecheck`, is TypeScript 7, the native compiler. It
  is installed under the alias `@typescript/native`.
- The package named `typescript` is `@typescript/typescript6`. ESLint
  (typescript-eslint) needs TypeScript's programming interface, which
  TypeScript 7 does not ship, and `next build` runs the compiler of
  whatever package is named `typescript` for its own check.

So the code is checked by both. Once typescript-eslint supports TypeScript
7, the two entries can become a plain `typescript@^7`.

### Checks

| Command          | What it runs                                                     |
| ---------------- | ---------------------------------------------------------------- |
| `make ci`        | The pre-commit hooks, then the next six rows in order.           |
| `make fmt-check` | Prettier.                                                        |
| `make lint`      | ESLint.                                                          |
| `make typecheck` | `tsc --noEmit`.                                                  |
| `make test`      | Unit and component tests (Vitest).                               |
| `make sec`       | `npm audit` for high and critical findings.                      |
| `make build`     | The production build.                                            |
| `make e2e`       | End-to-end tests (Playwright, with axe accessibility checks).    |
| `make smoke`     | Scripts that call a live cluster directly and check its answers. |

The end-to-end tests run the app against small stand-ins for the cache and
for an identity provider ([`tests/e2e/fixtures/`](tests/e2e/fixtures/)), so
they need neither. `make smoke` is what checks the real wire format: run it
against a cluster after upgrading the cache.

### Layout

```text
src/
  app/
    (app)/            the screens, behind the session
    (auth)/login/     sign-in
    api/auth/         sign-in, sign-out, cluster switch, single sign-on callback
    api/clusters/     the proxy routes to the cache
  components/         shell, ring, charts, shared pieces; ui/ holds the primitives
  lib/
    api/              clients and schemas for the cache's two APIs
    auth/             session and single sign-on
    cluster/          health summary and the shared data hooks
    clusters/         the clusters file
    metrics/          metric catalog and the in-page history
    ring/             key hashing and the ring model
  env/                environment validation
  proxy.ts            sends signed-out visitors to sign-in
tests/e2e/            Playwright tests and their stand-in servers
scripts/tests/smoke/  checks against a live cluster
examples/oidc/        cache, Keycloak and monitor in one Compose stack
```

The ring on the Cluster screen is computed in the browser from the vnode
list the cache reports. [`src/lib/ring/`](src/lib/ring/) hashes keys with
XXH64 and walks the ring the way the cache does, so the owners it shows for
a key are the ones the cache would pick.

## License

[Mozilla Public License 2.0](LICENSE).

## Author

I'm a surfer, and a software architect with 15 years of experience designing
highly available distributed production systems and developing cloud-native
apps in public and private clouds. Feel free to connect with me on LinkedIn.

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/francesco-cosentino/)
