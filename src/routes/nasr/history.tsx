import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { nasrQuery } from "@/queries/nasr";
import {
  markLabel,
  windowStrip,
  type AdherenceResult,
  type DayMark,
  type PrayerStatus,
} from "@/lib/nasr";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/nasr/history")({
  loader: ({ context }) => context.queryClient.ensureQueryData(nasrQuery),
  component: HistoryPage,
});

function HistoryPage() {
  const summary = useQuery(nasrQuery);
  if (summary.isPending) {
    return (
      <p className="py-16 text-center text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  const data = summary.data;
  if (!data) return null;
  // Adherence, the streak and the count of logged days in the window come
  // from the server, so the window adherence is measured over is defined in
  // one place. The blocks draw the same window through `windowStrip`.
  const { today, days, windowDays, adherence, fajrStreak } = data;
  const marks = windowStrip(days, today);
  const dayMap = new Map(days.map((d) => [d.date, d]));
  // Zero adherence means nothing was logged *in the window*, which is not the
  // same as having no history: records older than the window read as all-zero.
  const nothingLogged = days.length === 0;
  const emptyWindow = !nothingLogged && windowDays === 0;

  return (
    // The available width changes when the sidebar opens.
    <div className="@container">
      <div className="grid gap-4 @2xl:grid-cols-2">
        <section
          className="card flex min-w-0 flex-col p-4"
          aria-labelledby="nasr-days-title"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="nasr-days-title" className="section-title">
              Last 40 days
            </h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              {windowDays} of 40 logged
            </span>
          </div>

          <div className="@container mt-4 w-full max-w-3xl">
            <ul
              className="grid grid-cols-8 gap-1.5 @2xl:grid-cols-10"
              aria-label="One block per day of the last 40 days"
            >
              {marks.map((mark) => (
                <li key={mark.date}>
                  <DayBlock
                    mark={mark}
                    fajr={dayMap.get(mark.date)?.fajr ?? null}
                  />
                </li>
              ))}
            </ul>
            <div
              aria-hidden
              className="mt-2 flex justify-between text-xs text-muted-foreground"
            >
              <span>{shortDate(marks[0]!.date)}</span>
              <span>Today</span>
            </div>
          </div>
          <ul
            className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
            aria-label="Block colours"
          >
            {legend.map(([label, tone]) => (
              <li key={label} className="inline-flex items-center gap-1.5">
                <span aria-hidden className={cn("size-2.5 rounded-[3px]", tone)} />
                {label}
              </li>
            ))}
          </ul>

          {/* Each figure names the span it covers: only adherence is windowed,
              so the streak says it runs over all time. */}
          {!nothingLogged && (
            <div className="mt-auto pt-4">
              <dl className="section flex flex-wrap justify-between gap-x-2 gap-y-3 pt-4">
                {/* An empty window has no percentage to show. */}
                {!emptyWindow && (
                  <div>
                    <dt className="section-label">Fajr on time, last 40 days</dt>
                    <dd className="mt-2 flex items-baseline gap-2">
                      <span className="figure">
                        {adherence.fajr_ontime?.percentage ?? 0}%
                      </span>
                      <span className="text-xs text-muted-foreground">
                        of {windowDays} logged {windowDays === 1 ? "day" : "days"}
                      </span>
                    </dd>
                  </div>
                )}
                {/* The streak runs over the full history, so it stays visible
                    even when the window is empty. */}
                <div>
                  <dt className="section-label">Fajr streak, all time</dt>
                  <dd className="mt-2 flex items-baseline gap-2">
                    <span className="figure">{fajrStreak.current}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      best {fajrStreak.longest}
                    </span>
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </section>

        <div className="min-w-0 space-y-4">
          {nothingLogged || emptyWindow ? (
            <p className="card p-4 text-sm leading-6 text-muted-foreground">
              {nothingLogged
                ? "Nothing is logged yet. Log a day on Today."
                : "Nothing is logged in the last 40 days. Earlier records are still stored."}
            </p>
          ) : (
            <>
              <Breakdown
                title="Salah"
                adherence={adherence}
                items={[
                  ["fajr", "Fajr"],
                  ["dhuhr", "Dhuhr"],
                  ["asr", "Asr"],
                  ["maghrib", "Maghrib"],
                  ["isha", "Isha"],
                ]}
              />
              <Breakdown
                title="Daily practices"
                adherence={adherence}
                items={[
                  ["morning_adhkar", "Morning adhkar"],
                  ["evening_adhkar", "Evening adhkar"],
                  ["night_ayat_kursi", "Ayat al-Kursi"],
                  ["night_baqarah", "Al-Baqarah"],
                  ["night_three_suras", "Three surahs"],
                  ["ruqyah", "Ruqyah"],
                  ["daily_duas", "Daily duas"],
                  ["istighfar", "Istighfar"],
                ]}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const legend = [
  ["On time", "bg-positive"],
  ["Qada", "bg-warning"],
  ["Missed", "bg-negative"],
  ["Not logged", "bg-track"],
] as const;

const fajrWords: Record<Exclude<PrayerStatus, null>, string> = {
  ontime: "on time",
  qada: "qada",
  missed: "missed",
};

function shortDate(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/**
 * One day, drawn as Home's strip draws it: on time from the bottom, then qada,
 * then missed, a fifth of the block per prayer. The track showing through is
 * what was never logged. It opens its day on Today.
 */
function DayBlock({ mark, fajr }: { mark: DayMark; fajr: PrayerStatus }) {
  const label = `${markLabel(mark)}${fajr ? ` · Fajr ${fajrWords[fajr]}` : ""}`;
  const segments = [
    [mark.ontime, "bg-positive"],
    [mark.qada, "bg-warning"],
    [mark.missed, "bg-negative"],
  ] as const;
  return (
    // No preload: forty links to one page would only repeat the same load.
    <Link
      to="/nasr"
      search={{ date: mark.date }}
      preload={false}
      aria-label={label}
      title={label}
      className={cn(
        "flex aspect-square flex-col-reverse overflow-hidden rounded-md bg-track hover:outline-2 hover:outline-offset-1 hover:outline-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
        mark.today && "outline-2 outline-offset-1 outline-primary",
      )}
    >
      {segments.map(
        ([count, tone]) =>
          count > 0 && (
            <span
              key={tone}
              aria-hidden
              className={cn("block w-full shrink-0", tone)}
              style={{ height: `${(count / 5) * 100}%` }}
            />
          ),
      )}
    </Link>
  );
}

function Breakdown({
  title,
  adherence,
  items,
}: {
  title: string;
  adherence: Record<string, AdherenceResult>;
  items: [string, string][];
}) {
  return (
    <section className="card px-4 pt-4 pb-2" aria-label={`${title} progress`}>
      <h2 className="section-title pb-2">{title}</h2>
      <div className="list">
        {items.map(([key, label]) => {
          const value = adherence[key]!;
          return (
            <div key={key} className="flex min-h-9 items-center gap-3">
              <span className="w-28 shrink-0 text-[0.8125rem]">{label}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-track">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${value.percentage}%` }}
                />
              </div>
              <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                {value.percentage}%
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
