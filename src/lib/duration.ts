// The cache takes a TTL as a Go duration: one or more number-and-unit
// pairs such as `30s`, `2h30m` or `1.5h`.

const GO_DURATION = /^(\d+(\.\d+)?(ns|us|µs|ms|s|m|h))+$/;

export function isGoDuration(text: string): boolean {
  return GO_DURATION.test(text);
}

/** The time a key has left, as a TTL that keeps roughly the same expiry. */
export function remainingAsGoDuration(ms: number): string {
  return `${Math.max(1, Math.floor(ms / 1000))}s`;
}
