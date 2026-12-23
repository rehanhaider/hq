import { describe, expect, it } from "vitest";
import type { NasrDay } from "./schemas";
import {
  computeStreak,
  fajrOnTimeStreak,
  openDayStreak,
  practiceStreaks,
  prayerOnTimeStreak,
} from "./streaks";
import { emptyDay } from "./schemas";
import { NASR_CONTENT } from "./content";

function makeDay(
  date: string,
  fajr: NasrDay["fajr"] = null,
): NasrDay {
  return { ...emptyDay(date), fajr };
}

describe("computeStreak", () => {
  it("returns 0/0 for empty days", () => {
    expect(computeStreak([], () => true, "2025-01-10")).toEqual({
      current: 0,
      longest: 0,
    });
  });
  it("computes current streak ending today", () => {
    const days = [
      makeDay("2025-01-08"),
      makeDay("2025-01-09"),
      makeDay("2025-01-10"),
    ];
    const result = computeStreak(days, () => true, "2025-01-10");
    expect(result.current).toBe(3);
    expect(result.longest).toBe(3);
  });
  it("current streak includes yesterday but not today yet", () => {
    const days = [makeDay("2025-01-08"), makeDay("2025-01-09")];
    expect(computeStreak(days, () => true, "2025-01-10").current).toBe(2);
  });
  it("current streak is 0 when last match is older than yesterday", () => {
    const days = [makeDay("2025-01-06"), makeDay("2025-01-07")];
    const result = computeStreak(days, () => true, "2025-01-10");
    expect(result.current).toBe(0);
    expect(result.longest).toBe(2);
  });
  it("handles gaps in streak", () => {
    const days = [
      makeDay("2025-01-01"),
      makeDay("2025-01-02"),
      makeDay("2025-01-04"),
      makeDay("2025-01-05"),
      makeDay("2025-01-06"),
    ];
    const result = computeStreak(days, () => true, "2025-01-06");
    expect(result.current).toBe(3);
    expect(result.longest).toBe(3);
  });
  it("filters with predicate", () => {
    const days = [
      makeDay("2025-01-08", "ontime"),
      makeDay("2025-01-09", "missed"),
      makeDay("2025-01-10", "ontime"),
    ];
    const result = computeStreak(days, (d) => d.fajr === "ontime", "2025-01-10");
    expect(result.current).toBe(1);
    expect(result.longest).toBe(1);
  });
});

describe("fajrOnTimeStreak", () => {
  it("tracks on-time fajr specifically", () => {
    const days = [
      makeDay("2025-01-07", "ontime"),
      makeDay("2025-01-08", "ontime"),
      makeDay("2025-01-09", "qada"),
      makeDay("2025-01-10", "ontime"),
    ];
    const result = fajrOnTimeStreak(days, "2025-01-10");
    expect(result.current).toBe(1);
    expect(result.longest).toBe(2);
  });
  it("qada does not count for on-time streak", () => {
    const days = [makeDay("2025-01-09", "qada"), makeDay("2025-01-10", "qada")];
    expect(fajrOnTimeStreak(days, "2025-01-10").current).toBe(0);
  });
  it("keeps the streak when today is logged before Fajr", () => {
    const days = [
      makeDay("2025-01-08", "ontime"),
      makeDay("2025-01-09", "ontime"),
      { ...makeDay("2025-01-10"), istighfar_count: 33 },
    ];
    expect(fajrOnTimeStreak(days, "2025-01-10")).toEqual({
      current: 2,
      longest: 2,
    });
  });
});

