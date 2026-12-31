"use client";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { extractKeys } from "@/lib/bulk/rows";
import { formatCount } from "@/lib/format";
import { useId, useState } from "react";

/** A list of keys, typed, pasted or loaded from a text file. */
export function KeysField({
  label,
  onChange,
}: {
  label: string;
  onChange: (keys: string[]) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const count = extractKeys(text).length;

  function update(value: string) {
    setText(value);
    onChange(extractKeys(value));
  }

  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <span
          className="text-muted-foreground tabular text-[0.8125rem]"
          aria-live="polite"
        >
          {formatCount(count)} {count === 1 ? "key" : "keys"}
        </span>
      </div>
      <Textarea
        id={id}
        value={text}
        onChange={(event) => update(event.target.value)}
        aria-describedby={`${id}-hint`}
        placeholder={"user:0001\nuser:0002\nsession:9f2c"}
        spellCheck={false}
        className="max-h-[50vh] min-h-48 font-mono"
      />
      <p
        id={`${id}-hint`}
        className="text-muted-foreground text-[0.8125rem]"
      >
        One key per line. Lines starting with # are skipped.{" "}
        <label className="text-foreground cursor-pointer underline underline-offset-4">
          Load from a file
          <input
            type="file"
            accept=".txt,.csv,text/plain,text/csv"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void file.text().then(update);
            }}
          />
        </label>
      </p>
    </div>
  );
}
