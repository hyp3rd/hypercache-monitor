# OIDC example

A stack that shows single sign-on working end to end: Keycloak as the
identity provider, a five-node HyperCache cluster that verifies Keycloak's
tokens, and the monitor signed in through both.

```bash
make start-oidc          # from the root of this repository
```

## What runs

| Service           | Built from                                               | Host ports                 | Role                                                                     |
| ----------------- | -------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------ |
| `keycloak`        | `quay.io/keycloak/keycloak:26.1`                         | 8080                       | Identity provider. Imports `keycloak/realm.json` on first start.         |
| `hypercache-1..5` | `cmd/hypercache-server/Dockerfile` in the cache checkout | 8081 to 8085, 9081 to 9085 | Cache cluster. Accepts Keycloak's tokens and the token `dev-token`.      |
| `monitor`         | The `Dockerfile` of this repository                      | 3000                       | The monitor, with single sign-on and the token form on its sign-in page. |

Ports 8081 to 8085 are the nodes' client APIs and 9081 to 9085 their
management listeners.

## Before the first start

1. Docker with the Compose plugin (`docker compose`).
1. The cache repository checked out beside this one:

   ```text
   hyp3rd/
   ├── hypercache/
   └── hypercache-monitor/
   ```

1. One line in `/etc/hosts`:

   ```text
   127.0.0.1   keycloak
   ```

   The monitor and the cache nodes reach Keycloak at
   `http://keycloak:8080` through Docker's network, and the monitor sends
   your browser to that same address to sign in. The cache compares the
   issuer in each token with that address exactly, so `localhost` cannot
   stand in for it. Without the line the browser cannot resolve
   `keycloak`.

## Run it

```bash
make start-oidc          # build the images and start everything
make oidc-logs           # follow the logs
make stop-oidc           # stop, keeping Keycloak's state
make clean-oidc          # stop and delete the volumes
```

The first start builds the cache and monitor images, which takes a few
minutes.

Then:

1. Open <http://localhost:3000/login>.
1. Choose **Sign in with Keycloak (dev)**.
1. Sign in as one of the users of the realm:

   | User     | Password | Scopes             | Can                                                    |
   | -------- | -------- | ------------------ | ------------------------------------------------------ |
   | `admin`  | `admin`  | read, write, admin | Everything, including the operations under Maintenance |
   | `ops`    | `ops`    | read, write        | Read, write and delete keys                            |
   | `viewer` | `viewer` | read               | Look at the cluster, its metrics and its keys          |

1. You land on the Cluster screen at `/`. The account menu shows the
   user's email address, which is what the cache takes as the identity
   (`HYPERCACHE_OIDC_IDENTITY_CLAIM`).

The token form on the sign-in page works too: `dev-token` is the cluster's
static token (`HYPERCACHE_AUTH_TOKEN` in the compose file).

## How it works

1. The sign-in button starts next-auth's redirect to Keycloak.
1. Keycloak signs the user in and redirects back with an access token.
1. The monitor's `/api/auth/oidc-callback` route asks the cluster's
   `/v1/me` who that token is. The cache verifies the token's signature,
   issuer and audience against Keycloak, and answers with the identity and
   the scopes.
1. The monitor stores the token, identity and scopes in its encrypted
   session cookie and from then on attaches the token to every request it
   forwards to the cache.

The cache tries its static tokens first and then the OIDC verifier, so
both kinds of token work against the same cluster.

The scopes come from Keycloak realm roles. A mapper in `realm.json` writes
them to the `cache_scopes` claim, which the cache reads because of
`HYPERCACHE_OIDC_SCOPE_CLAIM`. Without that variable the cache reads the
standard `scope` claim.

### Token refresh

Keycloak's access tokens last one hour in this realm. The monitor
refreshes a token when it is within 30 seconds of expiry, so a user stays
signed in for as long as Keycloak's own session lasts: at most 10 hours,
or 2 hours without activity. If a refresh fails, the monitor treats the
user as signed out and shows the sign-in page.

### Signing out

Signing out of the monitor also ends the session at Keycloak, through its
`end_session_endpoint`. The next sign-in asks for the password again.

## Changing the example

- **Another user.** Add it to the `users` array of `keycloak/realm.json`
  with `firstName`, `lastName` and an empty `requiredActions`, or Keycloak
  asks the user to complete a profile at first sign-in. The realm is
  imported only on the first start, so run
  `make clean-oidc && make start-oidc` afterwards.
- **Another identity provider.** Remove the `keycloak` service and set
  `AUTH_OIDC_ISSUER` on the monitor and `HYPERCACHE_OIDC_ISSUER` on the
  cache nodes to the provider's issuer. The provider must put the value of
  `HYPERCACHE_OIDC_AUDIENCE` in the `aud` claim of its access tokens.

## When it does not work

### The browser cannot find `keycloak`

`DNS_PROBE_FINISHED_NXDOMAIN` after choosing the sign-in button means the
`/etc/hosts` line is missing:

```sh
echo '127.0.0.1   keycloak' | sudo tee -a /etc/hosts
```

### Keycloak answers `Invalid scopes: openid profile email`

Keycloak's realm import does not create the standard client scopes. A
realm file must define `profile`, `email` and `web-origins` itself, as
`keycloak/realm.json` does. Keep them when you change the file.

### The monitor answers `OIDC token rejected by cluster`

The cache refused the token. The usual cause is the audience: Keycloak
does not put the client's ID in the `aud` claim of an access token by
default. The realm adds it with an audience mapper on the `cache-scopes`
client scope. With another provider, configure the same, or set
`HYPERCACHE_OIDC_AUDIENCE` to a value the provider already sends.

## Not for production

- The client secret, the session secret and the next-auth secret are
  written in this directory so that the example starts with one command.
  Replace all three in anything derived from it.
- Keycloak runs in development mode (`start-dev`), with its development
  database and over plain HTTP.
- The static token `dev-token` is enabled so that both ways of signing in
  can be compared. A cluster that uses OIDC only should not set
  `HYPERCACHE_AUTH_TOKEN`.
