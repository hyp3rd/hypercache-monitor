/**
 * Whether a polled query's last attempt failed. A query that has never
 * succeeded goes back to "pending" each time it tries again, which would
 * make the screen swing between its error and its loading state on every
 * poll; this holds on to the failure until an attempt succeeds.
 */
export function isFailing(query: {
  isError: boolean;
  data: unknown;
  errorUpdateCount: number;
}): boolean {
  return (
    query.isError || (query.data === undefined && query.errorUpdateCount > 0)
  );
}
