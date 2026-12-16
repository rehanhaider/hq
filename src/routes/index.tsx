import { useMemo, useState, type ReactNode } from "react";
import { Chart } from "@tanstack/charts/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  ArrowRight,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleDot,
  FilePlus2,
  GitMerge,
  GitPullRequest,
  MoonStar,
  PenLine,
  Pin,
  type LucideIcon,
} from "lucide-react";
import { homeQuery, nasrKeys } from "@/queries/nasr";
import { openWorkSummaryQuery } from "@/queries/dashboard";
import { age, repoName } from "@/lib/openWork";
import { attentionStatus, isStale, reasonLabel } from "@/lib/attention";
import { useNewPage } from "@/queries/content";
import { getCachedOpenWorkSummary, updateNasrDay } from "@/server/fns";
import { Button, buttonVariants } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { PageTypeTiles } from "@/components/content/PageTypeIcon";
import { chipClass } from "@/components/content/properties";
import { contentStatus, isQuiet, relativeTime } from "@/lib/content";
import {
  PRACTICE_KEYS,
  SALAH_KEYS,
  emptyDaysNote,
  groupAdherence,
  markLabel,
  middayPrayerLabel,
  nasrStatus,
  practiceProgress,
  unloggedDays,
  windowStrip,
  windowSummary,
  withDay,
  type PrayerStatus,
  type StatusSegment,
} from "@/lib/nasr";
import { defaultFilters } from "@/lib/model";
import { weekChart } from "@/lib/charts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(homeQuery),
      seedOpenWork(context.queryClient),
    ]);
  },
  component: HomePage,
});

/**
 * Open work renders with the rest of Home when a saved feed exists. Without
 * one the card fetches on its own after the page lands, so a cold GitHub
 * sweep never holds Home up.
 */
async function seedOpenWork(queryClient: QueryClient) {
  if (queryClient.getQueryData(openWorkSummaryQuery.queryKey)) return;
  const saved = await getCachedOpenWorkSummary();
  if (saved) queryClient.setQueryData(openWorkSummaryQuery.queryKey, saved);
}

type PrayerKey = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
type LoggedStatus = "ontime" | "qada";

function number(value: number) {
  return value.toLocaleString("en-GB");
}

/** Dark cards drop their border; Home's panels sit side by side and keep it. */
const PANEL =
  "card flex min-w-0 scroll-mt-16 flex-col border-border px-3.5 pt-1 pb-3 sm:px-4 sm:pt-3 sm:pb-4";
/** The way out of a panel, level with its heading. A full target on a phone. */
const PANEL_LINK =
  "inline-flex min-h-11 shrink-0 items-center gap-1 text-[0.8125rem] font-medium text-primary underline-offset-4 hover:underline sm:min-h-8";

