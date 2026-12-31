"use client";

import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadFile } from "@/lib/download";
import { formatBytes } from "@/lib/format";
import {
  bytesToBlob,
  decodeBase64,
  decodeUtf8,
  formatJson,
  toHexDump,
} from "@/lib/value-decode";
import { useMemo } from "react";
import { Download } from "lucide-react";

// Rendering megabytes of text locks up the page; past this the view shows
// the beginning and leaves the rest to the download.
const DISPLAY_LIMIT_BYTES = 256 * 1024;

export function ValueView({
  keyName,
  base64,
}: {
  keyName: string;
  base64: string;
}) {
  const value = useMemo(() => {
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(base64);
    } catch {
      return null;
    }
    const shown = bytes.subarray(0, DISPLAY_LIMIT_BYTES);
    const text = decodeUtf8(bytes);
    return {
      bytes,
      cut: bytes.length > DISPLAY_LIMIT_BYTES,
      text,
      shownText: text?.slice(0, DISPLAY_LIMIT_BYTES) ?? null,
      json:
        text !== null && !(bytes.length > DISPLAY_LIMIT_BYTES)
          ? formatJson(text)
          : null,
      hex: toHexDump(shown),
    };
  }, [base64]);

  if (value === null) {
    return (
      <p role="alert">
        The cache returned a value that is not valid base64, so it cannot be
        shown.
      </p>
    );
  }

  const { bytes, cut, text, shownText, json, hex } = value;
  const views = [
    ...(json !== null ? [{ id: "json", label: "JSON", content: json }] : []),
    ...(shownText !== null
      ? [{ id: "text", label: "Text", content: shownText }]
      : []),
    { id: "hex", label: "Hex", content: hex },
    {
      id: "base64",
      label: "Base64",
      // Four characters stand for three bytes.
      content: cut
        ? base64.slice(0, Math.ceil(DISPLAY_LIMIT_BYTES / 3) * 4)
        : base64,
    },
  ];

  function download() {
    downloadFile(
      fileNameFor(keyName, json !== null, text !== null),
      bytesToBlob(bytes),
    );
  }

  return (
    <section aria-labelledby="value-title">
      <Tabs defaultValue={views[0]!.id}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-baseline gap-3">
            <h3
              id="value-title"
              className="text-muted-foreground text-[0.8125rem]"
            >
              Value
            </h3>
            <span className="tabular text-[0.8125rem]">
              {formatBytes(bytes.length)}
              {text === null ? ", binary" : ""}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <TabsList>
              {views.map((view) => (
                <TabsTrigger
                  key={view.id}
                  value={view.id}
                >
                  {view.label}
                </TabsTrigger>
              ))}
            </TabsList>
            {text !== null ? (
              <CopyButton
                text={text}
                label="Copy value"
              />
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Download value"
              title="Download value"
              onClick={download}
            >
              <Download aria-hidden />
            </Button>
          </div>
        </div>

        {views.map((view) => (
          <TabsContent
            key={view.id}
            value={view.id}
          >
            {bytes.length === 0 ? (
              <p className="text-muted-foreground bg-muted rounded-md p-3">
                The value is empty.
              </p>
            ) : (
              <pre
                // Scrollable regions must be reachable by keyboard.
                tabIndex={0}
                className="bg-muted max-h-[60vh] overflow-auto rounded-md p-3 font-mono text-[0.8125rem] leading-relaxed -outline-offset-2"
              >
                <code
                  className={
                    view.id === "hex"
                      ? "whitespace-pre"
                      : "break-all whitespace-pre-wrap"
                  }
                >
                  {view.content}
                </code>
              </pre>
            )}
          </TabsContent>
        ))}
      </Tabs>
      {cut ? (
        <p className="text-muted-foreground mt-2 text-[0.8125rem]">
          Showing the first {formatBytes(DISPLAY_LIMIT_BYTES)}. Download the
          value to get all of it.
        </p>
      ) : null}
    </section>
  );
}

function fileNameFor(key: string, isJson: boolean, isText: boolean): string {
  const base = key.replace(/[^\w.-]+/g, "_").slice(0, 80) || "value";
  if (/\.[a-z0-9]{1,5}$/i.test(base)) return base;
  return `${base}.${isJson ? "json" : isText ? "txt" : "bin"}`;
}
