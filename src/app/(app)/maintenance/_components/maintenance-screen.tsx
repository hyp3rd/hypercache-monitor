"use client";

import { Notice, Page, PageHeader, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { runControl, type ControlOp } from "@/lib/api/control";
import { useCluster } from "@/lib/cluster/context";
import { useConfig, useKeyCount } from "@/lib/cluster/queries";
import {
  asSentence,
  formatClock,
  formatCount,
  formatGoDuration,
} from "@/lib/format";
import { queryKeys } from "@/lib/query/keys";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function MaintenanceScreen() {
  const { id: clusterId, scopes } = useCluster();
  const config = useConfig(clusterId);
  const isAdmin = scopes.includes("admin");
  const [clearing, setClearing] = useState(false);

  const expiryEvery = config.data
    ? ` The cache does this on its own every ${formatGoDuration(config.data.expirationInterval)}.`
    : "";

  return (
    <Page narrow>
      <PageHeader title="Maintenance">
        Operations that change the cache outside its normal schedule.
      </PageHeader>

      {!isAdmin ? (
        <Notice
          level="neutral"
          className="mb-6"
        >
          These operations need the admin scope, which your token does not have
          on this cluster.
        </Notice>
      ) : null}

      <Panel className="divide-y">
        <Operation
          op="trigger-expiration"
          title="Remove expired items now"
          action="Run expiry pass"
          done="Expiry pass requested"
          disabled={!isAdmin}
        >
          Asks the node this monitor talks to for an expiry pass: items past
          their time to live are removed without waiting for the next scheduled
          pass. Nothing that is still valid is touched.
          {expiryEvery}
        </Operation>

        <Operation
          op="evict"
          title="Run eviction now"
          action="Run eviction pass"
          done="Eviction pass requested"
          disabled={!isAdmin}
        >
          Asks the same node for an eviction pass, which removes items only
          while the node holds more than its capacity. A distributed cache keeps
          within its capacity as it writes, so there this changes nothing.
        </Operation>

        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 p-4 sm:p-5">
          <div className="max-w-[62ch] min-w-0">
            <h2 className="font-semibold">Clear the cache</h2>
            <p className="text-muted-foreground mt-1">
              Deletes every key on every node of the cluster. It cannot be
              undone.
            </p>
          </div>
          <Button
            variant="destructive"
            disabled={!isAdmin}
            onClick={() => setClearing(true)}
          >
            Clear the cache
          </Button>
        </div>
      </Panel>

      {clearing ? <ClearDialog onClose={() => setClearing(false)} /> : null}
    </Page>
  );
}

/** An operation that is safe to run at any time, so it asks no question. */
function Operation({
  op,
  title,
  action,
  done,
  disabled,
  children,
}: {
  op: ControlOp;
  title: string;
  action: string;
  /** Said once the cache has accepted the request. */
  done: string;
  disabled: boolean;
  children: ReactNode;
}) {
  const { id: clusterId } = useCluster();
  const [lastRun, setLastRun] = useState<number | null>(null);

  const mutation = useMutation({
    mutationFn: () => runControl(clusterId, op),
    onSuccess: () => {
      setLastRun(Date.now());
      toast.success(done);
    },
    onError: (error) => {
      toast.error(`${title} did not start`, {
        description: asSentence(error.message),
      });
    },
  });

  return (
    <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 p-4 sm:p-5">
      <div className="max-w-[62ch] min-w-0">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-muted-foreground mt-1">{children}</p>
      </div>
      <div className="flex flex-col items-end gap-1">
        <Button
          variant="outline"
          disabled={disabled || mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending ? "Requesting" : action}
        </Button>
        <p
          className="text-muted-foreground tabular text-[0.8125rem]"
          aria-live="polite"
        >
          {lastRun !== null ? `Requested at ${formatClock(lastRun)}` : ""}
        </p>
      </div>
    </div>
  );
}

function ClearDialog({ onClose }: { onClose: () => void }) {
  const { id: clusterId, name } = useCluster();
  const queryClient = useQueryClient();
  const keys = useKeyCount(clusterId);
  const id = useId();
  const [typed, setTyped] = useState("");

  const mutation = useMutation({
    mutationFn: () => runControl(clusterId, "clear"),
    onSuccess: () => {
      toast.success("The cache is empty", {
        description: `Every node of ${name} has dropped its keys.`,
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.cluster(clusterId),
      });
      onClose();
    },
    onError: (error) => {
      toast.error("The cache was not cleared", {
        description: asSentence(error.message),
      });
    },
  });

  const confirmed = typed.trim() === name;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (confirmed) mutation.mutate();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Clear {name}?</DialogTitle>
          <DialogDescription>
            {keys.data
              ? `This deletes all ${formatCount(keys.data.total)} ${keys.data.total === 1 ? "key" : "keys"} on every node.`
              : "This deletes every key on every node."}{" "}
            It cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={onSubmit}
          className="grid gap-4"
        >
          <div className="grid gap-1.5">
            <Label htmlFor={id}>
              Type the cluster&apos;s name, {name}, to confirm
            </Label>
            <Input
              id={id}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={mutation.isPending}
            >
              Keep the keys
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={!confirmed || mutation.isPending}
            >
              {mutation.isPending ? "Clearing" : "Clear the cache"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
