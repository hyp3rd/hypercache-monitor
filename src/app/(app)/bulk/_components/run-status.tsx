import { ErrorNote, Notice } from "@/components/page";
import { formatCount } from "@/lib/format";
import type { BatchRun } from "./use-batch-run";

/** How far a batch is, and how it ended if it did not finish. */
export function RunStatus<T>({
  run,
  noun,
}: {
  run: BatchRun<T>;
  /** What is being processed: "keys". */
  noun: string;
}) {
  const { progress } = run;
  const share =
    progress && progress.itemsTotal > 0
      ? progress.itemsProcessed / progress.itemsTotal
      : 0;

  return (
    <>
      {run.running && progress ? (
        <div>
          <div
            role="progressbar"
            aria-label="Progress"
            aria-valuemin={0}
            aria-valuemax={progress.itemsTotal}
            aria-valuenow={progress.itemsProcessed}
            className="bg-data/20 h-1.5 overflow-hidden rounded-full"
          >
            <div
              className="bg-data h-full rounded-full transition-[width]"
              style={{ width: `${share * 100}%` }}
            />
          </div>
          <p className="text-muted-foreground tabular mt-1.5 text-[0.8125rem]">
            {formatCount(progress.itemsProcessed)} of{" "}
            {formatCount(progress.itemsTotal)} {noun}, request{" "}
            {progress.chunkIndex} of {progress.totalChunks}. Leaving this screen
            stops the run after the request in flight.
          </p>
        </div>
      ) : null}

      {run.error !== null ? (
        <ErrorNote
          title="The run stopped on an error"
          error={`${run.error} Results up to that point are listed.`}
        />
      ) : run.stopped ? (
        <Notice level="neutral">
          Stopped. Requests that had already been sent were carried out, and
          their results are listed.
        </Notice>
      ) : null}
    </>
  );
}
