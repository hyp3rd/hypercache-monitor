// Runs a large batch as a series of smaller requests, handing each
// request's results to the caller as it returns.
//
// One request at a time on purpose: the progress reported is then exact,
// and a failure belongs to one known chunk.

export const DEFAULT_CHUNK_SIZE = 1000;

export interface ChunkProgress {
  /** Starts at 1: the chunk that just finished. */
  chunkIndex: number;
  totalChunks: number;
  /** Items sent so far, over all finished chunks. */
  itemsProcessed: number;
  itemsTotal: number;
}

export interface RunChunkedOptions<TItem, TResult> {
  /** An empty list resolves at once, after one progress call of 0 of 0. */
  items: readonly TItem[];
  /** Items per request. Defaults to 1000. */
  chunkSize?: number;
  /** Sends one chunk and returns that request's results. */
  fetcher: (chunk: TItem[]) => Promise<TResult[]>;
  /** Called after each chunk that succeeded, with its results. */
  onChunkResults?: (rows: TResult[]) => void;
  /** Called after each chunk that succeeded, with the totals so far. */
  onProgress?: (progress: ChunkProgress) => void;
  /**
   * Stops the run before the next request. A request already under way is
   * not interrupted: the signal is not passed to `fetcher`.
   */
  signal?: AbortSignal;
}

export interface ChunkedRunResult<TResult> {
  results: TResult[];
  /**
   * False when the signal stopped the run early; `results` then holds
   * what the finished chunks returned.
   */
  completed: boolean;
}

/**
 * Sends `items` in chunks, one request at a time. An error from `fetcher`
 * ends the run and is thrown to the caller.
 */
export async function runChunked<TItem, TResult>(
  opts: RunChunkedOptions<TItem, TResult>,
): Promise<ChunkedRunResult<TResult>> {
  const chunkSize = opts.chunkSize ?? DEFAULT_CHUNK_SIZE;
  if (chunkSize < 1 || !Number.isInteger(chunkSize)) {
    throw new Error(
      `runChunked: chunkSize must be a positive integer, got ${chunkSize}`,
    );
  }

  const totalChunks = Math.ceil(opts.items.length / chunkSize);
  const results: TResult[] = [];

  if (opts.items.length === 0) {
    opts.onProgress?.({
      chunkIndex: 0,
      totalChunks: 0,
      itemsProcessed: 0,
      itemsTotal: 0,
    });
    return { results, completed: true };
  }

  for (let i = 0; i < totalChunks; i++) {
    if (opts.signal?.aborted) {
      return { results, completed: false };
    }
    const start = i * chunkSize;
    const slice = opts.items.slice(start, start + chunkSize) as TItem[];
    const rows = await opts.fetcher(slice);
    results.push(...rows);
    opts.onChunkResults?.(rows);
    opts.onProgress?.({
      chunkIndex: i + 1,
      totalChunks,
      itemsProcessed: Math.min((i + 1) * chunkSize, opts.items.length),
      itemsTotal: opts.items.length,
    });
  }

  return { results, completed: true };
}
