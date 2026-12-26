import { useState } from "react";
import { Link, useHydrated } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleAlert } from "lucide-react";
import { openWorkQuery } from "@/queries/dashboard";
import { isInboxZero, type RepoFilter } from "@/lib/attention";
import { lanes, STEPS, topPicks } from "@/lib/nextStep";
import type { Step } from "@/lib/nextStep";
import type { Filters } from "@/lib/model";
import type { WorkItem } from "@/lib/openWork";
import { EmptyLane, LaneHeader, WorkCard } from "./WorkCard";

/** The columns with something to do in them, and how many cards each gets. */
const SHOWN: Partial<Record<Step, number>> = { finish: 4, decide: 3, start: 3 };
/** How many more each press of a column's button adds. */
const MORE = 10;

function repoScope(repo: Filters["repo"]): RepoFilter {
  if (repo === "all") return "all";
  return Array.isArray(repo) ? repo : [repo];
}

/**
 * The GitHub module's front page: what to do next, not what happened. Three
 * short columns that open further in place; what cannot be acted on yet is a
 * count underneath. The full lists live on Work, the numbers on Statistics.
 */
export function GithubOverview({ filters }: { filters: Filters }) {
  const work = useQuery(openWorkQuery);
  const hydrated = useHydrated();
  const data = work.data;
  const search = { ...filters, page: 1 };

  // The server always draws the placeholder: the feed arrives after its HTML.
  // The first client render has to draw the same, even with the feed in hand.
  if (!hydrated || work.isPending)
    return (
      <div
        className="grid gap-4 md:grid-cols-3"
        role="status"
        aria-label="Loading open work"
      >
        {[0, 1, 2].map((n) => (
          <div key={n} className="h-96 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    );

  if (data && !data.connected)
    return (
      <div className="section flex min-h-48 flex-col items-center justify-center px-5 py-12 text-center">
        <h2 className="font-semibold">GitHub is not connected</h2>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Set a GitHub token on the server to see what needs doing.
        </p>
      </div>
    );

  const columns = lanes(data, repoScope(filters.repo));
  const total = STEPS.reduce((sum, { step }) => sum + columns[step].length, 0);
  const error = work.error?.message ?? data?.error;

  return (
    <div className="space-y-5">
      {error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-negative/30 bg-negative/5 px-4 py-3 text-xs text-negative"
        >
          <CircleAlert className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </p>
      ) : null}

      {isInboxZero(data, total, work.error) ? (
        <div className="section flex min-h-48 flex-col items-center justify-center px-5 py-12 text-center">
          <h2 className="font-semibold">Nothing needs you</h2>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
            No open issues or pull requests. The numbers are on Statistics.
          </p>
          <Link
            to="/github/statistics"
            search={search}
            className="mt-4 text-[0.8125rem] font-medium text-primary"
          >
            Open Statistics <ArrowRight className="inline size-3.5" />
          </Link>
        </div>
      ) : (
        <>
          <div className="grid items-start gap-x-4 gap-y-7 md:grid-cols-3">
            {STEPS.map(({ step, title, hint }) => {
              const start = SHOWN[step];
              return start ? (
                <Column
                  key={step}
                  step={step}
                  title={title}
                  hint={hint}
                  start={start}
                  items={columns[step]}
                  login={data?.login}
                />
              ) : null;
            })}
          </div>
          <p className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t pt-3 text-[0.8125rem] text-muted-foreground">
            {STEPS.filter(
              ({ step }) =>
                !SHOWN[step] && (step !== "others" || columns.others.length),
            ).map(({ step, title }) => (
              <span key={step}>
                {title}{" "}
                <span className="font-mono text-foreground tabular-nums">
                  {columns[step].length}
                </span>
              </span>
            ))}
            <Link
              to="/github/work"
              search={search}
              className="ml-auto font-medium text-primary"
            >
              Open Work <ArrowRight className="inline size-3.5" />
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

function Column({
  step,
  title,
  hint,
  start,
  items,
  login,
}: {
  step: Step;
  title: string;
  hint: string;
  start: number;
  items: WorkItem[];
  login?: string;
}) {
  const [extra, setExtra] = useState(0);
  // The first few are spread across repositories and stay put; opening the
  // column adds the rest under them in order.
  const picks = topPicks(items, start);
  const rest = items.filter((item) => !picks.includes(item));
  const left = rest.length - extra;
  return (
    <section className="min-w-0" aria-label={title}>
      <LaneHeader title={title} count={items.length} hint={hint} />
      {items.length ? (
        <ul className="space-y-2.5">
          {[...picks, ...rest.slice(0, extra)].map((item) => (
            <li key={item.id}>
              <WorkCard item={item} step={step} login={login} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyLane>Nothing here.</EmptyLane>
      )}
      {left > 0 ? (
        <button
          type="button"
          className="mt-2.5 px-0.5 py-2 text-[0.8125rem] font-medium text-primary hover:underline"
          onClick={() => setExtra((value) => value + MORE)}
        >
          Show {Math.min(MORE, left)} more
        </button>
      ) : null}
    </section>
  );
}
