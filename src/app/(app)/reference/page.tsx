import { ErrorNote, Page, PageHeader } from "@/components/page";
import { RichText } from "@/components/rich-text";
import { fetchReference } from "@/lib/api/spec";
import { activeSession } from "@/lib/auth/session";
import { withBasePath } from "@/lib/url/base-path";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReferenceList } from "./_components/reference-list";

export const metadata: Metadata = { title: "API" };

export default async function ReferencePage() {
  const auth = await activeSession();
  if (!auth) redirect("/login");

  const result = await fetchReference(auth.clusterId).then(
    (reference) => ({ reference, error: null }),
    (error: unknown) => ({ reference: null, error }),
  );

  if (result.reference === null) {
    return (
      <Page narrow>
        <PageHeader title="API" />
        <ErrorNote
          title="The cache's API description could not be read"
          error={result.error}
        />
      </Page>
    );
  }

  const { reference } = result;
  return (
    <Page narrow>
      <PageHeader
        title="API"
        actions={
          // A plain link: the file is served by this app's proxy route.
          <a
            href={withBasePath(
              `/api/clusters/${encodeURIComponent(auth.clusterId)}/api/v1/openapi.yaml`,
            )}
            download="openapi.yaml"
            className="hover:bg-accent bg-card rounded-md border px-3 py-1.5 font-medium"
          >
            Download openapi.yaml
          </a>
        }
      >
        {reference.title}
        {reference.version ? `, version ${reference.version}` : ""}, as this
        cluster describes it. <RichText>{reference.description}</RichText>
      </PageHeader>
      <ReferenceList groups={reference.groups} />
    </Page>
  );
}
