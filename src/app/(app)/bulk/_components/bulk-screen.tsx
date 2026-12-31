"use client";

import { Notice, Page, PageHeader } from "@/components/page";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCluster } from "@/lib/cluster/context";
import { DeleteTab } from "./delete-tab";
import { ReadTab } from "./read-tab";
import { WriteTab } from "./write-tab";

export function BulkScreen() {
  const { scopes } = useCluster();
  const canWrite = scopes.includes("write");

  return (
    <Page>
      <PageHeader title="Bulk">
        Read, write or delete many keys in one go. Work is sent in requests of
        1,000 keys, and results appear as each request returns.
      </PageHeader>

      {/* Every tab stays mounted: a run keeps its progress, its results
          and its Stop button while another tab is looked at. */}
      <Tabs defaultValue="read">
        <TabsList>
          <TabsTrigger value="read">Read</TabsTrigger>
          <TabsTrigger value="write">Write</TabsTrigger>
          <TabsTrigger value="delete">Delete</TabsTrigger>
        </TabsList>

        <TabsContent
          value="read"
          forceMount
          className="mt-4 data-[state=inactive]:hidden"
        >
          <ReadTab />
        </TabsContent>
        <TabsContent
          value="write"
          forceMount
          className="mt-4 data-[state=inactive]:hidden"
        >
          {canWrite ? <WriteTab /> : <NeedsWrite />}
        </TabsContent>
        <TabsContent
          value="delete"
          forceMount
          className="mt-4 data-[state=inactive]:hidden"
        >
          {canWrite ? <DeleteTab /> : <NeedsWrite />}
        </TabsContent>
      </Tabs>
    </Page>
  );
}

function NeedsWrite() {
  return (
    <Notice level="neutral">
      Your token does not have the write scope on this cluster, so it can read
      keys but not change them.
    </Notice>
  );
}
