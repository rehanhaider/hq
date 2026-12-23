import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  NASR_CONTENT,
  nightSuraIds,
  postPrayerItems,
  prayers,
  adhkarItemIds,
  emptyDay,
  optionalItemIds,
  type NasrDay,
} from "@/lib/nasr";
import { NasrStore } from "@/server/nasr";
import {
  applyDayWrite,
  currentNasrDay,
  dayWriteFailure,
  dayWriteMutationKey,
  dayWriteMutationOptions,
  istighfarMutationKey,
  istighfarMutationOptions,
  latestIstighfarCount,
  liveNasrDays,
  nasrKeys,
  nasrQuery,
  nextIstighfarSave,
  pendingIstighfarCount,
  saveFailure,
  writeOutcome,
  type DayWrite,
  type IstighfarSave,
} from "./nasr";

const date = "2026-11-21";
const dayBefore = "2026-11-20";

/**
 * The page's write options against a fake server that applies each write
 * with applyDayWrite and answers only when the test says so.
 */
function setup() {
  const client = new QueryClient();
  const server = new Map([date, dayBefore].map((day) => [day, emptyDay(day)]));
  const sent: Array<IstighfarSave | DayWrite> = [];
  const replies: Array<(failure?: Error) => void> = [];
  function reply(apply: () => NasrDay) {
    return new Promise<NasrDay>((resolve, reject) => {
      replies.push((failure) => (failure ? reject(failure) : resolve(apply())));
    });
  }
  const istighfar = new MutationObserver(client, {
    ...istighfarMutationOptions(client),
    mutationFn: (save: IstighfarSave) => {
      sent.push(save);
      return reply(() => {
        const day = { ...server.get(save.date)!, ...save };
        server.set(save.date, day);
        return day;
      });
    },
  });
  const writes = new MutationObserver(client, {
    ...dayWriteMutationOptions(client),
    mutationFn: (write: DayWrite) => {
      sent.push(write);
      return reply(() => {
        const day = applyDayWrite(server.get(write.data.date)!, write, NASR_CONTENT);
        server.set(write.data.date, day);
        return day;
      });
    },
  });
  for (const day of [date, dayBefore])
    client.setQueryData(nasrKeys.day(day), emptyDay(day));
  const cachedCount = (day: string) =>
    client.getQueryData<NasrDay>(nasrKeys.day(day))!.istighfar_count;
  // The Today page's Istighfar tap.
  const tap = (day: string, step: number) => {
    const save = nextIstighfarSave(client, day, step);
    if (save) void istighfar.mutate(save).catch(() => {});
  };
  // The Today page's guide tick: the opposite of what the day shows now.
  const tick = (day: string, id: string) => {
    const current = currentNasrDay(client, day)!;
    void writes
      .mutate({
        kind: "tick",
        data: { date: day, item_id: id, done: !current.adhkar_ticks.includes(id) },
      })
      .catch(() => {});
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  // Answer each write as the queue sends it.
  const answer = async (count: number, failure?: Error) => {
    for (let i = 0; i < count; i++) {
      await settle();
      replies.shift()!(failure);
    }
    await settle();
  };
  // The page's alerts.
  const outcomes = (mutationKey: readonly string[]) =>
    client.getMutationCache().findAll({ mutationKey }).map(writeOutcome);
  const shownError = (mutationKey: readonly string[]) =>
    mutationKey === dayWriteMutationKey
      ? dayWriteFailure(outcomes(mutationKey))
      : saveFailure(outcomes(mutationKey));
  const invalidated = (day: string) =>
    client.getQueryState(nasrKeys.day(day))?.isInvalidated ?? false;
  return {
    client,
    server,
    sent,
    tap,
    tick,
    answer,
    cachedCount,
    shownError,
    invalidated,
  };
}

describe("applyDayWrite", () => {
  it("keeps each prayer’s recitations independent across dates and Salah updates", () => {
    const store = new NasrStore(":memory:");
    const ids = prayers.flatMap(({ key }) => postPrayerItems(key).map(item => item.id));
    expect(new Set(ids).size).toBe(30);
    let day = store.day(date);
    for (const item_id of [...ids, "waking-praise", "sleep-dua"]) {
      const data = { date, item_id, done: true };
      day = applyDayWrite(day, { kind: "tick", data }, NASR_CONTENT);
      expect(store.setAdhkarItem(data)).toEqual(day);
    }
    expect(day.fajr).toBeNull();
    expect(day.daily_duas).toBe(false);
    expect(store.day(dayBefore).adhkar_ticks).toEqual([]);
    day = store.upsertDay({ date, fajr: "ontime", daily_duas: false });
    const data = { date, item_id: "after-fajr-tasbih", done: false };
    const updated = store.setAdhkarItem(data);
    expect(updated).toEqual(applyDayWrite(day, { kind: "tick", data }, NASR_CONTENT));
    expect(updated.fajr).toBe("ontime");
    expect(updated.adhkar_ticks).not.toContain(data.item_id);
    expect(updated.adhkar_ticks).toContain("after-asr-tasbih");
    expect(updated.adhkar_ticks).toHaveLength(31);
    store.close();
  });
  it("ticks night suras separately and preserves the others on older completed nights", () => {
    const store = new NasrStore(":memory:");
    store.db.prepare("INSERT INTO nasr_days (date, night_three_suras) VALUES (?, 1)").run(dayBefore);
    expect(store.day(dayBefore).adhkar_ticks).toEqual(nightSuraIds);
    for (const dayDate of [date, dayBefore]) {
      let day = store.day(dayDate);
      const tick = (item_id: string, done: boolean) => {
        const data = { date: dayDate, item_id, done };
        day = applyDayWrite(day, { kind: "tick", data }, NASR_CONTENT);
        expect(store.setAdhkarItem(data)).toEqual(day);
      };
      if (dayDate === date) {
        nightSuraIds.forEach((id, index) => {
          tick(id, true);
          expect(day.night_three_suras).toBe(index === 2);
        });
      }
      tick("night-sura-falaq", false);
      expect(day.night_three_suras).toBe(false);
      expect(day.adhkar_ticks).toEqual(["night-sura-ikhlas", "night-sura-nas"]);
      tick("night-sura-falaq", true);
      expect(day.night_three_suras).toBe(true);
    }
    store.close();
  });
  it("matches what the server stores for each write", () => {
    const store = new NasrStore(":memory:");
    const morning = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    const evening = adhkarItemIds(NASR_CONTENT, "evening_adhkar");
    const [sihr] = optionalItemIds(NASR_CONTENT, "ruqyah");
    const writes: DayWrite[] = [
      { kind: "update", data: { date, fajr: "ontime", night_baqarah: true } },
      { kind: "tick", data: { date, item_id: morning[0]!, done: true } },
      ...morning.slice(1).map(
        (id): DayWrite => ({ kind: "tick", data: { date, item_id: id, done: true } }),
      ),
      { kind: "update", data: { date, evening_adhkar: true } },
      { kind: "tick", data: { date, item_id: evening[0]!, done: false } },
      { kind: "tick", data: { date, item_id: sihr!, done: true } },
      { kind: "update", data: { date, ruqyah: true } },
      { kind: "update", data: { date, ruqyah: false, fajr: null } },
      { kind: "update", data: { date, morning_adhkar: false } },
    ];
    let day = store.day(date);
    for (const write of writes) {
      day = applyDayWrite(day, write, NASR_CONTENT);
      const stored =
        write.kind === "tick"
          ? store.setAdhkarItem(write.data)
          : store.upsertDay(write.data);
      expect(day).toEqual(stored);
    }
  });
});

describe("applyDayWrite with changed duas", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("matches the server on a day done before a dua joined its list", () => {
    const store = new NasrStore(":memory:");
    // After both shipped daily duas had joined their list.
    const date = "2026-12-24";
    store.upsertDay({ date, daily_duas: true });
    store.saveDua({
      item_key: "daily_duas",
      text: { ...NASR_CONTENT[0]!, title: "Travel" },
    });
    const content = store.content();
    const added = adhkarItemIds(content, "daily_duas").at(-1)!;
    let day = store.day(date);
    expect(day.adhkar_ticks).not.toContain(added);
    for (const [item_id, done] of [
      [added, true],
      ["dua-tahlil", false],
      ["dua-tahlil", true],
      [added, false],
    ] as const) {
      const data = { date, item_id, done };
      day = applyDayWrite(day, { kind: "tick", data }, content);
      expect(day).toEqual(store.setAdhkarItem(data));
      expect(day.daily_duas).toBe(item_id === added || done);
    }
  });
});

