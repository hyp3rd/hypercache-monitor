import type { NextConfig } from "next";

// BASE_URL serves the app under a path prefix, such as /monitor behind a
// shared ingress. It is read at build time.
const baseURL = process.env.BASE_URL ?? "/";
const basePath = baseURL === "/" ? "" : baseURL.replace(/\/$/, "");

const config: NextConfig = {
  output: "standalone",
  basePath,
  // Next does not prefix `fetch`, `EventSource` or plain links. The app
  // does that itself (src/lib/url/base-path.ts) and needs the value.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  reactStrictMode: true,
  typedRoutes: true,
  // Addresses of screens that were renamed, so old bookmarks still land.
  redirects: async () => [
    { source: "/topology", destination: "/", permanent: true },
    { source: "/admin", destination: "/maintenance", permanent: true },
    { source: "/auth-info", destination: "/access", permanent: true },
    { source: "/spec", destination: "/reference", permanent: true },
  ],
};

export default config;
