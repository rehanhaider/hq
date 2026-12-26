import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useHydrated } from "@tanstack/react-router";
import { ChevronRight, CircleAlert, Inbox } from "lucide-react";
import { openWorkQuery } from "@/queries/dashboard";
import { repoName } from "@/lib/openWork";
import { actionOf, whyOf } from "@/lib/nextStep";
import { badgeOf, projects } from "@/lib/workTree";
import type { Project, WorkGroup, WorkRow } from "@/lib/workTree";
import { cn } from "@/lib/utils";
import { OrgAvatar } from "./WorkCard";

/**
 * The GitHub module's Work view: one repository at a time, picked on the
 * left, with its open issues under the parent each belongs to and how far
 * along that parent is.
 */
export function OpenWork() {
  const work = useQuery(openWorkQuery);
  const hydrated = useHydrated();
  const data = work.data;
  const [repo, setRepo] = useState<string | null>(null);
  const all = useMemo(() => projects(data), [data]);
  const chosen = all.find((entry) => entry.repo === repo) ?? all[0];

  // The server always draws the placeholder: the feed arrives after its HTML.
  // The first client render has to draw the same, even with the feed in hand.
  if (!hydrated || work.isPending)
    return (
      <div
        className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)]"
        role="status"
        aria-label="Loading open work"
      >
        <div className="h-64 animate-pulse rounded-xl bg-muted max-md:h-8" />
        <div className="h-96 animate-pulse rounded-xl bg-muted" />
      </div>
    );

  const error = work.error?.message ?? data?.error;
  return (
    // Exactly the room under the 3rem top bar and inside the page padding, so
    // the two panes scroll and the page does not. The panes are positioned to
    // keep their screen-reader-only text from stretching the page.
    <div className="flex flex-col gap-4 md:h-[calc(100dvh-5rem)] lg:h-[calc(100dvh-6rem)]">
      {error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-negative/30 bg-negative/5 px-4 py-3 text-xs text-negative"
        >
          <CircleAlert className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </p>
      ) : null}

      {!data?.connected ? (
        <Blank
          title="GitHub is not connected"
          body="Set a GitHub token on the server to see the issues and requests waiting on you."
        />
      ) : !chosen ? (
        <Blank title="Nothing is open" body="No open issues or pull requests." />
      ) : (
        <div className="grid gap-4 md:min-h-0 md:flex-1 md:grid-cols-[13rem_minmax(0,1fr)]">
          <nav
            aria-label="Repositories"
            className="relative min-h-0 overflow-y-auto [scrollbar-width:thin] max-md:hidden"
          >
            <h2 className="section-title px-0.5 pt-0.5 pb-2.5">Repositories</h2>
            <ul>
              {all.map((entry) => (
                <li key={entry.repo}>
                  <button
                    type="button"
                    onClick={() => setRepo(entry.repo)}
                    aria-current={entry === chosen ? "true" : undefined}
                    title={entry.repo}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-[0.4375rem] text-left text-[0.8125rem] hover:bg-muted focus-visible:-outline-offset-2 aria-[current=true]:bg-muted aria-[current=true]:font-semibold"
                  >
                    <OrgAvatar repo={entry.repo} />
                    <span className="min-w-0 flex-1 truncate">
                      {repoName(entry.repo)}
                    </span>
                    <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">
                      {entry.count}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <select
            aria-label="Repository"
            className="field w-full min-w-0 md:hidden"
            value={chosen.repo}
            onChange={(event) => setRepo(event.target.value)}
          >
            {all.map((entry) => (
              <option key={entry.repo} value={entry.repo}>
                {entry.repo} ({entry.count})
              </option>
            ))}
          </select>
          {/* Another repository starts from its own first group, at the top. */}
          <section
            key={chosen.repo}
            className="relative min-h-0 min-w-0 md:overflow-y-auto md:[scrollbar-width:thin]"
            aria-label={chosen.repo}
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-0.5 pt-0.5 pb-2.5">
              <h2 className="section-title">{repoName(chosen.repo)}</h2>
              <p className="text-xs text-muted-foreground">{summary(chosen)}</p>
            </div>
            <Groups groups={chosen.groups} />
          </section>
        </div>
      )}
    </div>
  );
}

function summary({ closed, total, counts }: Project) {
  return [
    total ? `${closed} of ${total} sub-issues closed` : "",
    `${counts.ready} ready`,
    `${counts.decide} to decide`,
    `${counts.blocked} blocked`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** One group open at a time, so the list of parents stays in reach. */
function Groups({ groups }: { groups: WorkGroup[] }) {
  const [open, setOpen] = useState<string | null>(groups[0]?.key ?? null);
  return (
    <ul className="space-y-2.5">
      {groups.map((group) => (
        <li key={group.key}>
          <Group
            group={group}
            open={open === group.key}
            onToggle={() => setOpen(open === group.key ? null : group.key)}
          />
        </li>
      ))}
    </ul>
  );
}

function Group({
  group,
  open,
  onToggle,
}: {
  group: WorkGroup;
  open: boolean;
  onToggle: () => void;
}) {
  const { progress } = group;
  const done = progress && progress.completed >= progress.total;
  return (
    <section
      aria-label={group.title}
      className="overflow-hidden rounded-xl border bg-card shadow-(--shadow-card)"
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-3.5 py-[0.6875rem] text-left hover:bg-muted focus-visible:-outline-offset-2"
      >
        <ChevronRight
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-90",
          )}
          aria-hidden
        />
        <span className="min-w-0 flex-1 truncate font-[570]">{group.title}</span>
        {progress ? (
          <>
            <span
              className="h-1.5 w-23 shrink-0 overflow-hidden rounded-full bg-input/75 max-sm:hidden"
              aria-hidden
            >
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${(progress.completed / progress.total) * 100}%` }}
              />
            </span>
            <span className="w-12 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
              <span className="sr-only">Sub-issues closed: </span>
              {progress.completed}/{progress.total}
            </span>
          </>
        ) : (
          <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
            {group.rows.length}
          </span>
        )}
      </button>
      {open && group.rows.length ? (
        <ul>
          {group.rows.map((row) => (
            <Row key={row.item.id} row={row} />
          ))}
        </ul>
      ) : null}
      {open && group.url ? (
        <p className="border-t px-3.5 py-2.5 text-[0.8125rem] text-muted-foreground sm:pl-9.5">
          {done
            ? "Every sub-issue is closed. "
            : group.rows.length
              ? ""
              : "Its open sub-issues are not yours. "}
          <ParentLink href={group.url}>
            {done ? "Close this parent" : "Open this parent on GitHub"}
          </ParentLink>
          {group.partOf ? (
            <>
              , part of{" "}
              <ParentLink href={group.partOf.url}>{group.partOf.title}</ParentLink>
            </>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}

function ParentLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-primary hover:underline"
    >
      {children}
    </a>
  );
}

const BADGE = {
  go: "bg-primary/10 text-primary",
  hold: "bg-warning/15 text-warning",
  wait: "bg-muted text-muted-foreground",
};

function Row({ row }: { row: WorkRow }) {
  const { item, step } = row;
  const unblocks = item.links?.unblocks;
  return (
    <li>
      <a
        href={item.url}
        target="_blank"
        rel="noreferrer"
        title={[item.title, whyOf(item, step)].filter(Boolean).join("\n")}
        className="group grid grid-cols-[4.875rem_minmax(0,1fr)_auto] items-center gap-2.5 border-t px-3.5 py-2 text-[0.8125rem] hover:bg-muted focus-visible:-outline-offset-2 sm:pl-9.5"
      >
        <span
          className={cn(
            "justify-self-start rounded-full px-2 py-0.5 text-[0.6875rem] font-medium",
            BADGE[actionOf(item, step).tone],
          )}
        >
          {badgeOf(row)}
        </span>
        <span className="truncate group-hover:text-primary">{item.title}</span>
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {unblocks ? `unblocks ${unblocks}` : `#${item.number}`}
        </span>
      </a>
    </li>
  );
}

function Blank({ title, body }: { title: string; body: string }) {
  return (
    <div className="section flex min-h-48 flex-col items-center justify-center px-5 py-12 text-center">
      <span className="mb-4 flex size-12 items-center justify-center rounded-xl border bg-muted">
        <Inbox className="size-5 text-muted-foreground" />
      </span>
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
        {body}
      </p>
    </div>
  );
}
