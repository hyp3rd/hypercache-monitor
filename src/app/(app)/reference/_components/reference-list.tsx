"use client";

import { EmptyState, Panel, Section } from "@/components/page";
import { RichText } from "@/components/rich-text";
import { Input } from "@/components/ui/input";
import type { ApiGroup, ApiOperation, SchemaView } from "@/lib/api/reference";
import { useState } from "react";
import { ChevronRight } from "lucide-react";

export function ReferenceList({ groups }: { groups: ApiGroup[] }) {
  const [filter, setFilter] = useState("");
  const needle = filter.trim().toLowerCase();

  const shown = groups
    .map((group) => ({
      ...group,
      operations: group.operations.filter((operation) =>
        `${operation.method} ${operation.path} ${operation.summary} ${group.name}`
          .toLowerCase()
          .includes(needle),
      ),
    }))
    .filter((group) => group.operations.length > 0);

  return (
    <div className="space-y-8">
      <Input
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        aria-label="Filter operations"
        placeholder="Filter by path, method or summary"
        autoComplete="off"
        className="bg-card max-w-80"
      />

      {shown.length === 0 ? (
        <EmptyState title="No operation matches" />
      ) : (
        shown.map((group) => (
          <Section
            key={group.name}
            id={group.name}
            title={group.name[0]!.toUpperCase() + group.name.slice(1)}
            aside={group.description}
          >
            <Panel className="divide-y">
              {group.operations.map((operation) => (
                <Operation
                  key={operation.id}
                  operation={operation}
                />
              ))}
            </Panel>
          </Section>
        ))
      )}
    </div>
  );
}

function Operation({ operation }: { operation: ApiOperation }) {
  return (
    <details
      id={operation.id}
      className="group"
    >
      <summary className="hover:bg-muted flex cursor-pointer list-none items-baseline gap-3 px-4 py-2.5 -outline-offset-2 sm:px-5 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 translate-y-0.5 transition-transform group-open:rotate-90"
        />
        <span className="w-14 shrink-0 font-mono text-[0.8125rem] font-semibold">
          {operation.method}
        </span>
        <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
          <code className="block shrink-0 font-mono text-[0.8125rem] break-all sm:w-52">
            {operation.path}
          </code>
          <span className="text-muted-foreground block">
            <RichText>{operation.summary}</RichText>
          </span>
        </span>
      </summary>

      <div className="space-y-5 px-4 pt-1 pb-5 sm:px-5 sm:pl-12">
        {operation.description ? (
          <p className="max-w-[70ch]">
            <RichText>{operation.description}</RichText>
          </p>
        ) : null}

        {operation.parameters.length > 0 ? (
          <Part title="Parameters">
            <FieldTable
              caption={`Parameters of ${operation.method} ${operation.path}`}
              rows={operation.parameters.map((parameter) => ({
                name: parameter.name,
                type: `${parameter.type}, in ${parameter.in}`,
                required: parameter.required,
                description: parameter.description,
              }))}
            />
          </Part>
        ) : null}

        {operation.body ? (
          <Part title="Request body">
            <p className="text-muted-foreground">
              <RichText>{operation.body.description}</RichText>{" "}
              {operation.body.required ? "Required." : "Optional."} Sent as{" "}
              {operation.body.contentTypes.map((type, index) => (
                <span key={type}>
                  {index > 0 ? ", " : null}
                  <code className="text-foreground font-mono text-[0.8125rem]">
                    {type}
                  </code>
                </span>
              ))}
              .
            </p>
            <Schema schema={operation.body.schema} />
          </Part>
        ) : null}

        <Part title="Responses">
          <ul className="space-y-4">
            {operation.responses.map((response) => (
              <li key={response.status}>
                <p>
                  <span className="tabular font-mono font-semibold">
                    {response.status}
                  </span>{" "}
                  <span className="text-muted-foreground">
                    <RichText>{response.description}</RichText>
                  </span>
                </p>
                <Schema schema={response.schema} />
                {response.example !== null ? (
                  <pre
                    tabIndex={0}
                    className="bg-muted mt-2 max-h-64 overflow-auto rounded-md p-3 font-mono text-[0.8125rem] -outline-offset-2"
                  >
                    {response.example}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        </Part>
      </div>
    </details>
  );
}

function Part({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="mb-1.5 font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function Schema({ schema }: { schema: SchemaView | null }) {
  if (schema === null || schema.fields.length === 0) return null;
  return (
    <div className="mt-2">
      <FieldTable
        caption={schema.name ?? "Fields"}
        showCaption={schema.name !== null}
        rows={schema.fields}
      />
    </div>
  );
}

function FieldTable({
  caption,
  showCaption = false,
  rows,
}: {
  caption: string;
  showCaption?: boolean;
  rows: Array<{
    name: string;
    type: string;
    required: boolean;
    description: string;
  }>;
}) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-[0.8125rem]">
        <caption
          className={
            showCaption
              ? "text-muted-foreground border-b px-3 py-1.5 text-left font-mono"
              : "sr-only"
          }
        >
          {caption}
        </caption>
        <thead className="sr-only">
          <tr>
            <th>Name</th>
            <th>Type</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.name}
              className="border-b align-top last:border-b-0"
            >
              <th
                scope="row"
                className="px-3 py-1.5 text-left font-mono font-medium whitespace-nowrap"
              >
                {row.name}
              </th>
              <td className="text-muted-foreground px-3 py-1.5 font-mono">
                {row.type}
                {row.required ? (
                  <span className="text-foreground font-sans">, required</span>
                ) : null}
              </td>
              <td className="w-1/2 px-3 py-1.5">
                <RichText>{row.description}</RichText>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
