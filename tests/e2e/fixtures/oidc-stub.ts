import { generateKeyPair, exportJWK, SignJWT } from "jose";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { STUB_VALID_TOKEN } from "./cache-stub";

type GeneratedKey = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

// A minimal OpenID Connect identity provider: discovery, keys, an
// authorize endpoint that answers at once with a code for the same fixed
// user, and a token endpoint. It lets the suite walk the whole sign-in
// redirect without a real provider.
//
// The access token it issues is the cache stub's token, because the cache
// stub identifies tokens by their text and does not verify signatures.
// The port is fixed: the app under test gets the issuer URL through its
// environment before the stub exists.

export const OIDC_STUB_PORT = 3411;
export const OIDC_STUB_ISSUER = `http://127.0.0.1:${OIDC_STUB_PORT}`;
export const OIDC_STUB_CLIENT_ID = "hypercache-monitor-test";
export const OIDC_STUB_CLIENT_SECRET = "test-client-secret";

/** The user every sign-in resolves to. */
export const OIDC_STUB_IDENTITY = "ops@oidc.test";

export interface OIDCStubHandle {
  issuer: string;
  clientId: string;
  clientSecret: string;
  identity: string;
  close: () => Promise<void>;
}

interface ServerState {
  privateKey: GeneratedKey;
  publicJwk: Awaited<ReturnType<typeof exportJWK>>;
  /** Issued codes and the redirect URI each is bound to. */
  codes: Map<string, { redirectUri: string; state?: string }>;
}

export async function startOIDCStub(): Promise<OIDCStubHandle> {
  const { privateKey, publicKey } = await generateKeyPair("RS256", {
    extractable: true,
  });
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = "oidc-stub-key-1";
  publicJwk.alg = "RS256";
  publicJwk.use = "sig";

  const state: ServerState = { privateKey, publicJwk, codes: new Map() };

  const server = createServer((req, res) => {
    handle(req, res, state).catch((err) => {
      console.error("[oidc-stub] handler error:", err);
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
      }
      res.end(JSON.stringify({ error: "internal" }));
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(OIDC_STUB_PORT, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  return {
    issuer: OIDC_STUB_ISSUER,
    clientId: OIDC_STUB_CLIENT_ID,
    clientSecret: OIDC_STUB_CLIENT_SECRET,
    identity: OIDC_STUB_IDENTITY,
    close: () => closeServer(server),
  };
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  state: ServerState,
): Promise<void> {
  const url = new URL(req.url ?? "/", OIDC_STUB_ISSUER);

  if (
    req.method === "GET" &&
    url.pathname === "/.well-known/openid-configuration"
  ) {
    discovery(res);
    return;
  }

  if (req.method === "GET" && url.pathname === "/jwks") {
    jwks(res, state);
    return;
  }

  if (req.method === "GET" && url.pathname === "/authorize") {
    authorize(res, url, state);
    return;
  }

  if (req.method === "POST" && url.pathname === "/token") {
    await token(req, res, state);
    return;
  }

  if (req.method === "GET" && url.pathname === "/userinfo") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({ sub: OIDC_STUB_IDENTITY, email: OIDC_STUB_IDENTITY }),
    );
    return;
  }

  // auth.js calls the advertised end-session endpoint on sign-out.
  if (req.method === "GET" && url.pathname === "/end-session") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("logged out");
    return;
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
}

function discovery(res: ServerResponse): void {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      issuer: OIDC_STUB_ISSUER,
      authorization_endpoint: `${OIDC_STUB_ISSUER}/authorize`,
      token_endpoint: `${OIDC_STUB_ISSUER}/token`,
      userinfo_endpoint: `${OIDC_STUB_ISSUER}/userinfo`,
      jwks_uri: `${OIDC_STUB_ISSUER}/jwks`,
      end_session_endpoint: `${OIDC_STUB_ISSUER}/end-session`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      scopes_supported: ["openid", "profile", "email"],
      token_endpoint_auth_methods_supported: [
        "client_secret_post",
        "client_secret_basic",
      ],
    }),
  );
}

function jwks(res: ServerResponse, state: ServerState): void {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ keys: [state.publicJwk] }));
}

function authorize(res: ServerResponse, url: URL, state: ServerState): void {
  const redirectUri = url.searchParams.get("redirect_uri");
  const responseType = url.searchParams.get("response_type");
  const requestState = url.searchParams.get("state") ?? undefined;

  if (redirectUri === null || responseType !== "code") {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "invalid_request" }));
    return;
  }

  // The code is bound to the redirect URI, which /token checks, as a
  // real provider does.
  const code = randomCode();
  state.codes.set(code, { redirectUri, state: requestState });

  const back = new URL(redirectUri);
  back.searchParams.set("code", code);
  if (requestState !== undefined) {
    back.searchParams.set("state", requestState);
  }
  res.writeHead(302, { location: back.toString() });
  res.end();
}

async function token(
  req: IncomingMessage,
  res: ServerResponse,
  state: ServerState,
): Promise<void> {
  const body = await collectBody(req);
  const params = new URLSearchParams(body.toString("utf-8"));
  const code = params.get("code");
  const redirectUri = params.get("redirect_uri");
  const grantType = params.get("grant_type");

  if (grantType !== "authorization_code" || code === null) {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "invalid_request" }));
    return;
  }

  const bound = state.codes.get(code);
  if (bound === undefined || bound.redirectUri !== redirectUri) {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "invalid_grant" }));
    return;
  }
  state.codes.delete(code);

  const now = Math.floor(Date.now() / 1000);
  const idToken = await new SignJWT({ email: OIDC_STUB_IDENTITY })
    .setProtectedHeader({ alg: "RS256", kid: "oidc-stub-key-1" })
    .setSubject(OIDC_STUB_IDENTITY)
    .setIssuer(OIDC_STUB_ISSUER)
    .setAudience(OIDC_STUB_CLIENT_ID)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(state.privateKey);

  res.writeHead(200, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      access_token: STUB_VALID_TOKEN,
      id_token: idToken,
      token_type: "Bearer",
      expires_in: 3600,
      scope: "openid profile email",
    }),
  );
}

function randomCode(): string {
  return globalThis.crypto.randomUUID();
}

function collectBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}
