import { StatusIcon } from "@/components/status";
import { Button } from "@/components/ui/button";
import { asSentence } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ComponentProps, ReactNode } from "react";

/**
 * The column every screen sits in. Its left edge is the same on every
 * screen; `narrow` only limits how far text-heavy content runs to the
 * right.
 */
export function Page({
  children,
  narrow = false,
  className,
}: {
  children: ReactNode;
  narrow?: boolean;
  className?: string;
}) {
  return (
    <main
      id="main"
      className={cn(
        "mx-auto w-full max-w-[1400px] px-4 pt-6 pb-16 sm:px-6 lg:px-8",
        className,
      )}
    >
      {narrow ? <div className="max-w-[60rem]">{children}</div> : children}
    </main>
  );
}

export function PageHeader({
  title,
  children,
  actions,
}: {
  title: string;
  /** One line under the title, when the title alone does not say enough. */
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[1.375rem] leading-tight font-semibold tracking-[-0.01em]">
          {title}
        </h1>
        {children ? (
          <p className="text-muted-foreground mt-1 max-w-[70ch]">{children}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}

export function Section({
  title,
  aside,
  children,
  className,
  id,
}: {
  title: string;
  /** Sits on the title's line, at the far end. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className={cn("scroll-mt-28", className)}
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id={id ? `${id}-title` : undefined}
          className="text-base font-semibold"
        >
          {title}
        </h2>
        {aside ? (
          <div className="text-muted-foreground text-[0.8125rem]">{aside}</div>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function Panel({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("bg-card rounded-lg border", className)}
      {...props}
    />
  );
}

/** Label and value pairs, set as a description list. */
export function Facts({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <dl className={cn("grid gap-x-8 gap-y-3", className)}>{children}</dl>;
}

export function Fact({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-muted-foreground text-[0.8125rem]">{label}</dt>
      <dd className="mt-0.5 min-w-0 font-medium break-words">{children}</dd>
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-1 px-5 py-8 sm:items-center sm:text-center",
        className,
      )}
    >
      <p className="font-medium">{title}</p>
      {children ? (
        <p className="text-muted-foreground max-w-[60ch]">{children}</p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

/** What went wrong and, where it helps, a way to try again. */
export function ErrorNote({
  title,
  error,
  onRetry,
  className,
}: {
  title: string;
  error?: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  const message = asSentence(
    error instanceof Error ? error.message : error ? String(error) : "",
  );
  return (
    <div
      role="alert"
      className={cn(
        "bg-card flex items-start gap-3 rounded-lg border px-4 py-3",
        className,
      )}
    >
      <StatusIcon
        level="critical"
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {message ? (
          <p className="text-muted-foreground mt-0.5 break-words">{message}</p>
        ) : null}
      </div>
      {onRetry ? (
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
        >
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function Notice({
  level,
  children,
  className,
}: {
  level: "warning" | "serious" | "critical" | "neutral";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={level === "neutral" ? "note" : "status"}
      className={cn(
        "bg-card flex items-start gap-3 rounded-lg border px-4 py-3",
        className,
      )}
    >
      <StatusIcon
        level={level}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
