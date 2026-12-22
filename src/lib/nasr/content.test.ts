import { describe, expect, it } from "vitest";
import {
  NASR_CONTENT,
  NASR_GUIDES,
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
  it("keeps Ayat al-Kursi at one repetition in morning and evening", () => {
    const items = NASR_CONTENT.filter(
      (item) =>
        ["morning_adhkar", "evening_adhkar"].includes(item.item_key) &&
        item.title.startsWith("Ayat al-Kursi"),
    );
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.repetitions === "Once")).toBe(true);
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
