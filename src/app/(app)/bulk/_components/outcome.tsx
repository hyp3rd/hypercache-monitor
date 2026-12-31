import { StatusIcon, type StatusLevel } from "@/components/status";

/** The result of one item, as an icon and a word. */
export function Outcome({
  level,
  children,
}: {
  level: StatusLevel;
  children: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <StatusIcon
        level={level}
        size={14}
      />
      {children}
    </span>
  );
}
