/**
 * An error answer from the cache or from this app's proxy. `code` is the
 * cache's own (`NOT_FOUND`, `DRAINING`, `FORBIDDEN`, ...), or `UNKNOWN`
 * when the answer did not carry one.
 */
export class CacheApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "CacheApiError";
    this.status = status;
    this.code = code;
  }
}

const MAX_TEXT_MESSAGE = 200;

/**
 * Turns a failed response into an error with the most specific message it
 * offers. The client API answers `{error, code}`, the management listener
 * `{error}` or plain text, and a proxy in between may answer with HTML.
 */
export async function readApiError(response: Response): Promise<CacheApiError> {
  const fallback = `HTTP ${response.status}`;
  const text = (await response.text().catch(() => "")).trim();

  try {
    const body: unknown = JSON.parse(text);
    if (typeof body === "object" && body !== null) {
      const { error, code } = body as { error?: unknown; code?: unknown };
      if (typeof error === "string" && error !== "") {
        return new CacheApiError(
          response.status,
          typeof code === "string" ? code : "UNKNOWN",
          error,
        );
      }
    }
  } catch {
    if (
      text !== "" &&
      text.length <= MAX_TEXT_MESSAGE &&
      !text.startsWith("<")
    ) {
      return new CacheApiError(response.status, "UNKNOWN", text);
    }
  }

  return new CacheApiError(response.status, "UNKNOWN", fallback);
}

/**
 * Tells apart the two failures that mean the page itself is out of date
 * and no request will succeed until that is dealt with: the session has
 * ended, or this tab shows a cluster the session has since moved away
 * from.
 */
export function sessionFault(
  error: unknown,
): "signed-out" | "cluster-changed" | null {
  if (!(error instanceof CacheApiError)) return null;
  if (error.status === 401) return "signed-out";
  if (error.code === "CLUSTER_MISMATCH") return "cluster-changed";
  return null;
}
