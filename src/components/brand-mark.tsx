import { cn } from "@/lib/utils";

/**
 * A ring in three arcs: one key, three copies. Drawn in the current text
 * color.
 */
export function BrandMark({
  size = 24,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      aria-hidden
      className={cn("shrink-0", className)}
    >
      <path d="M12 3a9 9 0 0 1 7.36 3.82" />
      <path d="M20.86 12.9a9 9 0 0 1-7.46 7.99" />
      <path d="M8.2 20.16A9 9 0 0 1 6.3 5.04" />
    </svg>
  );
}
