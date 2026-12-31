"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { deleteKey } from "@/lib/api/keys";
import { useCluster } from "@/lib/cluster/context";
import { asSentence } from "@/lib/format";
import { queryKeys } from "@/lib/query/keys";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function DeleteKey({
  keyName,
  onClose,
  onDeleted,
}: {
  keyName: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { id: clusterId } = useCluster();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => deleteKey(clusterId, keyName),
    onSuccess: (result) => {
      toast.success("Key deleted", {
        description: `${keyName} was removed from ${result.owners.join(", ")}.`,
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.cluster(clusterId),
      });
      onDeleted();
    },
    onError: (error) => {
      toast.error("The key was not deleted", {
        description: asSentence(error.message),
      });
    },
  });

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this key?</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="text-foreground font-mono break-all">
              {keyName}
            </span>{" "}
            is removed from every node that holds it. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>
            Keep key
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={mutation.isPending}
            onClick={(event) => {
              // Stay open until the cache has answered.
              event.preventDefault();
              mutation.mutate();
            }}
          >
            {mutation.isPending ? "Deleting" : "Delete key"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