function HomePage() {
  const queryClient = useQueryClient();
  const home = useQuery(homeQuery);
  const work = useQuery(openWorkSummaryQuery);
  const newPage = useNewPage();
  const [creating, setCreating] = useState(false);
  const logPrayer = useMutation({
    mutationFn: ({ date, key, status }: { date: string; key: PrayerKey; status: LoggedStatus }) =>
      updateNasrDay({ data: { date, [key]: status } }),
    onMutate: async ({ key, status }) => {
      await queryClient.cancelQueries({ queryKey: nasrKeys.home });
      const previous = queryClient.getQueryData(homeQuery.queryKey);
      queryClient.setQueryData(homeQuery.queryKey, (current) => {
        if (!current) return current;
        const { nasr } = current;
        const day = { ...nasr.day, [key]: status };
        // The 40-day strip and its figures read `days`, not `day`, so they
        // are rebuilt here too. Otherwise they wait on the refetch, which
        // also carries the GitHub summary and can land well after the tap.
        const days = withDay(nasr.days, day);
        return {
          ...current,
          nasr: {
            ...nasr,
            day,
            days,
            ...windowSummary(days, nasr.today, nasr.settings.istighfar_target),
          },
        };
      });
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context) {
        queryClient.setQueryData(homeQuery.queryKey, context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: nasrKeys.all });
      void queryClient.invalidateQueries({ queryKey: nasrKeys.home });
    },
  });
  if (home.isPending)
    return (
      <div
        className="h-80 animate-pulse rounded-xl bg-muted"
        aria-label="Loading your day"
      />
    );
  if (!home.data)
    return (
      <div role="alert">
        <p>Your day could not load.</p>
        <Button onClick={() => void home.refetch()}>Reload</Button>
      </div>
    );
  const { nasr, github, content } = home.data;
  const day = nasr.day;
  const prayers = [
    ["fajr", "Fajr", day.fajr],
    ["dhuhr", middayPrayerLabel(nasr.today), day.dhuhr],
    ["asr", "Asr", day.asr],
    ["maghrib", "Maghrib", day.maghrib],
    ["isha", "Isha", day.isha],
  ] as const;
  const logged = prayers.filter(([, , status]) => status !== null).length;
  const nextPrayer = prayers.find(([, , status]) => status === null);
  const practices = practiceProgress(day, nasr.content);
  const date = new Date(`${nasr.today}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const statusLine = [
    ...nasrStatus(day, nasr.days, nasr.today),
    ...attentionStatus(work.data),
    ...contentStatus(content),
  ];
  const target = nasr.settings.istighfar_target;
  const istighfar = target > 0 ? Math.min(100, (day.istighfar_count / target) * 100) : 0;
  const marks = windowStrip(nasr.days, nasr.today);
  const emptyDays = emptyDaysNote(unloggedDays(nasr.days, nasr.today));
  // From `adherence` rather than a server field, so a prayer logged on this
  // card moves them along with the strip.
  const figures = [
    ["Fajr on time", nasr.adherence.fajr_ontime?.percentage ?? 0],
    ["Salah prayed", groupAdherence(nasr.adherence, SALAH_KEYS).percentage],
    ["Practices", groupAdherence(nasr.adherence, PRACTICE_KEYS).percentage],
  ] as const;
  const week = github.week;
  // The bars count requests merged, not commits: the headline figures already
  // carry the commits, and a merged request is the unit of finished work.
  const peak = Math.max(...week.days.map((entry) => entry.prs), 0);
  // Let a long queue run alongside the week, so it does not stretch the other cards.
  const longQueue = (work.data?.waiting.length ?? 0) >= 4;
  const quiet = content.lastEditedAt !== null && isQuiet(content.lastEditedAt);

  return (
    // The panels are laid out by the width Home has, not the window's: the
    // rail takes a different share of it open and collapsed.
    <div className="@container home-briefing">
      <header className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-1 sm:mb-5">
        <h1 className="text-lg leading-6 font-semibold tracking-[-0.015em] sm:text-2xl sm:leading-8">
          {date}
        </h1>
        {/* The day in one line. Each part links to the card that holds it:
            on a phone the cards stack, and this line is what shows before
            the first scroll. */}
        <ul className="flex flex-wrap gap-x-2.5 sm:gap-x-4" aria-label="Today at a glance">
          {statusLine.map((segment) => (
            <li key={segment.id}>
              <StatusLink segment={segment} />
            </li>
          ))}
        </ul>
      </header>

      <div className={cn(
        "grid grid-cols-1 gap-3 sm:gap-4 @2xl:grid-cols-2 @min-[60rem]:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_minmax(0,1fr)]",
        longQueue && "@min-[60rem]:[&>#waiting]:row-span-2",
      )}>
        <section
          id="nasr"
          className={PANEL}
          aria-labelledby="nasr-heading"
        >
          <div className="flex items-center gap-2">
            <MoonStar className="size-4.5 shrink-0 text-muted-foreground" aria-hidden />
            <h2 id="nasr-heading" className="section-title">
              Nasr
            </h2>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {logged} / 5 salah
            </span>
            <Link to="/nasr" className={cn(PANEL_LINK, "ml-auto")}>
              Tracker <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          <ul className="mt-1 grid grid-cols-5 gap-1.5 sm:mt-3 sm:gap-2" aria-label="Today's prayers">
            {prayers.map(([, label, status]) => (
              <li key={label} className="text-center">
                <span
                  aria-hidden
                  title={`${label} — ${statusLabel(status)}`}
                  className={cn(
                    "block h-1.5 rounded-full",
                    status === "ontime"
                      ? "bg-positive"
                      : status === "qada"
                        ? "bg-warning"
                        : status === "missed"
                          ? "bg-negative"
                          : "bg-track",
                  )}
                />
                <span className="mt-1 block text-xs text-muted-foreground sm:mt-1.5">
                  {label}
                </span>
                <span className="sr-only">{statusLabel(status)}</span>
              </li>
            ))}
          </ul>

          <div className="home-log mt-2 flex items-center justify-between gap-3 rounded-lg bg-muted/70 px-2.5 py-1 sm:mt-3 sm:py-2">
            <p className="min-w-0 font-medium">
              {nextPrayer ? nextPrayer[1] : "All prayers logged"}
            </p>
            <div className="flex shrink-0" role="group" aria-label="Log prayer">
              <Button
                type="button"
                className="w-16 rounded-r-none"
                disabled={!nextPrayer || logPrayer.isPending}
                aria-label={
                  nextPrayer ? `Log ${nextPrayer[1]} as on time` : undefined
                }
                onClick={() => {
                  if (!nextPrayer) return;
                  logPrayer.mutate({
                    date: nasr.today,
                    key: nextPrayer[0],
                    status: "ontime",
                  });
                }}
              >
                {nextPrayer ? "Log" : "Done"}
              </Button>
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      type="button"
                      size="icon"
                      className="rounded-l-none border-l border-primary-foreground/20 -ml-px max-sm:min-h-11 max-sm:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                      disabled={!nextPrayer || logPrayer.isPending}
                      aria-label={
                        nextPrayer
                          ? `Choose how to log ${nextPrayer[1]}`
                          : "Choose how to log"
                      }
                    >
                      <ChevronDown />
                    </Button>
                  }
                />
                <MenuContent align="end" className="min-w-36">
                  <MenuItem
                    onClick={() => {
                      if (!nextPrayer) return;
                      logPrayer.mutate({
                        date: nasr.today,
                        key: nextPrayer[0],
                        status: "ontime",
                      });
                    }}
                  >
                    On time
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      if (!nextPrayer) return;
                      logPrayer.mutate({
                        date: nasr.today,
                        key: nextPrayer[0],
                        status: "qada",
                      });
                    }}
                  >
                    Qada
                  </MenuItem>
                </MenuContent>
              </Menu>
            </div>
          </div>
          {logPrayer.isError && (
            <p role="alert" className="mt-2 text-xs text-negative">
              The prayer could not be saved. {logPrayer.error.message}
            </p>
          )}

          {/* Read-only on purpose: the practices are logged on Today, where
              the duas are, so Home holds no controls for them. On a phone the
              rows give way to the screen's height, so the strip and its
              figures stay on the same screen. */}
          <ul className="mt-1 sm:mt-2" aria-label="Today's practices">
            {practices.map((practice) => (
              <li key={practice.key}>
                {/* Today scrolls the opened guide into view as it mounts.
                    Without resetScroll={false} the router then scrolls the
                    new page back to the top. */}
                <Link
                  to="/nasr"
                  search={{ guide: practice.key }}
                  resetScroll={false}
                  className="-mx-2 flex min-h-[clamp(2rem,calc(20svh-8rem),2.75rem)] items-center gap-2 rounded-md px-2 hover:bg-muted/60 sm:min-h-8"
                >
                  {practice.complete ? (
                    <Check className="size-4 shrink-0 text-positive" aria-hidden />
                  ) : (
                    <Circle
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  )}
                  <span
                    className={cn(
                      "min-w-0",
                      !practice.complete && "text-muted-foreground",
                    )}
                  >
                    {practice.label}
                  </span>
                  <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    {practice.done}/{practice.total}
                  </span>
                  <ChevronRight
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="sr-only">
                    {practice.complete ? "done" : "not done"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex min-h-7 items-center gap-3 sm:mt-1">
            <span className="text-muted-foreground">Istighfar</span>
            <div
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-track"
              role="img"
              aria-label={`Istighfar ${day.istighfar_count} of ${target}`}
            >
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${istighfar}%` }}
              />
            </div>
            <span className="shrink-0 font-mono text-xs tabular-nums">
              {number(day.istighfar_count)} / {number(target)}
            </span>
          </div>

          <div className="home-history mt-2 flex flex-wrap items-baseline justify-between gap-x-3 border-t pt-2.5 sm:mt-3 sm:pt-3">
            <h3 className="text-[0.8125rem] leading-[1.125rem] font-semibold">
              Last 40 days
            </h3>
            <span className="text-xs text-muted-foreground">
              {nasr.windowDays} of 40 days logged
            </span>
          </div>

          {/* The strip is the day picker: each mark opens its day on Today. */}
          <ul
            className="home-days mt-2 grid grid-cols-10 gap-1 sm:mt-3 sm:grid-cols-[repeat(20,minmax(0,1fr))]"
            aria-label="One mark per day of the last 40 days"
          >
            {marks.map((mark) => (
              <li key={mark.date}>
                {/* No preload: the links above already load Nasr, and forty
                    more would only repeat it. */}
                <Link
                  to="/nasr"
                  search={{ date: mark.date }}
                  preload={false}
                  aria-label={markLabel(mark)}
                  title={markLabel(mark)}
                  className={cn(
                    "flex h-6 flex-col-reverse overflow-hidden rounded-[3px] bg-track focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:h-5",
                    mark.today && "outline-2 outline-offset-1 outline-primary",
                  )}
                >
                  {/* Bottom-up: on time, then qada, then missed. The track
                      showing through is what was never logged. */}
                  {mark.ontime > 0 && (
                    <span
                      aria-hidden
                      className="block w-full bg-positive"
                      style={{ height: `${(mark.ontime / 5) * 100}%` }}
                    />
                  )}
                  {mark.qada > 0 && (
                    <span
                      aria-hidden
                      className="block w-full bg-warning"
                      style={{ height: `${(mark.qada / 5) * 100}%` }}
                    />
                  )}
                  {mark.missed > 0 && (
                    <span
                      aria-hidden
                      className="block w-full bg-negative"
                      style={{ height: `${(mark.missed / 5) * 100}%` }}
                    />
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {emptyDays && (
            <p className="mt-2 text-xs text-muted-foreground">{emptyDays}</p>
          )}

          <Figures
            className="mt-2.5 sm:mt-3"
            items={figures.map(([label, value]) => [label, `${value}%`])}
          />

          {/* The streak is not windowed, so its row says so: the heading above
              covers only the strip and its figures. */}
          <dl className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 border-t pt-2 text-xs sm:mt-3 sm:pt-3">
            {(
              [
                ["Fajr streak, all time", nasr.fajrStreak.current],
                ["Best", nasr.fajrStreak.longest],
              ] as const
            ).map(([label, count]) => (
              <div key={label} className="flex items-baseline gap-1.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-mono font-medium tabular-nums">
                  {count} {count === 1 ? "day" : "days"}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          id="flight"
          className={PANEL}
          aria-labelledby="flight-heading"
        >
          <div className="flex items-center gap-2">
            <PenLine className="size-4.5 shrink-0 text-muted-foreground" aria-hidden />
            <h2 id="flight-heading" className="section-title">
              In flight
            </h2>
            <Link
              to="/content/board"
              search={{}}
              className={cn(PANEL_LINK, "ml-auto")}
            >
              Board <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          {content.total === 0 ? (
            <>
              <p className="mt-2 text-muted-foreground">
                Nothing in flight. Streams, videos, posts, and articles all
                start as a page.
              </p>
              <Button
                size="lg"
                className="mt-4 self-start"
                disabled={creating}
                onClick={() => {
                  setCreating(true);
                  void newPage().finally(() => setCreating(false));
                }}
              >
                <FilePlus2 /> New page
              </Button>
            </>
          ) : (
            <>
              <div className="mt-1 flex flex-wrap gap-1.5 border-b pb-3 sm:mt-2">
                {content.counts
                  .filter((status) => status.count > 0)
                  .map((status) => (
                    <Chip key={status.id} className={chipClass(status.color)}>
                      {status.name}{" "}
                      <span className="ml-1 font-mono tabular-nums">
                        {status.count}
                      </span>
                    </Chip>
                  ))}
                {quiet && (
                  <p className="w-full text-xs text-muted-foreground">
                    No page edited or moved in 2 weeks
                  </p>
                )}
              </div>
              {/* Pinned pages first, then the rest by their last edit. */}
              <ul className="list flex grow flex-col">
                {content.recent.map((page) => (
                  <li
                    key={page.id}
                    className={cn(
                      "flex min-w-0",
                      content.recent.length > 2 && "@2xl:grow",
                    )}
                  >
                    <Link
                      to="/content"
                      search={{ page: page.id }}
                      className="flex min-w-0 grow items-center gap-2.5 py-2.5 hover:text-primary"
                    >
                      <PageTypeTiles icons={page.icons} className="self-start @2xl:self-center" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium break-words">
                          {page.title}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                          {page.pinned && (
                            <span title="Pinned" className="text-primary">
                              <Pin className="size-3" aria-hidden />
                              <span className="sr-only">Pinned</span>
                            </span>
                          )}
                          {page.status && (
                            <Chip className={chipClass(page.statusColor ?? undefined)}>
                              {page.status}
                            </Chip>
                          )}
                          <span>{page.type ?? "No type"}</span>
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 self-start font-mono text-xs leading-5 tabular-nums @2xl:self-center",
                          isQuiet(page.updatedAt)
                            ? "text-warning"
                            : "text-muted-foreground",
                        )}
                      >
                        {relativeTime(page.updatedAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-2.5">
                <Button
                  variant="outline"
                  disabled={creating}
                  onClick={() => {
                    setCreating(true);
                    void newPage().finally(() => setCreating(false));
                  }}
                >
                  <FilePlus2 /> New page
                </Button>
                <span className="text-xs text-muted-foreground">
                  {number(content.total)} active{" "}
                  {content.total === 1 ? "page" : "pages"}
                </span>
                <Link to="/content" search={{}} className={PANEL_LINK}>
                  All pages <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            </>
          )}
        </section>

        <WaitingCard />

        <section
          id="code"
          className={cn(
            PANEL,
            longQueue ? "@min-[60rem]:col-span-2" : "@min-[60rem]:col-span-3",
            github.repositories > 0 &&
              "gap-4 @min-[60rem]:grid @min-[60rem]:grid-cols-2 @min-[60rem]:gap-0",
          )}
          aria-labelledby="code-heading"
        >
          <div className="min-w-0 @min-[60rem]:pr-6">
            <div className="flex items-center gap-2">
              <ChartColumn
                className="size-4.5 shrink-0 text-muted-foreground"
                aria-hidden
              />
              <h2 id="code-heading" className="section-title">
                Last 7 days in code
              </h2>
              <Link
                to="/github/statistics"
                search={defaultFilters()}
                className={cn(PANEL_LINK, "ml-auto")}
              >
                Statistics <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>

            {github.repositories === 0 ? (
              <>
                <p className="mt-2 text-muted-foreground">
                  No repositories imported yet. Add them once and commits land
                  here on their own.
                </p>
                <Link
                  to="/github/repositories"
                  search={defaultFilters()}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "mt-4",
                  )}
                >
                  Add repositories <ArrowRight className="size-4" />
                </Link>
              </>
            ) : (
              <>
                <Figures
                  className="mt-2"
                  items={[
                    ["Requests merged", number(week.authoredPrs)],
                    ["Commits", number(week.commits)],
                    [
                      "Active days",
                      <>
                        {week.activeDays}
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          / 7
                        </span>
                      </>,
                    ],
                  ]}
                />
                <p className="mt-3 font-mono text-xs tabular-nums">
                  <span className="text-positive">
                    +{number(week.additions)}
                  </span>
                  <span className="text-muted-foreground"> / </span>
                  <span className="text-negative">
                    &minus;{number(week.deletions)}
                  </span>
                  <span className="text-muted-foreground"> lines</span>
                </p>
                {/* The chart keeps one height whatever the counts, so the
                    card does not jump when they change. */}
                <div className="mt-4">
                  <p className="text-xs text-muted-foreground">
                    Requests merged per day
                  </p>
                  {/* The axis is drawn whether or not anything was merged: a
                      week of nothing is a fact about the week, not a missing
                      chart. */}
                  <MergedPerDay days={week.days} />
                  {peak === 0 && (
                    <p className="mt-3 text-[0.8125rem] text-muted-foreground">
                      Nothing merged in the last 7 days.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          {github.repositories > 0 && (
            <div className="min-w-0 border-t pt-2 @min-[60rem]:border-t-0 @min-[60rem]:border-l @min-[60rem]:pt-0 @min-[60rem]:pl-6">
              {/* Not limited to the week: this says what shipped last. */}
              <div className="flex items-center gap-2">
                <GitMerge
                  className="size-4.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <h3 id="code-latest" className="section-title">
                  Latest merged
                </h3>
                <Link
                  to="/github"
                  search={defaultFilters()}
                  className={cn(PANEL_LINK, "ml-auto")}
                >
                  GitHub <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
              {github.latestMerged.length ? (
                <ul className="list" aria-labelledby="code-latest">
                  {github.latestMerged.map((request) => (
                    <li key={request.url} className="min-w-0">
                      <a
                        href={request.url}
                        target="_blank"
                        rel="noreferrer"
                        title={request.repo}
                        className="block py-2.5 hover:text-primary"
                      >
                        <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                          <span className="min-w-0 break-words">
                            {repoName(request.repo)} · #{request.number}
                          </span>
                          <span
                            className="shrink-0 font-mono tabular-nums"
                            suppressHydrationWarning
                          >
                            {age(request.mergedAt)}
                          </span>
                        </span>
                        <span className="mt-0.5 line-clamp-2 break-words">
                          {request.title}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  Nothing merged yet.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** Three figures across a panel, each under the name of what it counts. */
function Figures({
  items,
  className,
}: {
  items: (readonly [label: string, value: ReactNode])[];
  className?: string;
}) {
  return (
    <dl className={cn("grid grid-cols-3 gap-x-2", className)}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="figure mt-0.5">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The card each part of the status line jumps to, as that card's icon. */
const STATUS_ICONS: Record<StatusSegment["card"], LucideIcon> = {
  nasr: MoonStar,
  waiting: GitPullRequest,
  flight: PenLine,
};

/** One part of the status line: its figures set apart, the whole a link to its card. */
function StatusLink({ segment }: { segment: StatusSegment }) {
  // Ages read the clock, which moves between the server render and
  // hydration. Keep the server's text rather than flag the drift.
  const figure = "font-mono font-semibold tabular-nums text-foreground";
  const Icon = STATUS_ICONS[segment.card];
  return (
    // No preload: the link stays on this page. The hash is part of the
    // match, or every part would read as the current page, since "/" is
    // Home's own path.
    <Link
      to="/"
      hash={segment.card}
      activeOptions={{ includeHash: true }}
      preload={false}
      className="flex min-h-6 items-center gap-1 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground sm:min-h-8 sm:gap-1.5 sm:text-[0.8125rem]"
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span>
        {segment.lead && (
          <>
            <span className={figure} suppressHydrationWarning>
              {segment.lead}
            </span>{" "}
          </>
        )}
        {segment.text}
        {segment.tail && (
          <>
            {" "}
            <span className={figure} suppressHydrationWarning>
              {segment.tail}
            </span>
          </>
        )}
      </span>
    </Link>
  );
}

/** A 20px label on a row: why the row is there, or what state it is in. */
function Chip({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-md px-1.5 text-[0.6875rem] font-medium",
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * What waits on you on GitHub, read live rather than from the imported
 * snapshots, and on its own query so a slow search never holds up the day.
 */
function WaitingCard() {
  const work = useQuery(openWorkSummaryQuery);
  const data = work.data;
  const failed =
    Boolean(work.error) ||
    Boolean(data?.error) ||
    Boolean(data && !data.connected);
  return (
    <section
      id="waiting"
      className={PANEL}
      aria-labelledby="waiting-heading"
    >
      <div className="flex items-center gap-2">
        <GitPullRequest
          className="size-4.5 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <h2 id="waiting-heading" className="section-title">
          Waiting on you
        </h2>
        <Link
          to="/github/work"
          search={defaultFilters()}
          className={cn(PANEL_LINK, "ml-auto")}
        >
          Work <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      {work.isPending ? (
        <div className="mt-4 space-y-3" aria-label="Loading open work">
          <div className="h-14 animate-pulse rounded-lg bg-muted" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
        </div>
      ) : (
        <>
          {data && data.connected ? (
            <>
              <Figures
                className="mt-1 border-b pb-3 sm:mt-2"
                items={[
                  ["Needs you", number(data.needsYou)],
                  ["Needs triage", number(data.triage)],
                  ["Going stale", number(data.stale)],
                ]}
              />

              {data.waiting.length ? (
                <>
                  {/* The Overview's order, labelled so it is not read as
                      recency: review requests and assignments together, the
                      quietest first, with the reason on each row. It replaces
                      the oldest-created order that #10 and #124 chose, so Home
                      and Overview agree on what to act on first. */}
                  <h3
                    id="waiting-order"
                    className="mt-3 text-xs text-muted-foreground"
                  >
                    Reviews and assignments, quietest first
                  </h3>
                  <ul
                    className="list flex min-w-0 grow flex-col"
                    aria-labelledby="waiting-order"
                  >
                    {data.waiting.map((item) => (
                      <li
                        key={item.id}
                        className={cn(
                          "flex min-w-0 items-center",
                          data.waiting.length > 2 && "@2xl:grow",
                        )}
                      >
                        {/* Two lines: in a third of the row there is no room
                            for the repo and the title side by side, so the
                            title gets its own line and the owner moves to the
                            tooltip. */}
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          title={item.repo}
                          className="block min-w-0 grow py-2.5 hover:text-primary"
                        >
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            {/* The summary carries no kind; GitHub's own
                                address says which one the row is. */}
                            {item.url.includes("/pull/") ? (
                              <GitPullRequest
                                className="size-3.5 shrink-0 text-primary"
                                aria-hidden
                              />
                            ) : (
                              <CircleDot className="size-3.5 shrink-0" aria-hidden />
                            )}
                            <span className="min-w-0 break-words">
                              {repoName(item.repo)} · #{item.number}
                            </span>
                            <span
                              className="ml-auto shrink-0 font-mono tabular-nums"
                              suppressHydrationWarning
                            >
                              {age(item.updatedAt)}
                            </span>
                          </span>
                          <span className="mt-0.5 line-clamp-2 break-words">
                            {item.title}
                          </span>
                          <span className="mt-1.5 flex flex-wrap gap-1.5">
                            <Chip
                              className={
                                item.reasons.includes("review")
                                  ? "bg-primary/10 text-primary"
                                  : "bg-muted text-muted-foreground"
                              }
                            >
                              {reasonLabel(item)}
                            </Chip>
                            {isStale(item.updatedAt) && (
                              <Chip className="bg-warning/15 text-warning">
                                Quiet 14+ days
                              </Chip>
                            )}
                            {item.draft && (
                              <Chip className="bg-muted text-muted-foreground">
                                Draft
                              </Chip>
                            )}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              ) : failed ? null : (
                <p className="mt-3 text-muted-foreground">Nothing needs you.</p>
              )}
            </>
          ) : null}

          {failed ? (
            <p
              role="alert"
              className="my-3 flex items-start gap-2 rounded-lg border border-negative/30 bg-negative/5 px-4 py-3 text-xs text-negative"
            >
              <CircleAlert className="mt-px size-3.5 shrink-0" />
              <span className="min-w-0 break-words">
                {work.error?.message || data?.error || "Could not read GitHub."}
              </span>
            </p>
          ) : null}

          {data && data.connected ? (
            // Ages read the clock, which moves between the server render and
            // hydration. Keep the server's text rather than flag the drift.
            <p
              className="mt-auto border-t pt-2.5 text-xs text-muted-foreground"
              suppressHydrationWarning
            >
              Checked {age(data.fetchedAt)} ago
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

function statusLabel(status: PrayerStatus) {
  return status === "ontime"
    ? "on time"
    : status === "qada"
      ? "qada"
      : status === "missed"
        ? "missed"
        : "not logged";
}

function MergedPerDay({ days }: { days: { day: string; prs: number }[] }) {
  const definition = useMemo(
    () =>
      weekChart(days, {
        label: (entry) =>
          `${entry.day} — ${entry.prs} ${entry.prs === 1 ? "request" : "requests"} merged`,
        tick: weekday,
      }),
    [days],
  );
  return (
    <Chart
      definition={definition}
      height={128}
      initialWidth={260}
      className="mt-3"
      ariaLabel={`Requests merged per day, ${days.map((entry) => `${weekday(entry.day)} ${entry.prs}`).join(", ")}`}
    />
  );
}

function weekday(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    timeZone: "UTC",
  });
}
