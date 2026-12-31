import type { Route } from "next";

export interface NavItem {
  href: Route;
  label: string;
  /** Other words the command palette finds this screen by. */
  keywords: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/",
    label: "Cluster",
    keywords: "overview health nodes ring topology",
  },
  { href: "/keys", label: "Keys", keywords: "browse values lookup" },
  {
    href: "/metrics",
    label: "Metrics",
    keywords: "counters charts rates stats",
  },
  { href: "/bulk", label: "Bulk", keywords: "batch import export csv delete" },
  {
    href: "/maintenance",
    label: "Maintenance",
    keywords: "admin evict expire clear operations",
  },
  { href: "/reference", label: "API", keywords: "openapi reference spec docs" },
];

export const ACCESS_ITEM: NavItem = {
  href: "/access",
  label: "Access",
  keywords: "identity scopes permissions token auth",
};

/** Whether `pathname` is the screen `href` or one below it. */
export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}
