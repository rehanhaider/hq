import { useEffect, useRef, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ChevronUp, X } from "lucide-react";
import {
  currentNasrDay,
  dayWriteFailure,
  dayWriteMutationKey,
  dayWriteMutationOptions,
  istighfarMutationKey,
  istighfarMutationOptions,
  latestIstighfarCount,
  liveNasrDays,
  nasrDayQuery,
  nasrQuery,
  nextIstighfarSave,
  pendingDayWriteFilters,
  pendingIstighfarFilters,
  saveFailure,
  withDayWrites,
  writeOutcome,
  type DayWrite,
  type IstighfarSave,
} from "@/queries/nasr";
import { Button } from "@/components/ui/button";
import {
  NASR_GUIDES,
  ADHKAR_KEYS,
  practiceProgress,
  canClearSavedCompletion,
  emptyDay,
  type PracticeProgress,
  postPrayerItems,
  prayers,
  type Reading,
  beforeSleepDuas,
  wakingDuas,
  dayOrToday,
  isDuaKey,
  middayPrayerLabel,
  nasrTodaySearchSchema,
  openDayStreak,
  prayerOnTimeStreak,
  rowStrip,
  shiftDate,
  type DuaText,
  type NasrContent,
  type NasrContentItemKey,
  type NasrDay,
  type PrayerStatus,
  type StreakResult,
  type StripTone,
} from "@/lib/nasr";

/**
 * The day shown is the `date` search parameter, so a day is a link: Home's
 * strip opens one. `guide` opens that practice's guide on arrival.
 */
export const Route = createFileRoute("/nasr/")({
  validateSearch: nasrTodaySearchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(nasrQuery),
  component: TodayPage,
});