describe("Nasr day writes", () => {
  it("show and build on unsaved ticks when a refetch lands mid-run", async () => {
    const { client, sent, tick, answer } = setup();
    const [first, second] = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    tick(date, first!);
    tick(date, second!);
    await answer(1);
    // A refetch lands with only the first tick stored.
    client.setQueryData(nasrKeys.day(date), {
      ...emptyDay(date),
      adhkar_ticks: [first!],
    });
    expect(currentNasrDay(client, date)!.adhkar_ticks).toEqual([first, second]);

    // A second tap on the same item clears it, rather than ticking it again.
    tick(date, second!);
    await answer(2);
    expect(sent.map((write) => "kind" in write && write.data)).toEqual([
      { date, item_id: first, done: true },
      { date, item_id: second, done: true },
      { date, item_id: second, done: false },
    ]);
    expect(client.getQueryData<NasrDay>(nasrKeys.day(date))!.adhkar_ticks).toEqual([
      first,
    ]);
  });

  it("refetch once the day has no writes of either kind left", async () => {
    const { tap, tick, answer, invalidated } = setup();
    const [first] = adhkarItemIds(NASR_CONTENT, "evening_adhkar");
    tick(date, first!);
    tap(date, 1);
    await answer(1);
    // The tick has saved but the Istighfar save behind it has not.
    expect(invalidated(date)).toBe(false);
    await answer(1);
    expect(invalidated(date)).toBe(true);
  });

  it("keep a failed write's alert when a write queued behind it succeeds", async () => {
    const { tick, answer, shownError } = setup();
    const [first, second, third] = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    tick(date, first!);
    tick(date, second!);
    await answer(1, new Error("offline"));
    expect(shownError(dayWriteMutationKey)?.message).toBe("offline");
    // The write behind it was tapped before the failure and does not redo it.
    await answer(1);
    expect(shownError(dayWriteMutationKey)?.message).toBe("offline");

    // The next tap on the day clears it.
    tick(date, third!);
    expect(shownError(dayWriteMutationKey)).toBeNull();
    await answer(1);
    expect(shownError(dayWriteMutationKey)).toBeNull();
  });

  it("keep a failed write's alert after the run moves to another day", async () => {
    const { tick, answer, shownError } = setup();
    const [first, second] = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    tick(date, first!);
    tick(dayBefore, first!);
    await answer(1, new Error("offline"));
    expect(shownError(dayWriteMutationKey)?.message).toBe("offline");
    await answer(1);
    expect(shownError(dayWriteMutationKey)?.message).toBe("offline");

    tick(date, second!);
    await answer(1);
    expect(shownError(dayWriteMutationKey)).toBeNull();
  });
});

