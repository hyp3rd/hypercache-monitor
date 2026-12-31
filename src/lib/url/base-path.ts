// The path prefix the app is served under, from BASE_URL at build time
// (see next.config.ts); empty at the root. Next adds it to its own links
// and redirects, but not to `fetch`, `EventSource` or a plain `<a>`.
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** An address of this app as the browser has to request it. */
export function withBasePath(path: string): string {
  return `${BASE_PATH}${path}`;
}