function TodayPage() {
  const queryClient = useQueryClient();
  const summary = useQuery(nasrQuery);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const today = summary.data?.today ?? "";
  const selected = today ? dayOrToday(search.date, today) : "";
  const isToday = selected === today;
  const dayQuery = useQuery(nasrDayQuery(selected));
  function showDay(date: string) {
    void navigate({
      search: (previous) => ({
        ...previous,
        date: dayOrToday(date, today) === today ? undefined : date,
      }),
      replace: true,
    });
  }
  // Salah, practice, guide tick and night writes never lock the page. Each
  // shows at once: the page reads the cached day with the unsaved writes
  // applied, so a refetch that lands mid-run cannot undo a tap.
  const write = useMutation(dayWriteMutationOptions(queryClient));
  const pendingWrites = useMutationState({
    filters: pendingDayWriteFilters,
    select: (mutation) => mutation.state.variables as DayWrite | undefined,
  });
  // A hook's own error follows only its newest write, and a run can span days.
  const writeError = dayWriteFailure(
    useMutationState({
      filters: { mutationKey: dayWriteMutationKey },
      select: writeOutcome,
    }),
  );
  // While a run of Istighfar taps is saving, the counter shows and builds on
  // the newest unsaved tap, not the cached day, which another save's refetch
  // can set lower.
  const istighfar = useMutation(istighfarMutationOptions(queryClient));
  const pendingIstighfar = useMutationState({
    filters: pendingIstighfarFilters,
    select: (mutation) => mutation.state.variables as IstighfarSave | undefined,
  });
  const istighfarError = saveFailure(
    useMutationState({
      filters: { mutationKey: istighfarMutationKey },
      select: writeOutcome,
    }),
  );
  function stepIstighfar(step: number) {
    const save = nextIstighfarSave(queryClient, selected, step);
    if (save) istighfar.mutate(save);
  }
  const saveError = writeError ?? istighfarError;
  if (summary.isPending) {
    return (
      <p className="py-16 text-center text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  const data = summary.data;
  const day =
    dayQuery.data &&
    data &&
    withDayWrites(dayQuery.data, pendingWrites, data.content);
  const history = liveNasrDays(queryClient);
  const logged = prayers.filter(
    ({ key }) => (day?.[key] ?? null) !== null,
  ).length;
  const nightTicks = [...(day?.adhkar_ticks ?? [])];
  if (day?.night_ayat_kursi) nightTicks.push("night-kursi");
  if (day?.night_baqarah) nightTicks.push("night-baqarah");
  const readableDate = selected
    ? new Date(`${selected}T12:00:00Z`).toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      })
    : "";
  // Each tap builds on the day as shown now, read straight from the caches
  // rather than the last render, so taps between renders still add up.
  function writeDay(build: (current: NasrDay) => DayWrite) {
    const current = currentNasrDay(queryClient, selected);
    if (current) write.mutate(build(current));
  }
  function clearPrayer(key: (typeof prayers)[number]["key"]) {
    writeDay(() => ({ kind: "update", data: { date: selected, [key]: null } }));
  }
  function togglePrayer(key: (typeof prayers)[number]["key"]) {
    writeDay((current) => {
      const cycle: Exclude<PrayerStatus, null>[] = ["ontime", "qada", "missed"];
      const value = current[key];
      const idx = value === null ? -1 : cycle.indexOf(value);
      return {
        kind: "update",
        data: { date: selected, [key]: cycle[(idx + 1) % cycle.length] },
      };
    });
  }
  function tickNightItem(id: string) {
    if (id === "night-kursi" || id === "night-baqarah") {
      const key = id === "night-kursi" ? "night_ayat_kursi" : "night_baqarah";
      writeDay((current) => ({
        kind: "update",
        data: { date: selected, [key]: !current[key] },
      }));
    } else {
      tickItem(id);
    }
  }
  function tickItem(id: string) {
    writeDay((current) => ({
      kind: "tick",
      data: {
        date: selected,
        item_id: id,
        done: !current.adhkar_ticks.includes(id),
      },
    }));
  }
  return (
    <div className="@container space-y-4">
      <div className="-ml-2 flex min-h-10 items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous day"
          onClick={() => showDay(shiftDate(selected, -1))}
        >
          <ChevronLeft />
        </Button>
        <p className="text-sm font-medium">
          {readableDate}
        </p>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next day"
          disabled={isToday}
          onClick={() => showDay(shiftDate(selected, 1))}
        >
          <ChevronRight />
        </Button>
        {!isToday && (
          <Button
            variant="ghost"
            className="text-primary"
            onClick={() => showDay(today)}
          >
            Today
          </Button>
        )}
      </div>

      {saveError && (
        <p role="alert" className="text-sm text-negative">
          Your change could not be saved. {saveError.message}
        </p>
      )}
      {dayQuery.isError && (
        <p role="alert" className="text-sm text-negative">
          This day could not load. {dayQuery.error.message}
        </p>
      )}
      <fieldset
        disabled={dayQuery.isPending || dayQuery.isError}
        className="min-w-0 disabled:opacity-60"
      >
        {/* Two columns that each keep their own height, so a guide opened in
            one leaves no gap in the other. On a phone the columns dissolve
            and the counter moves up, between Salah and the practices. */}
        <div className="flex flex-col gap-4 @4xl:grid @4xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @4xl:items-start">
          <div className="contents @4xl:flex @4xl:min-w-0 @4xl:flex-col @4xl:gap-4">
            <section
              className="card order-1 min-w-0 px-4 pt-4 pb-2"
              aria-labelledby="nasr-salah-title"
            >
              <div className="flex items-center justify-between gap-3 pb-2">
                <h2 id="nasr-salah-title" className="section-title">Salah</h2>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {logged} / 5 logged
                </span>
              </div>
              <div className="list">
                {prayers.map(({ key, label }) => {
                  const value = (day?.[key] ?? null) as PrayerStatus;
                  const name =
                    key === "dhuhr" && selected
                      ? middayPrayerLabel(selected)
                      : label;
                  return (
                    <div key={key} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => togglePrayer(key)}
                        className="-ml-2 flex min-h-11 min-w-0 flex-1 touch-manipulation items-center justify-between gap-4 rounded-lg px-2 text-left hover:bg-muted/60"
                      >
                        <span className="text-sm font-medium">{name}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs ${statusTone(value)}`}
                        >
                          {statusLabel(value)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => clearPrayer(key)}
                        disabled={value === null}
                        aria-label={`Clear ${name}`}
                        className="-mr-2 inline-flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-0"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <section
              className="card order-3 min-w-0 px-4 pt-4 pb-2"
              aria-labelledby="nasr-practices-title"
            >
              <h2 id="nasr-practices-title" className="section-title pb-2">
                Daily practices
              </h2>
              <div className="list">
                {practiceProgress(day ?? emptyDay(selected), data?.content ?? []).map((practice) => {
                  const { key } = practice;
                  const openOnArrival = search.guide === key;
                  const ticks = day?.adhkar_ticks ?? [];
                  if (key === "waking" || key === "before_sleep") {
                    return (
                      <ReadingGuide
                        key={key}
                        practice={practice}
                        openOnArrival={openOnArrival}
                        items={key === "waking" ? wakingDuas : beforeSleepDuas}
                        ticks={ticks}
                        onTick={tickItem}
                      />
                    );
                  }
                  if (key === "after_prayer") {
                    return (
                      <AfterPrayerGuide
                        key={key}
                        practice={practice}
                        openOnArrival={openOnArrival}
                        date={selected}
                        ticks={ticks}
                        onTick={tickItem}
                      />
                    );
                  }
                  const itemKey = key === "night" ? "night_ayat" : key;
                  const items = (data?.content ?? []).filter(item => item.item_key === itemKey);
                  return (
                    <PracticeDisclosure
                      key={key}
                      practice={practice}
                      itemKey={itemKey}
                      openOnArrival={openOnArrival}
                      streak={key === "morning_adhkar" || key === "evening_adhkar"
                        ? data?.practiceStreaks[key] : undefined}
                      itemStreaks={key === "daily_duas" ? data?.practiceStreaks.duas : undefined}
                      items={items}
                      ticks={key === "night" ? nightTicks : ticks}
                      onTickItem={key === "night" ? tickNightItem : tickItem}
                      onClear={key !== "night" && canClearSavedCompletion(practice, selected, items)
                        ? () => writeDay(() => ({
                            kind: "update", data: { date: selected, [key]: false },
                          }))
                        : undefined}
                    />
                  );
                })}
              </div>
            </section>
          </div>

          <div className="contents @4xl:flex @4xl:min-w-0 @4xl:flex-col @4xl:gap-4">
            <IstighfarCounter
              count={
                latestIstighfarCount(pendingIstighfar, selected) ??
                day?.istighfar_count ??
                0
              }
              target={data?.settings.istighfar_target ?? 100}
              items={(data?.content ?? []).filter(
                (item) => item.item_key === "istighfar",
              )}
              onStep={stepIstighfar}
            />
            {data && (
              <StreaksSection
                history={history}
                today={today}
                selected={selected}
                istighfarTarget={data.settings.istighfar_target}
              />
            )}
          </div>
        </div>
      </fieldset>
    </div>
  );
}

const STRIP_DAYS = 60;

const prayerStripTones = {
  ontime: "positive",
  qada: "warning",
  missed: "negative",
} satisfies Record<Exclude<PrayerStatus, null>, StripTone>;

const stripTones: Record<StripTone, { className: string; description: string }> = {
  positive: { className: "bg-positive", description: "done" },
  partial: { className: "bg-positive/40", description: "partly done" },
  warning: { className: "bg-warning", description: "qada" },
  negative: { className: "bg-negative", description: "missed" },
  empty: { className: "bg-track", description: "not done" },
};

const prayerStripWords: Partial<Record<StripTone, string>> = {
  positive: "on time",
  empty: "not logged",
};

const stripDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

function nightStripTone(day: NasrDay | undefined): StripTone {
  const parts = [day?.night_ayat_kursi, day?.night_baqarah, day?.night_three_suras];
  if (parts.every(Boolean)) return "positive";
  return parts.some(Boolean) ? "partial" : "empty";
}

/** A day's Istighfar counts once it reaches the target, as adherence does. */
function istighfarStripTone(day: NasrDay | undefined, target: number): StripTone {
  const count = day?.istighfar_count ?? 0;
  if (count >= target) return "positive";
  return count > 0 ? "partial" : "empty";
}

function StreaksSection({
  history,
  today,
  selected,
  istighfarTarget,
}: {
  history: NasrDay[];
  today: string;
  selected: string;
  istighfarTarget: number;
}) {
  return (
    <section
      className="card order-4 min-w-0 p-4"
      aria-labelledby="nasr-streaks-title"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="nasr-streaks-title" className="section-title">Streaks</h2>
        <span className="text-xs text-muted-foreground">
          Recent days · Current streak
        </span>
      </div>
      <div className="mt-4">
        <p className="section-label pb-1">Salah</p>
        {prayers.map(({ key, label }) => (
          <StreakRow
            key={key}
            label={key === "dhuhr" ? middayPrayerLabel(selected) : label}
            selected={selected}
            streak={prayerOnTimeStreak(history, key, today)}
            marks={rowStrip(history, today, STRIP_DAYS, (day) => {
              const status = day?.[key];
              return status ? prayerStripTones[status] : "empty";
            })}
            words={prayerStripWords}
          />
        ))}
        <div className="my-3 h-px bg-border" />
        <p className="section-label pb-1">Daily practices</p>
        {ADHKAR_KEYS.map((key) => (
          <StreakRow
            key={key}
            label={NASR_GUIDES[key].title}
            selected={selected}
            streak={openDayStreak(history, today, (day) => day[key])}
            marks={rowStrip(history, today, STRIP_DAYS, (day) =>
              day?.[key] ? "positive" : "empty",
            )}
          />
        ))}
        <StreakRow
          label={NASR_GUIDES.night_ayat.title}
          selected={selected}
          streak={openDayStreak(history, today, (day) => nightStripTone(day) === "positive")}
          marks={rowStrip(history, today, STRIP_DAYS, nightStripTone)}
        />
        <StreakRow
          label={NASR_GUIDES.istighfar.title}
          selected={selected}
          streak={openDayStreak(
            history,
            today,
            (day) => istighfarStripTone(day, istighfarTarget) === "positive",
          )}
          marks={rowStrip(history, today, STRIP_DAYS, (day) =>
            istighfarStripTone(day, istighfarTarget),
          )}
        />
      </div>
    </section>
  );
}

function StreakRow({
  label,
  selected,
  streak: { current, longest },
  marks,
  words,
}: {
  label: string;
  selected: string;
  streak: StreakResult;
  marks: ReturnType<typeof rowStrip>;
  words?: Partial<Record<StripTone, string>>;
}) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_1.75rem] items-center gap-2 py-1">
      <span className="truncate text-xs text-muted-foreground">{label}</span>
      <div
        className="flex min-w-0 justify-end gap-0.5 overflow-hidden py-1 pr-[3px]"
        role="img"
        aria-label={`${label}: ${current}-day streak, best ${longest}`}
      >
        {marks.map(({ date, tone }) => {
          const dayLabel = stripDate.format(new Date(`${date}T12:00:00Z`)).replace(",", "");
          const { className, description } = stripTones[tone];
          return (
            <span
              key={date}
              aria-hidden
              title={`${dayLabel} — ${words?.[tone] ?? description}`}
              className={`h-4 w-1.5 shrink-0 rounded-[2px] ${className} ${date === selected ? "outline-2 outline-offset-1 outline-primary" : ""}`}
            />
          );
        })}
      </div>
      <span
        aria-hidden
        title={`Current streak ${current} ${current === 1 ? "day" : "days"} · best ${longest}`}
        className={`text-right font-mono text-xs tabular-nums ${current > 0 ? "text-positive" : "text-muted-foreground"}`}
      >
        {current}
      </span>
    </div>
  );
}

function streakText({ current, longest }: StreakResult) {
  if (longest === 0) return "No streak yet";
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  return current > 0
    ? `${current}-day streak · best ${days(longest)}`
    : `No current streak · best ${days(longest)}`;
}

function statusLabel(value: PrayerStatus) {
  if (value === "ontime") return "On time";
  if (value === "qada") return "Qada";
  if (value === "missed") return "Missed";
  return "Not set";
}

function statusTone(value: PrayerStatus) {
  if (value === "ontime") return "bg-positive/10 text-positive";
  if (value === "qada") return "bg-warning/15 text-warning";
  if (value === "missed") return "bg-negative/10 text-negative";
  return "bg-muted text-muted-foreground";
}

/**
 * A disclosure the `guide` parameter opened scrolls into view once, when it
 * mounts. After that it is the reader's to collapse and open again.
 */
function useScrollOnArrival(openOnArrival: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (openOnArrival) ref.current?.scrollIntoView({ block: "start" });
  }, []);
  return ref;
}

function PracticeDisclosure({
  itemKey,
  openOnArrival,
  practice,
  onClear,
  streak,
  itemStreaks,
  items,
  ticks,
  onTickItem,
}: {
  itemKey: NasrContentItemKey;
  openOnArrival: boolean;
  practice: PracticeProgress;
  onClear?: () => void;
  streak?: StreakResult;
  itemStreaks?: Record<string, StreakResult>;
  items: NasrContent[];
  ticks: string[];
  onTickItem: (id: string) => void;
}) {
  const [open, setOpen] = useState(openOnArrival);
  const ref = useScrollOnArrival(openOnArrival);
  const guide = NASR_GUIDES[itemKey];
  const { label, complete, done, total } = practice;
  return (
    <div ref={ref} className="scroll-mt-16">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="group flex min-h-12 w-full touch-manipulation items-center justify-between gap-3 rounded-lg py-2 text-left hover:bg-muted/60"
      >
        <span className="min-w-0">
          <span className={`block text-sm font-medium ${complete ? "text-positive" : ""}`}>
            {label}{" "}
            {total > 0 && (
              <span className="font-mono text-xs font-normal tabular-nums">
                {done}/{total}
              </span>
            )}
          </span>
          <span className="block text-xs text-muted-foreground">{guide.window}</span>
          {streak && (
            <span className="block text-xs tabular-nums text-muted-foreground">
              {streakText(streak)}
            </span>
          )}
        </span>
        <GuideLabel open={open} />
      </button>
      {open && (
        <div className="pt-1 pb-3">
          {onClear && (
            <div className="mb-2 rounded-lg bg-muted p-3 text-sm">
              This day is marked complete. These duas were added later.
              <Button type="button" variant="outline" className="mt-2 block" onClick={onClear}>
                Clear saved completion
              </Button>
            </div>
          )}
          <PracticeGuide
            itemKey={itemKey}
            items={items}
            ticks={ticks}
            onTickItem={onTickItem}
            streaks={itemStreaks}
          />
        </div>
      )}
    </div>
  );
}

/** The words on a guide's button. The chevron points to where it opens. */
function GuideLabel({ open }: { open: boolean }) {
  const Chevron = open ? ChevronUp : ChevronRight;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary underline-offset-4 group-hover:underline">
      {open ? "Hide guide" : "Open guide"}
      <Chevron className="size-3.5" aria-hidden />
    </span>
  );
}

function PracticeGuide({
  itemKey,
  items,
  ticks,
  onTickItem,
  streaks,
}: {
  itemKey: NasrContentItemKey;
  items: NasrContent[];
  ticks?: string[];
  onTickItem?: (id: string) => void;
  streaks?: Record<string, StreakResult>;
}) {
  const guide = NASR_GUIDES[itemKey];
  const required = items.filter((item) => !item.optional);
  const optional = items.filter((item) => item.optional);
  const entries = (list: NasrContent[]) =>
    list.map((item, index) => (
      <ContentEntry
        key={item.id}
        item={item}
        number={index + 1}
        done={ticks?.includes(item.id) ?? false}
        streak={streaks?.[item.id]}
        onToggle={onTickItem ? () => onTickItem(item.id) : undefined}
      />
    ));
  return (
    <div className="-mx-2 rounded-lg bg-background px-2 pb-4 pt-3 sm:mx-0 sm:px-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-primary">{guide.window}</p>
        {isDuaKey(itemKey) && (
          <Link
            to="/nasr/settings"
            hash="duas"
            className="-my-3 inline-flex min-h-11 shrink-0 items-center text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            Edit duas
          </Link>
        )}
      </div>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        {guide.summary}
      </p>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Loading the recitation guide…
        </p>
      ) : (
        <ol className="mt-5 space-y-4">{entries(required)}</ol>
      )}
      {guide.optional && optional.length > 0 && (
        <section className="mt-8">
          <h3 className="text-sm font-semibold">{guide.optional.title}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {guide.optional.summary}
          </p>
          <ol className="mt-4 space-y-4">{entries(optional)}</ol>
        </section>
      )}
      {guide.closingNote && (
        <p className="mt-5 border-l-2 border-primary/50 pl-3 text-xs leading-5 text-muted-foreground">
          {guide.closingNote}
        </p>
      )}
    </div>
  );
}

type ReadingProps = {
  items: Reading[];
  ticks: string[];
  onTick?: (id: string) => void;
};

function Readings({ items, ticks, onTick }: ReadingProps) {
  return (
    <ol className="mt-3 space-y-4">
      {items.map((item, index) => (
        <ContentEntry
          key={item.id}
          item={item}
          number={index + 1}
          done={ticks.includes(item.id)}
          onToggle={onTick && (() => onTick(item.id))}
        />
      ))}
    </ol>
  );
}

type ReadingGuideProps = ReadingProps & {
  practice: PracticeProgress;
  openOnArrival: boolean;
  children?: React.ReactNode;
};

function AfterPrayerGuide({
  date, ticks, onTick, practice, openOnArrival,
}: Omit<ReadingGuideProps, "items"> & { date: string }) {
  const [selected, setSelected] = useState<(typeof prayers)[number]["key"]>("fajr");
  const groups = prayers.map(({ key, label }) => {
    const items = postPrayerItems(key);
    return {
      key,
      label: key === "dhuhr" && date ? middayPrayerLabel(date) : label,
      items,
      done: items.filter((item) => ticks.includes(item.id)).length,
    };
  });
  const current = groups.find((group) => group.key === selected)!;
  return (
    <ReadingGuide
      practice={practice}
      openOnArrival={openOnArrival}
      items={current.items}
      ticks={ticks}
      onTick={onTick}
    >
      <div role="group" aria-label="Choose prayer" className="grid grid-cols-5 gap-1 pt-2">
        {groups.map(({ key, label, items, done }) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === selected}
            onClick={() => setSelected(key)}
            className="flex min-h-12 flex-col items-center justify-center rounded-lg border text-xs font-medium aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
          >
            {label}
            <span className="font-mono text-[11px] tabular-nums">{done}/{items.length}</span>
          </button>
        ))}
      </div>
    </ReadingGuide>
  );
}

function ReadingGuide({
  practice, items, ticks, onTick, children, openOnArrival,
}: ReadingGuideProps) {
  const [open, setOpen] = useState(openOnArrival);
  const ref = useScrollOnArrival(openOnArrival);
  const { label: title, done, total } = practice;
  return (
    <div ref={ref} className="scroll-mt-16">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? "Hide" : "Open"} guide for ${title}`}
        onClick={() => setOpen(!open)}
        className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left text-sm font-medium"
      >
        <span>
          {title}
          <span className="block text-xs font-normal tabular-nums text-muted-foreground">
            {done}/{total}{practice.key === "after_prayer" && " prayers"}
          </span>
        </span>
        <GuideLabel open={open} />
      </button>
      {open && (
        <div className="pb-3">
          {children}
          <Readings items={items} ticks={ticks} onTick={onTick} />
        </div>
      )}
    </div>
  );
}

function ContentEntry({
  item,
  number,
  done = false,
  streak,
  onToggle,
}: {
  item: DuaText;
  number: number;
  done?: boolean;
  streak?: StreakResult;
  onToggle?: () => void;
}) {
  return (
    <li
      className={
        onToggle && done ? "card p-4 border-positive/30 bg-positive/10" : "card p-4"
      }
    >
      <div className="flex items-start gap-3">
        {/* On a phone the tick ends the row, under the right thumb. */}
        {onToggle && (
          <label className="order-last -m-3 inline-flex shrink-0 cursor-pointer p-3 sm:order-first">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={done}
              aria-label={`${done ? "Mark not done" : "Mark done"}: ${item.title}`}
              onChange={onToggle}
            />
            <span className="inline-flex shrink-0 rounded-[6px] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
              <CheckMark complete={done} />
            </span>
          </label>
        )}
        <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3">
          <div
            className={
              onToggle
                ? "flex min-w-0 items-center gap-3"
                : "flex min-w-0 gap-3"
            }
          >
            <span className="text-xs tabular-nums text-muted-foreground">
              {String(number).padStart(2, "0")}
            </span>
            <h3
              className={
                onToggle && done
                  ? "text-sm font-semibold leading-5 text-positive"
                  : "text-sm font-semibold leading-5"
              }
            >
              {item.title}
            </h3>
          </div>
          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs text-primary">
            {item.repetitions}
          </span>
        </div>
      </div>
      {streak && (
        <p className="mt-2 text-xs tabular-nums text-muted-foreground">
          {streakText(streak)}
        </p>
      )}
      {item.arabic && (
        <p
          lang="ar"
          dir="rtl"
          className="mt-5 whitespace-pre-line text-right font-serif text-[1.65rem] leading-[2.15]"
        >
          {item.arabic}
        </p>
      )}
      {item.transliteration && (
        <p className="mt-4 whitespace-pre-line text-sm italic leading-6 text-muted-foreground">
          {item.transliteration}
        </p>
      )}
      {item.meaning && (
        <p className="mt-3 whitespace-pre-line text-sm leading-6">
          {item.meaning}
        </p>
      )}
      {item.note && (
        <p className="mt-3 whitespace-pre-line rounded-lg bg-muted px-3 py-2 text-xs leading-5 text-muted-foreground">
          {item.note}
        </p>
      )}
      {(item.grade || item.reference) && (
        <div className="mt-4 flex flex-wrap items-start gap-2 border-t pt-3">
          {item.grade && (
            <span className="rounded-md bg-muted px-2 py-0.5 text-xs uppercase tracking-wide">
              {item.grade}
            </span>
          )}
          <p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">
            {item.reference}
          </p>
        </div>
      )}
    </li>
  );
}

function CheckMark({ complete }: { complete: boolean }) {
  return (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border ${complete ? "border-positive bg-positive text-primary-foreground" : "border-input"}`}
    >
      {complete && (
        <svg
          viewBox="0 0 12 12"
          className="h-3 w-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
        >
          <path
            d="M2.5 6.2 4.8 8.5 9.5 3.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}

function IstighfarCounter({
  count,
  target,
  items,
  onStep,
}: {
  count: number;
  target: number;
  items: NasrContent[];
  onStep: (step: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const pct = Math.min(100, Math.round((count / target) * 100));
  return (
    <section
      className="card order-2 min-w-0 px-4 pt-2 pb-4"
      aria-labelledby="nasr-istighfar-title"
    >
      <div className="flex items-center gap-3">
        <h2 id="nasr-istighfar-title" className="section-title">
          {NASR_GUIDES.istighfar.title}
        </h2>
        <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
          <span className="text-sm font-semibold text-foreground">{count}</span>{" "}
          / {target}
        </span>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="group -mr-2 inline-flex min-h-11 shrink-0 touch-manipulation items-center rounded-lg px-2"
        >
          <GuideLabel open={open} />
        </button>
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-track"
        role="img"
        aria-label={`${pct}% of ${target}`}
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-4 grid grid-cols-4 gap-2">
        <Button
          size="lg"
          variant="outline"
          className="touch-manipulation tabular-nums"
          disabled={count === 0}
          aria-label="Decrement istighfar count"
          onClick={() => onStep(-1)}
        >
          −1
        </Button>
        {[33, 10, 1].map((step) => (
          <Button
            key={step}
            size="lg"
            variant={step === 1 ? "default" : "outline"}
            className="touch-manipulation tabular-nums"
            onClick={() => onStep(step)}
          >
            +{step}
          </Button>
        ))}
      </div>
      {/* Below the buttons, so opening it never moves them. */}
      {open && (
        <div className="pt-4">
          <PracticeGuide itemKey="istighfar" items={items} />
        </div>
      )}
    </section>
  );
}
