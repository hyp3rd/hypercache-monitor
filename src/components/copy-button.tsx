"use client";

import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copies `text` and shows a check mark for a moment. */
export function CopyButton({
  text,
  label,
  children,
}: {
  text: string;
  /** What is copied, for assistive technology: "Copy key". */
  label: string;
  /** Visible text beside the icon, if any. */
  children?: string;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <Button
      type="button"
      variant="ghost"
      size={children ? "sm" : "icon-sm"}
      aria-label={children ? undefined : label}
      title={children ? undefined : label}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setCopied(true));
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {children}
      <span
        className="sr-only"
        aria-live="polite"
      >
        {copied ? "Copied" : ""}
      </span>
    </Button>
  );
}
