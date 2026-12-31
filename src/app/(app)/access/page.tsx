import {
  Fact,
  Facts,
  Page,
  PageHeader,
  Panel,
  Section,
} from "@/components/page";
import { RichText } from "@/components/rich-text";
import { StatusIcon } from "@/components/status";
import type { ApiSecurityScheme } from "@/lib/api/reference";
import { fetchReference } from "@/lib/api/spec";
import { SCOPES } from "@/lib/auth/scopes";
import { activeSession } from "@/lib/auth/session";
import { getCluster } from "@/lib/clusters/registry";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Access" };

export default async function AccessPage() {
  const auth = await activeSession();
  if (!auth) redirect("/login");

  const { identity, scopes, source } = auth.session;
  const cluster = getCluster(auth.clusterId);

  // What the cache itself says about authentication, when it can be asked.
  const schemes = await fetchReference(auth.clusterId).then(
    (reference) => reference.securitySchemes,
    () => [] as ApiSecurityScheme[],
  );

  return (
    <Page narrow>
      <PageHeader title="Access">
        Who you are signed in as on this cluster, and what that allows.
      </PageHeader>

      <div className="space-y-8">
        <Facts className="grid-cols-1 sm:grid-cols-3">
          <Fact label="Signed in as">
            <span className="font-mono">{identity}</span>
          </Fact>
          <Fact label="Cluster">
            {cluster?.name ?? auth.clusterId}
            <span className="text-muted-foreground font-mono font-normal">
              {" "}
              {auth.clusterId}
            </span>
          </Fact>
          <Fact label="Signed in with">
            {source === "oidc" ? "Single sign-on" : "A cache token"}
          </Fact>
        </Facts>

        <Section
          id="scopes"
          title="Scopes"
        >
          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[30rem] border-collapse">
              <caption className="sr-only">
                The scopes of your token on this cluster
              </caption>
              <thead>
                <tr className="text-muted-foreground border-b text-left text-[0.8125rem]">
                  <th className="py-2 pr-3 pl-4 font-normal sm:pl-5">Scope</th>
                  <th className="px-3 py-2 font-normal">Yours</th>
                  <th className="py-2 pr-4 pl-3 font-normal sm:pr-5">Allows</th>
                </tr>
              </thead>
              <tbody>
                {SCOPES.map(({ scope, label, allows }) => {
                  const granted = scopes.includes(scope);
                  return (
                    <tr
                      key={scope}
                      data-scope={scope}
                      data-granted={granted}
                      className="border-b align-top last:border-b-0"
                    >
                      <th
                        scope="row"
                        className="py-2.5 pr-3 pl-4 text-left font-medium sm:pl-5"
                      >
                        {label}
                      </th>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <StatusIcon
                            level={granted ? "good" : "neutral"}
                            size={14}
                          />
                          {granted ? "Granted" : "Not granted"}
                        </span>
                      </td>
                      <td className="text-muted-foreground py-2.5 pr-4 pl-3 sm:pr-5">
                        {allows}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        </Section>

        <Section
          id="token"
          title="Where the token lives"
        >
          <div className="text-muted-foreground max-w-[70ch] space-y-3">
            <p>
              Your browser never holds the token. It is kept in an encrypted
              cookie that only this server can open, and this server adds it to
              each request it sends to the cache on your behalf. That is why no
              screen can show it.
            </p>
            {schemes.map((scheme) => (
              <p key={scheme.name}>
                <span className="text-foreground font-medium">
                  The cache expects{" "}
                  {scheme.type === "http" && scheme.scheme === "bearer"
                    ? "a bearer token"
                    : [scheme.type, scheme.scheme].filter(Boolean).join(" ")}
                  .
                </span>{" "}
                <RichText>{scheme.description}</RichText>
              </p>
            ))}
          </div>
        </Section>
      </div>
    </Page>
  );
}