describe("liveNasrDays", () => {
  /** A summary whose day list is `days`, fetched at `updatedAt`. */
  function summarize(client: QueryClient, days: NasrDay[], updatedAt = 1) {
    client.setQueryData(nasrQuery.queryKey, { days } as never, { updatedAt });
  }

  it("keeps a left day's queued taps over a newer summary", async () => {
    const { client, tick, answer } = setup();
    const [first, second] = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    // Two taps on one day, then the page moves to another before they save.
    tick(dayBefore, first!);
    tick(dayBefore, second!);
    // Another day's save refetches the summary while these are still queued.
    summarize(client, [emptyDay(dayBefore), emptyDay(date)], Date.now() + 60_000);
    const left = () => liveNasrDays(client).find((day) => day.date === dayBefore)!;
    expect(left().adhkar_ticks).toEqual([first, second]);
    await answer(1);
    expect(left().adhkar_ticks).toEqual([first, second]);
  });

  it("keeps a left day's queued Istighfar taps over a newer summary", async () => {
    const { client, tap, answer } = setup();
    tap(dayBefore, 1);
    tap(dayBefore, 1);
    tap(dayBefore, 1);
    summarize(client, [emptyDay(dayBefore), emptyDay(date)], Date.now() + 60_000);
    const left = () => liveNasrDays(client).find((day) => day.date === dayBefore)!;
    expect(left().istighfar_count).toBe(3);
    await answer(1);
    expect(left().istighfar_count).toBe(3);
    // The cached day itself is left as the server sent it.
    expect(client.getQueryData<NasrDay>(nasrKeys.day(dayBefore))!.istighfar_count).toBe(1);
  });

  it("keeps a left day's saved taps until the summary refetches", async () => {
    const { client, tick, answer } = setup();
    const [first, second] = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    summarize(client, [emptyDay(dayBefore), emptyDay(date)]);
    tick(dayBefore, first!);
    tick(dayBefore, second!);
    await answer(2);
    expect(liveNasrDays(client).find((day) => day.date === dayBefore)!.adhkar_ticks).toEqual([
      first,
      second,
    ]);
  });

  it("prefers the summary over an older cached day", () => {
    const client = new QueryClient();
    client.setQueryData(nasrKeys.day(dayBefore), emptyDay(dayBefore), {
      updatedAt: 1,
    });
    summarize(client, [{ ...emptyDay(dayBefore), fajr: "ontime" }], 2);
    expect(liveNasrDays(client)).toEqual([{ ...emptyDay(dayBefore), fajr: "ontime" }]);
  });

  it("adds a day the summary does not have yet, in date order", () => {
    const client = new QueryClient();
    summarize(client, [emptyDay(dayBefore)]);
    client.setQueryData(nasrKeys.day(date), { ...emptyDay(date), isha: "qada" });
    expect(liveNasrDays(client).map((day) => [day.date, day.isha])).toEqual([
      [dayBefore, null],
      [date, "qada"],
    ]);
  });
});

