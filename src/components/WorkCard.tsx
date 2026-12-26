import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { age, repoName } from "@/lib/openWork";
import type { WorkItem } from "@/lib/openWork";
import { actionOf, whyOf } from "@/lib/nextStep";
import type { Step, Tone } from "@/lib/nextStep";
import { cn } from "@/lib/utils";

const DOT: Record<Tone, string> = {
  go: "bg-primary",
  hold: "bg-warning",
  wait: "bg-muted-foreground",
};
/** Enough waiting issues that the row is worth picking for that alone. */
const MANY = 5;

/** The heading over a column of cards, with how many it holds in all. */
export function LaneHeader({
  title,
  count,
  hint,
}: {
  title: string;
  count: number;
  hint?: string;
}) {
  return (
    <header className="px-0.5 pb-2.5">
      <h2 className="section-title flex items-baseline gap-2">
        {title}
        <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">
          {count}
        </span>
      </h2>
      {hint ? (
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </header>
  );
}

export function EmptyLane({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-input px-4 py-8 text-center text-[0.8125rem] text-muted-foreground">
      {children}
    </p>
  );
}

/**
 * One row of open work: what it is, why it is in this column, and the one
 * thing to do with it. The whole card opens the row on GitHub, where the
 * doing happens.
 */
export function WorkCard({
  item,
  step,
  login,
}: {
  item: WorkItem;
  step: Step;
  login?: string;
}) {
  const action = actionOf(item, step);
  const why = whyOf(item, step);
  const chip = chipOf(item, step);
  const label = labelOf(item);
  const others = !login || item.author.toLowerCase() !== login.toLowerCase();
  const updated = (
    <span
      className="ml-auto shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
      title={`Updated ${item.updatedAt}`}
      suppressHydrationWarning
    >
      {age(item.updatedAt)}
    </span>
  );
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noreferrer"
      className="group block min-w-0 overflow-hidden rounded-xl border bg-card shadow-(--shadow-card) transition-colors hover:border-input focus-visible:-outline-offset-2"
    >
      <span className="block px-3.5 py-3">
        {chip ? (
          <span className="mb-1.5 flex items-center gap-2">
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[0.6875rem] font-medium",
                chip.className,
              )}
            >
              {chip.label}
            </span>
            {updated}
          </span>
        ) : null}
        <span className="line-clamp-3 font-medium break-words group-hover:text-primary">
          {item.title}
        </span>
        {why ? (
          <span className="mt-1.5 line-clamp-3 text-[0.8125rem] leading-snug break-words text-muted-foreground">
            {why}
          </span>
        ) : null}
        <span className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1.5" title={item.repo}>
            <OrgAvatar repo={item.repo} />
            <span className="truncate">{repoName(item.repo)}</span>
          </span>
          <span className="font-mono tabular-nums">#{item.number}</span>
          {item.pull ? (
            <span className="flex gap-1.5 font-mono tabular-nums">
              <span className="text-positive">+{item.pull.additions}</span>
              <span className="text-negative">−{item.pull.deletions}</span>
            </span>
          ) : null}
          {others ? <span className="truncate">@{item.author}</span> : null}
          {label ? <span className="truncate">{label}</span> : null}
          {chip ? null : updated}
        </span>
      </span>
      <span className="flex items-center gap-2 border-t px-3.5 py-2 text-[0.8125rem] font-medium">
        <span
          className={cn("size-1.5 shrink-0 rounded-full", DOT[action.tone])}
          aria-hidden
        />
        {action.label}
        <ArrowUpRight
          className="ml-auto size-3.5 shrink-0 text-muted-foreground"
          aria-hidden
        />
      </span>
    </a>
  );
}

/** Labels the column or the title already says, or that say nothing. */
const QUIET_LABELS =
  /^(enhancement|roadmap|owner-action|needs-decision|question|os:.*|phase:.*)$/i;
const labelOf = (item: WorkItem) =>
  item.labels.find((label) => !QUIET_LABELS.test(label.name))?.name;

function chipOf(item: WorkItem, step: Step) {
  const quiet = "bg-muted text-muted-foreground";
  if (item.kind === "pr")
    return { label: item.draft ? "Draft" : "Pull request", className: quiet };
  const links = item.links;
  if (step === "finish" && links)
    return {
      label: `${links.sub.completed} of ${links.sub.total} done`,
      className: "bg-primary/10 text-primary",
    };
  if (links?.unblocks)
    return {
      label: `Unblocks ${links.unblocks}`,
      className:
        links.unblocks >= MANY ? "bg-warning/15 text-warning" : quiet,
    };
  return null;
}

/**
 * The org's own picture, cached by the server and refreshed weekly. The
 * initial sits underneath, so a login GitHub has no picture for — or a
 * picture still on its way — degrades to a tile rather than a hole. Not lazy:
 * a few kilobytes shared by every row, and late ones read as missing.
 */
export function OrgAvatar({ repo }: { repo: string }) {
  const org = repo.split("/")[0] ?? repo;
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex size-4 shrink-0 items-center justify-center overflow-hidden rounded text-[0.625rem] font-semibold text-primary",
        // Some pictures are see-through, so nothing stays underneath them.
        state !== "loaded" && "bg-primary/10",
      )}
    >
      {state === "loaded" ? null : org[0]?.toUpperCase()}
      {state === "failed" ? null : (
        <img
          src={`/api/avatars/${encodeURIComponent(org.toLowerCase())}`}
          alt=""
          width={16}
          height={16}
          className="absolute inset-0 size-full object-cover"
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
        />
      )}
    </span>
  );
}
