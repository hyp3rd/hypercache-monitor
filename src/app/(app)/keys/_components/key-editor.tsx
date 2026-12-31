"use client";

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
import { Textarea } from "@/components/ui/textarea";
import { putKey, type ItemEnvelope } from "@/lib/api/keys";
import { useCluster } from "@/lib/cluster/context";
import { isGoDuration } from "@/lib/duration";
import { asSentence, formatBytes, formatCount } from "@/lib/format";
import { bodyToStore, editorDefaults } from "@/lib/keys/edit";
import { queryKeys } from "@/lib/query/keys";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";

// The cache serves the key list at /v1/cache/keys, so no key can have
// this name.
const RESERVED_KEY = "keys";

/** Creates a key, or replaces the value and expiry of an existing one. */
export function KeyEditor({
  mode,
  keyName = "",
  item,
  onClose,
  onStored,
}: {
  mode: "create" | "edit";
  keyName?: string;
  /** The key as it is now, when editing. */
  item?: ItemEnvelope;
  onClose: () => void;
  onStored: (key: string) => void;
}) {
  const { id: clusterId } = useCluster();
  const queryClient = useQueryClient();
  const id = useId();

  const [initial] = useState(() => editorDefaults(item));

  const [key, setKey] = useState(keyName);
  const [text, setText] = useState(initial.text);
  const [file, setFile] = useState<File | null>(null);
  const [ttl, setTtl] = useState(initial.ttl);
  const [problem, setProblem] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      putKey({
        clusterId,
        // The name exactly as given: trimming it would address another key.
        key,
        body: bodyToStore({ file, text, original: initial.original }),
        ttl: ttl.trim(),
      }),
    onSuccess: (result) => {
      toast.success(mode === "create" ? "Key stored" : "Changes saved", {
        description: `${formatCount(result.bytes)} ${result.bytes === 1 ? "byte" : "bytes"} on ${result.owners.join(", ")}.`,
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.cluster(clusterId),
      });
      onStored(result.key);
    },
    onError: (error) => setProblem(asSentence(error.message)),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (key === "") {
      setProblem("Give the key a name.");
    } else if (key === RESERVED_KEY) {
      setProblem(
        `The cache keeps the name "${RESERVED_KEY}" for its key list. Choose another.`,
      );
    } else if (ttl.trim() !== "" && !isGoDuration(ttl.trim())) {
      setProblem(
        "Write the time to live as a number and a unit, such as 30s, 5m or 2h30m.",
      );
    } else {
      setProblem(null);
      mutation.mutate();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "New key" : "Edit key"}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Storing under a name that exists replaces that key."
              : "Saving replaces the value and the expiry on every node that holds the key."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={onSubmit}
          className="grid gap-4"
        >
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-key`}>Key</Label>
            <Input
              id={`${id}-key`}
              value={key}
              onChange={(event) => setKey(event.target.value)}
              readOnly={mode === "edit"}
              autoFocus={mode === "create" && keyName === ""}
              autoComplete="off"
              spellCheck={false}
              placeholder="user:0042"
              className="font-mono read-only:bg-muted"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-value`}>Value</Label>
            {file !== null ? (
              <p className="bg-muted flex items-center justify-between gap-3 rounded-md px-3 py-2">
                <span className="min-w-0 truncate">
                  <span className="font-mono">{file.name}</span>
                  <span className="text-muted-foreground">
                    , {formatBytes(file.size)}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setFile(null)}
                >
                  Type text instead
                </Button>
              </p>
            ) : (
              <Textarea
                id={`${id}-value`}
                value={text}
                onChange={(event) => setText(event.target.value)}
                autoFocus={mode === "edit" || keyName !== ""}
                spellCheck={false}
                placeholder={
                  initial.original !== null
                    ? "The current value is binary and is kept unless you type text here or choose a file."
                    : "Text or JSON"
                }
                className="max-h-[40vh] min-h-32 font-mono"
              />
            )}
            <label className="text-muted-foreground text-[0.8125rem]">
              <span className="text-foreground cursor-pointer underline underline-offset-4">
                Use a file as the value
              </span>
              <input
                type="file"
                className="sr-only"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-ttl`}>Time to live</Label>
            <Input
              id={`${id}-ttl`}
              value={ttl}
              onChange={(event) => setTtl(event.target.value)}
              aria-describedby={`${id}-ttl-hint`}
              autoComplete="off"
              spellCheck={false}
              placeholder="No expiry"
              className="max-w-48 font-mono"
            />
            <p
              id={`${id}-ttl-hint`}
              className="text-muted-foreground text-[0.8125rem]"
            >
              {initial.ttl !== ""
                ? "Filled in with the time the key has left. Empty it to keep the key until it is deleted."
                : "For example 30s, 5m or 2h30m. Leave empty to keep the key until it is deleted."}
            </p>
          </div>

          {problem !== null ? (
            <p
              role="alert"
              className="border-critical rounded-md border px-3 py-2"
            >
              {problem}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending}
            >
              {mutation.isPending
                ? "Storing"
                : mode === "create"
                  ? "Store key"
                  : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