describe("Istighfar saves", () => {
  it("build on the newest unsaved tap when a refetch lowers the cached day mid-run", async () => {
    const { client, sent, tap, answer, cachedCount } = setup();
    tap(date, 1);
    tap(date, 1);
    tap(date, 1);
    await answer(1);
    // The queue sends one save at a time.
    expect(sent).toEqual([
      { date, istighfar_count: 1 },
      { date, istighfar_count: 2 },
    ]);

    // Another save's refetch lands with only the first tap stored.
    client.setQueryData(nasrKeys.day(date), {
      ...emptyDay(date),
      istighfar_count: 1,
    });
    expect(pendingIstighfarCount(client, date)).toBe(3);

    tap(date, 1);
    await answer(3);
    expect(sent.map((save) => "istighfar_count" in save && save.istighfar_count)).toEqual([
      1, 2, 3, 4,
    ]);
    expect(pendingIstighfarCount(client, date)).toBeUndefined();
    expect(cachedCount(date)).toBe(4);
  });

  it("leave a day's newest saved count in its cache when the run moves to another day", async () => {
    const { client, tap, answer, cachedCount, invalidated } = setup();
    tap(date, 1);
    tap(date, 1);
    // The page moves to the day before and taps there before today's saves finish.
    tap(dayBefore, 1);
    await answer(2);

    expect(pendingIstighfarCount(client, date)).toBeUndefined();
    expect(pendingIstighfarCount(client, dayBefore)).toBe(1);
    expect(cachedCount(date)).toBe(2);
    expect(invalidated(date)).toBe(true);

    // Back on today, the next tap builds on 2, not on the count before the run.
    tap(date, 1);
    await answer(2);
    expect(cachedCount(date)).toBe(3);
    expect(cachedCount(dayBefore)).toBe(1);
  });

  it("keep a failed save's alert after the run moves to another day", async () => {
    const { tap, answer, shownError } = setup();
    tap(date, 1);
    tap(dayBefore, 1);
    await answer(1, new Error("offline"));
    expect(shownError(istighfarMutationKey)?.message).toBe("offline");

    // The other day's save succeeding does not clear today's failure.
    await answer(1);
    expect(shownError(istighfarMutationKey)?.message).toBe("offline");

    // A later save on today stores the full count again.
    tap(date, 1);
    await answer(1);
    expect(shownError(istighfarMutationKey)).toBeNull();
  });
});

describe("latestIstighfarCount", () => {
  it("takes the newest save for the day and ignores other days", () => {
    const saves = [
      { date, istighfar_count: 5 },
      { date: dayBefore, istighfar_count: 9 },
      undefined,
    ];
    expect(latestIstighfarCount(saves, date)).toBe(5);
    expect(latestIstighfarCount(saves, "2026-11-19")).toBeUndefined();
  });
});
