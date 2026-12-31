export interface Cluster {
  id: string;
  name: string;
  apiBaseUrl: string;
  mgmtBaseUrl: string;
  /**
   * Hostnames, lowercase and without a port, under which the sign-in page
   * preselects this cluster. A default for the form only.
   */
  hosts?: readonly string[];
}

/**
 * What the browser gets to know of a cluster. The URLs stay on the
 * server: the browser reaches the cache only through this app's proxy.
 */
export interface ClusterListItem {
  id: string;
  name: string;
}

export function toListItem(c: Cluster): ClusterListItem {
  return { id: c.id, name: c.name };
}
