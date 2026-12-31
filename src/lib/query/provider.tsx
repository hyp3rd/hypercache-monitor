"use client";

import { CacheApiError, sessionFault } from "@/lib/api/errors";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";

export function QueryProvider({ children }: { children: ReactNode }) {
  const router = useRouter();

  const [client] = useState(() => {
    // Two failures mean the page itself is out of date, whichever request
    // ran into them: the session has ended, or another tab moved it to a
    // different cluster than this page shows.
    const onError = (error: unknown) => {
      const fault = sessionFault(error);
      if (fault === "signed-out") {
        router.replace("/login");
      } else if (fault === "cluster-changed") {
        toast.info("The session moved to another cluster", {
          id: "cluster-changed",
          description:
            "It was switched in another tab. This tab now shows that cluster.",
        });
        router.refresh();
      }
    };

    return new QueryClient({
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
      defaultOptions: {
        queries: {
          // Live data: always stale, fetched again when the tab regains focus.
          staleTime: 0,
          refetchOnWindowFocus: true,
          // Only a failure that may pass is asked again: the network, or a
          // 5xx. A 4xx or an answer in an unexpected format will not get
          // better, and waiting on retries would only delay the message.
          retry: (failureCount, error) => {
            const transient =
              error instanceof TypeError ||
              (error instanceof CacheApiError && error.status >= 500);
            return transient && failureCount < 2;
          },
        },
      },
    });
  });

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
