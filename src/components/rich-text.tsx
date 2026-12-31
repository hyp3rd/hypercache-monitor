import { Fragment } from "react";

/**
 * Text from the cache's OpenAPI document, which marks code with backticks.
 * Those spans are set as code; everything else is plain text.
 */
export function RichText({ children }: { children: string }) {
  return children.split("`").map((part, index) =>
    // After a split on backticks, every second part was inside a pair.
    index % 2 === 1 ? (
      <code
        key={index}
        className="text-foreground font-mono text-[0.9em]"
      >
        {part}
      </code>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}
