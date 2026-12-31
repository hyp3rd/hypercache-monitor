import type { Scope } from "@/lib/auth/session";

/** What each scope of a cache token allows, in the order they build up. */
export const SCOPES: ReadonlyArray<{
  scope: Scope;
  label: string;
  allows: string;
}> = [
  {
    scope: "read",
    label: "Read",
    allows:
      "Look at the cluster, its metrics and its keys, and read values one at a time or in bulk.",
  },
  {
    scope: "write",
    label: "Write",
    allows: "Store, replace and delete keys, one at a time or in bulk.",
  },
  {
    scope: "admin",
    label: "Admin",
    allows:
      "Run maintenance: expiry and eviction passes, and clearing the whole cache.",
  },
];
