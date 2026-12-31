// The server's environment, validated once. Settings are read from
// `serverEnv` and not from `process.env`, so that a missing or malformed
// value stops the server when it starts instead of surfacing in the
// middle of a request.
import "server-only";
import { z } from "zod";

const schema = z
  .object({
    // The clusters come from a YAML file, or from the two URL variables
    // below for a single cluster. The loader in `src/lib/clusters`
    // requires one of the two and prefers the file.
    HYPERCACHE_MONITOR_CLUSTERS: z
      .string()
      .optional()
      .describe(
        "Path to a YAML file defining the cluster registry (see clusters.example.yaml). " +
          "When set, this overrides HYPERCACHE_API_URL/HYPERCACHE_MGMT_URL.",
      ),

    HYPERCACHE_API_URL: z
      .string()
      .url()
      .optional()
      .describe(
        "Single-cluster fallback: client API base URL (e.g. http://cache:8080)",
      ),
    HYPERCACHE_MGMT_URL: z
      .string()
      .url()
      .optional()
      .describe(
        "Single-cluster fallback: management HTTP base URL (e.g. http://cache:8081)",
      ),

    // Seals the session cookie.
    IRON_SESSION_SECRET: z
      .string()
      .min(
        32,
        "IRON_SESSION_SECRET must be >=32 chars; generate with `openssl rand -base64 48`",
      ),

    // Change it only when several instances share one hostname.
    IRON_SESSION_COOKIE_NAME: z.string().default("hcm_session"),

    // Set by Next.js. Decides whether the session cookie is marked Secure
    // when AUTH_URL is not set.
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),

    // Sign-in through an OpenID Connect provider. It is on when
    // AUTH_OIDC_ISSUER is set, and then needs the client ID, the client
    // secret and AUTH_SECRET as well: a partial configuration would show
    // a sign-in button that fails when clicked, so it is rejected below.
    // One provider serves every cluster.
    AUTH_OIDC_ISSUER: z
      .string()
      .url()
      .optional()
      .describe(
        "OIDC IdP issuer URL (the discovery doc lives at <issuer>/.well-known/openid-configuration).",
      ),
    AUTH_OIDC_CLIENT_ID: z
      .string()
      .min(1)
      .optional()
      .describe("OAuth2 client ID registered at the IdP."),
    AUTH_OIDC_CLIENT_SECRET: z
      .string()
      .min(1)
      .optional()
      .describe("OAuth2 client secret registered at the IdP."),
    AUTH_OIDC_SCOPES: z
      .string()
      .default("openid profile email")
      .describe(
        "Space-separated scopes requested at /authorize. Standard OIDC: openid profile email.",
      ),
    AUTH_OIDC_PROVIDER_NAME: z
      .string()
      .default("Identity Provider")
      .describe(
        "Display name for the OIDC provider in the login UI ('Sign in with <name>').",
      ),
    AUTH_SECRET: z
      .string()
      .min(
        32,
        "AUTH_SECRET must be >=32 chars; generate with `openssl rand -base64 48`",
      )
      .optional()
      .describe(
        "auth.js JWT-session signing secret. Required when OIDC is enabled.",
      ),
    AUTH_URL: z
      .string()
      .url()
      .optional()
      .describe(
        "Canonical public URL of the monitor (e.g. https://monitor.example.com). " +
          "Required when AUTH_OIDC_ISSUER is set AND NODE_ENV=production — auth.js uses it to build the OIDC redirect_uri sent to the IdP. " +
          "Without it, auth.js falls back to the request `Host` header, which is the listener bind address (`0.0.0.0:3000`) under Next.js standalone mode.",
      ),
  })
  .superRefine((env, ctx) => {
    // OIDC is on when the issuer is set, and the settings below are then
    // required.
    if (env.AUTH_OIDC_ISSUER === undefined) {
      return;
    }

    const required: Array<[string, string | undefined]> = [
      ["AUTH_OIDC_CLIENT_ID", env.AUTH_OIDC_CLIENT_ID],
      ["AUTH_OIDC_CLIENT_SECRET", env.AUTH_OIDC_CLIENT_SECRET],
      ["AUTH_SECRET", env.AUTH_SECRET],
    ];

    for (const [name, value] of required) {
      if (value === undefined || value === "") {
        ctx.addIssue({
          code: "custom",
          path: [name],
          message: `${name} is required when AUTH_OIDC_ISSUER is set (OIDC enabled)`,
        });
      }
    }

    // In production auth.js needs the public URL to build the
    // redirect_uri it sends to the provider. Left to work it out from
    // the request, it would use the address the server listens on behind
    // the proxy, and the provider would refuse the sign-in.
    if (env.NODE_ENV === "production" && env.AUTH_URL === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTH_URL"],
        message:
          "AUTH_URL is required in production when AUTH_OIDC_ISSUER is set; " +
          "set it to the canonical public URL of the monitor (e.g. https://monitor.example.com)",
      });
    }
  });

// `next build` imports every route to collect page data, which evaluates
// this module, and an image is built without its runtime settings.
// Validation is therefore skipped during the build; a server validates
// when it starts.
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

function loadEnv(): z.infer<typeof schema> {
  if (isBuildPhase) {
    return process.env as unknown as z.infer<typeof schema>;
  }
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names every failing variable but never its value, which may be a
    // secret.
    const issues = parsed.error.issues
      .map((i) => {
        const name = i.path.join(".");
        return process.env[name] === undefined
          ? `  - ${name} is not set`
          : `  - ${name}: ${i.message}`;
      })
      .join("\n");
    throw new Error(
      `Invalid environment for hypercache-monitor:\n${issues}\n` +
        "Set these in the environment or in .env.local. For local development, " +
        "`make dev` writes an .env.local when there is none.",
    );
  }
  return parsed.data;
}

export const serverEnv = loadEnv();