describe("openDayStreak", () => {
  const today = "2025-01-10";
  const onTime = (day: NasrDay) => day.fajr === "ontime";
  const run = [makeDay("2025-01-08", "ontime"), makeDay("2025-01-09", "ontime")];

  it("keeps yesterday's streak while today is undone", () => {
    expect(openDayStreak([...run, makeDay(today)], today, onTime)).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it("extends the streak once today is done", () => {
    const days = [...run, makeDay(today, "ontime")];
    expect(openDayStreak(days, today, onTime)).toEqual({ current: 3, longest: 3 });
  });

  it("breaks the streak across a missing day", () => {
    const days = [...run, makeDay("2025-01-11", "ontime")];
    expect(openDayStreak(days, "2025-01-11", onTime)).toEqual({
      current: 1,
      longest: 2,
    });
  });
});

describe("prayerOnTimeStreak", () => {
  const today = "2025-01-10";
  const run = [makeDay("2025-01-08", "ontime"), makeDay("2025-01-09", "ontime")];

  it("keeps yesterday's streak while today's prayer is unlogged", () => {
    expect(prayerOnTimeStreak([...run, makeDay(today)], "fajr", today)).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it("extends the streak when today's prayer is on time", () => {
    const days = [...run, makeDay(today, "ontime")];
    expect(prayerOnTimeStreak(days, "fajr", today)).toEqual({
      current: 3,
      longest: 3,
    });
  });

  it.each(["qada", "missed"] as const)(
    "breaks the streak when today's prayer is logged %s",
    (status) => {
      const days = [...run, makeDay(today, status)];
      expect(prayerOnTimeStreak(days, "fajr", today)).toEqual({
        current: 0,
        longest: 2,
      });
    },
  );
});

describe("practiceStreaks", () => {
  const adhkarDay = (
    date: string,
    values: Partial<Pick<NasrDay, "morning_adhkar" | "evening_adhkar" | "adhkar_ticks">>,
  ): NasrDay => ({ ...emptyDay(date), ...values });

  it("counts a set only on the days it was fully ticked", () => {
    const days = [
      adhkarDay("2025-01-08", { morning_adhkar: true }),
      adhkarDay("2025-01-09", { morning_adhkar: true, evening_adhkar: true }),
      // Some evening items ticked, not all, so the set is not complete.
      adhkarDay("2025-01-10", {
        morning_adhkar: true,
        adhkar_ticks: ["evening_adhkar-2", "evening_adhkar-3"],
      }),
    ];
    const streaks = practiceStreaks(days, "2025-01-10", NASR_CONTENT);
    expect(streaks.morning_adhkar).toEqual({ current: 3, longest: 3 });
    // The 10th is today and still open, so the 9th's streak stands.
    expect(streaks.evening_adhkar).toEqual({ current: 1, longest: 1 });
    // Once the 10th is over and unfinished, it breaks the streak.
    expect(practiceStreaks(days, "2025-01-11", NASR_CONTENT).evening_adhkar).toEqual({
      current: 0,
      longest: 1,
    });
  });
  it("keeps the best streak when a missed day resets the current one", () => {
    const days = [
      adhkarDay("2025-01-03", { evening_adhkar: true }),
      adhkarDay("2025-01-04", { evening_adhkar: true }),
      adhkarDay("2025-01-05", { evening_adhkar: true }),
      adhkarDay("2025-01-06", {}),
      adhkarDay("2025-01-07", { evening_adhkar: true }),
    ];
    expect(practiceStreaks(days, "2025-01-07", NASR_CONTENT).evening_adhkar).toEqual({
      current: 1,
      longest: 3,
    });
    // Nothing on the 8th, so on the 9th the current streak is gone.
    expect(practiceStreaks(days, "2025-01-09", NASR_CONTENT).evening_adhkar).toEqual({
      current: 0,
      longest: 3,
    });
  });
  it("follows the daily duas in the content it is given", () => {
    const added = { ...NASR_CONTENT[0]!, id: "dua-new", item_key: "daily_duas" as const };
    const content = [
      ...NASR_CONTENT.filter((item) => item.id !== "dua-tahlil"),
      added,
    ];
    const days = [adhkarDay("2025-01-10", { adhkar_ticks: ["dua-new"] })];
    expect(practiceStreaks(days, "2025-01-10", content).duas).toEqual({
      "dua-istighfar": { current: 0, longest: 0 },
      "dua-new": { current: 1, longest: 1 },
    });
  });
  it("gives each daily dua its own streak from its own tick", () => {
    const days = [
      adhkarDay("2025-01-09", { adhkar_ticks: ["dua-istighfar"] }),
      adhkarDay("2025-01-10", { adhkar_ticks: ["dua-istighfar", "dua-tahlil"] }),
    ];
    const streaks = practiceStreaks(days, "2025-01-10", NASR_CONTENT);
    expect(streaks.duas).toEqual({
      "dua-istighfar": { current: 2, longest: 2 },
      "dua-tahlil": { current: 1, longest: 1 },
    });
    expect(practiceStreaks([], "2025-01-10", NASR_CONTENT).duas).toEqual({
      "dua-istighfar": { current: 0, longest: 0 },
      "dua-tahlil": { current: 0, longest: 0 },
    });
  });
});
