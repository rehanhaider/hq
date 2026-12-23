import { describe, expect, it } from "vitest";
import {
  NASR_CONTENT,
  NASR_GUIDES,
  afterPrayerDuas,
  beforeSleepDuas,
  wakingDuas,
  adhkarItemIds,
  optionalItemIds,
} from "./content";
import { nasrContentSchema } from "./schemas";

describe("nasr content reference", () => {
  it("contains valid, uniquely keyed content rows", () => {
    const ids = NASR_CONTENT.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of NASR_CONTENT)
      expect(nasrContentSchema.parse(item)).toEqual(item);
  });
  it("gives every supported guide at least one referenced item", () => {
    for (const itemKey of Object.keys(NASR_GUIDES)) {
      const items = NASR_CONTENT.filter((item) => item.item_key === itemKey);
      expect(items.length, itemKey).toBeGreaterThan(0);
      expect(items.every((item) => item.reference.length > 0)).toBe(true);
      expect(
        items.every((item) =>
          item.grade === null
            ? item.optional === true
            : ["sahih", "hasan", "mawquf"].includes(item.grade),
        ),
      ).toBe(true);
    }
  });
  it("shares seven recitations and changes the opening and the requests for day and night", () => {
    const morning = NASR_CONTENT.filter(item => item.item_key === "morning_adhkar");
    const evening = NASR_CONTENT.filter(item => item.item_key === "evening_adhkar");
    expect(NASR_GUIDES.morning_adhkar.window).toContain("After Fajr");
    expect(NASR_GUIDES.evening_adhkar.window).toContain("After Maghrib");
    for (const items of [morning, evening]) {
      expect(items).toHaveLength(8);
      expect(items.slice(0, 4).every(item => item.repetitions === "Three times")).toBe(true);
      expect(items[7]).toMatchObject({
        transliteration: "SubhanAllahi wa bihamdihi, SubhanAllahil-Azim.",
        repetitions: "100 times · personal target",
        reference: expect.stringContaining("7563"),
        note: expect.stringContaining("2692"),
      });
    }
    expect(morning.filter((item, i) => item.arabic === evening[i]?.arabic)).toHaveLength(7);
    expect(morning[6]?.transliteration).toMatch(/^Asbahna.*hadhal-yawmi.*hadhal-yawmi/);
    expect(evening[6]?.transliteration).toMatch(/^Amsayna.*hadhihil-laylati.*hadhihil-laylati/);
  });
  it("distinguishes the bedtime target from post-prayer recitation", () => {
    expect(NASR_CONTENT.find(item => item.id === "night-kursi")).toMatchObject({
      repetitions: "Three times · personal target",
      reference: expect.stringContaining("2311"),
    });
    expect(afterPrayerDuas.at(-1)?.repetitions).toBe("No set count");
    for (const praise of [afterPrayerDuas.slice(2, 5), beforeSleepDuas.slice(0, 3)]) {
      expect(praise.map(item => item.repetitions)).toEqual(["33 times", "33 times", "34 times"]);
    }
    expect(wakingDuas[0]?.reference).toContain("6324");
  });
  it("keeps all three night practices visible", () => {
    const night = NASR_CONTENT.filter((item) => item.item_key === "night_ayat");
    expect(night.some((item) => item.id === "night-kursi")).toBe(true);
    expect(night.some((item) => item.id === "night-baqarah")).toBe(true);
    expect(night.filter((item) => item.id.startsWith("night-sura-"))).toHaveLength(
      3,
    );
  });
  it("keeps the sihr passages optional and out of self-ruqyah's set", () => {
    expect(adhkarItemIds(NASR_CONTENT, "ruqyah")).toHaveLength(8);
    expect(optionalItemIds(NASR_CONTENT, "ruqyah")).toEqual([
      "ruqyah-sihr-araf",
      "ruqyah-sihr-yunus",
      "ruqyah-sihr-taha",
    ]);
    for (const key of ["morning_adhkar", "evening_adhkar", "daily_duas"] as const)
      expect(optionalItemIds(NASR_CONTENT, key)).toEqual([]);
    expect(NASR_GUIDES.ruqyah.optional).toBeDefined();
  });
  it("lists the dua read before work after the refuge from calamity", () => {
    expect(adhkarItemIds(NASR_CONTENT, "daily_duas")).toEqual(["dua-calamity", "dua-work"]);
    const dua = NASR_CONTENT.find((item) => item.id === "dua-work")!;
    expect(dua.reference).toBe("Abu Hurayra — Abu Dawud 1544.");
    expect(dua.grade).toBe("sahih");
    expect(dua.repetitions).toBe("Once");
    expect(dua.note).toContain("before going to work");
    // Shipped on the 12th, so days up to then were complete without it.
    expect(dua.since).toBe("2026-12-13");
  });
  it("holds every verse of each sihr passage", () => {
    const verses = (id: string) =>
      NASR_CONTENT.find((item) => item.id === id)?.arabic?.split(" ۝ ").length;
    expect(verses("ruqyah-sihr-araf")).toBe(6);
    expect(verses("ruqyah-sihr-yunus")).toBe(4);
    expect(verses("ruqyah-sihr-taha")).toBe(5);
  });
});
