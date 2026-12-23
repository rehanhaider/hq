import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  NASR_CONTENT,
  adhkarItemIds,
  getToday,
  optionalItemIds,
  type DuaKey,
  type DuaText,
} from "../lib/nasr";
import { NasrStore } from "./nasr";

let store: NasrStore;
afterEach(() => store?.close());

describe("nasr store", () => {
  it("leaves untouched fields alone and can clear a prayer", () => {
    store = new NasrStore(":memory:");
    store.upsertDay({ date: "2026-01-01", fajr: "ontime", ruqyah: true });
    const merged = store.upsertDay({ date: "2026-01-01", dhuhr: "qada" });
    expect(merged.fajr).toBe("ontime");
    expect(merged.dhuhr).toBe("qada");
    expect(merged.ruqyah).toBe(true);
    const cleared = store.upsertDay({ date: "2026-01-01", fajr: null });
    expect(cleared.fajr).toBeNull();
  });
  it("ticks one morning item without completing either practice", () => {
    store = new NasrStore(":memory:");
    const id = adhkarItemIds(NASR_CONTENT, "morning_adhkar")[0]!;
    const day = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: id,
      done: true,
    });
    expect(day.adhkar_ticks).toEqual([id]);
    expect(day.morning_adhkar).toBe(false);
    expect(day.evening_adhkar).toBe(false);
  });
  it("completes morning adhkar and preserves the other ticks when unticking", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    expect(ids).toHaveLength(8);
    for (const id of ids) {
      store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: true });
    }
    expect(store.day("2026-01-01").morning_adhkar).toBe(true);
    expect(store.day("2026-01-01").adhkar_ticks).toEqual(ids);
    const day = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: ids[0]!,
      done: false,
    });
    expect(day.adhkar_ticks).toEqual(ids.slice(1));
    expect(day.morning_adhkar).toBe(false);
  });
  it("ticks all morning items from the row and clears partial progress", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    const complete = store.upsertDay({
      date: "2026-01-01",
      morning_adhkar: true,
    });
    expect(complete.adhkar_ticks).toEqual(ids);
    expect(complete.morning_adhkar).toBe(true);
    expect(complete.evening_adhkar).toBe(false);
    for (const id of ids.slice(3)) {
      store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: false });
    }
    expect(store.day("2026-01-01").adhkar_ticks).toEqual(ids.slice(0, 3));
    const cleared = store.upsertDay({
      date: "2026-01-01",
      morning_adhkar: false,
    });
    expect(cleared.adhkar_ticks).toEqual([]);
    expect(cleared.morning_adhkar).toBe(false);
  });
  it("preserves partial morning ticks when logging a prayer", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT, "morning_adhkar").slice(0, 3);
    for (const id of ids) {
      store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: true });
    }
    const day = store.upsertDay({ date: "2026-01-01", fajr: "ontime" });
    expect(day.fajr).toBe("ontime");
    expect(day.adhkar_ticks).toEqual(ids);
    expect(day.morning_adhkar).toBe(false);
  });
  it("adds the daily duas column to a database written before it", () => {
    const path = join(mkdtempSync(join(tmpdir(), "nasr-")), "nasr.sqlite");
    store = new NasrStore(path);
    store.upsertDay({ date: "2026-12-14", ruqyah: true });
    store.db.exec("ALTER TABLE nasr_days DROP COLUMN daily_duas");
    store.close();
    store = new NasrStore(path);
    expect(store.day("2026-12-14").ruqyah).toBe(true);
    const ids = adhkarItemIds(NASR_CONTENT, "daily_duas");
    expect(ids).toHaveLength(2);
    const [first, second] = ids;
    const partial = store.setAdhkarItem({
      date: "2026-12-14",
      item_id: first!,
      done: true,
    });
    expect(partial.daily_duas).toBe(false);
    const day = store.setAdhkarItem({
      date: "2026-12-14",
      item_id: second!,
      done: true,
    });
    expect(day.daily_duas).toBe(true);
  });
  it("does not read a dua added to the guide later as done on a completed day", () => {
    store = new NasrStore(":memory:");
    const [first, second] = adhkarItemIds(NASR_CONTENT, "daily_duas");
    // The day as it was saved while the guide held only the first dua.
    store.db
      .prepare("INSERT INTO nasr_days (date, daily_duas) VALUES (?, 1)")
      .run("2026-01-01");
    store.db
      .prepare(
        "INSERT INTO nasr_adhkar_ticks (date, practice, item_id) VALUES (?, ?, ?)",
      )
      .run("2026-01-01", "daily_duas", first!);
    expect(store.day("2026-01-01").daily_duas).toBe(true);
    expect(store.day("2026-01-01").adhkar_ticks).toEqual([first]);
    expect(store.days()[0]!.adhkar_ticks).toEqual([first]);
    const logged = store.upsertDay({ date: "2026-01-01", fajr: "ontime" });
    expect(logged.daily_duas).toBe(true);
    expect(logged.adhkar_ticks).toEqual([first]);
    const ticked = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: second!,
      done: true,
    });
    expect(ticked.daily_duas).toBe(true);
    expect(ticked.adhkar_ticks).toEqual([first, second]);
  });
  it("expands a legacy completed day and can untick one item", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT.filter(item => !item.since), "morning_adhkar");
    store.db
      .prepare("INSERT INTO nasr_days (date, morning_adhkar) VALUES (?, 1)")
      .run("2026-01-01");
    expect(
      store.db.prepare("SELECT COUNT(*) AS count FROM nasr_adhkar_ticks").get()
        ?.count,
    ).toBe(0);
    expect(store.day("2026-01-01").adhkar_ticks).toEqual(ids);
    const day = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: ids[0]!,
      done: false,
    });
    expect(day.adhkar_ticks).toEqual(ids.slice(1));
    expect(day.morning_adhkar).toBe(false);
  });
  it("completes all evening items without completing morning adhkar", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT, "evening_adhkar");
    expect(ids).toHaveLength(8);
    for (const id of ids) {
      store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: true });
    }
    const day = store.day("2026-01-01");
    expect(day.adhkar_ticks).toEqual(ids);
    expect(day.evening_adhkar).toBe(true);
    expect(day.morning_adhkar).toBe(false);
  });
  it("rejects unknown and non-adhkar items before writing anything", () => {
    store = new NasrStore(":memory:");
    for (const id of ["nope", "night-kursi"]) {
      expect(() =>
        store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: true }),
      ).toThrow(`Unknown adhkar item: ${id}`);
      expect(
        store.db.prepare("SELECT COUNT(*) AS count FROM nasr_adhkar_ticks").get()
          ?.count,
      ).toBe(0);
      expect(store.days()).toEqual([]);
    }
  });
  it("ticks self-ruqyah items one at a time like the adhkar", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT, "ruqyah");
    const first = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: ids[0]!,
      done: true,
    });
    expect(first.adhkar_ticks).toEqual([ids[0]]);
    expect(first.ruqyah).toBe(false);
    for (const id of ids.slice(1)) {
      store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: true });
    }
    expect(store.day("2026-01-01").ruqyah).toBe(true);
    const unticked = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: ids[0]!,
      done: false,
    });
    expect(unticked.ruqyah).toBe(false);
    expect(unticked.adhkar_ticks).toEqual(ids.slice(1));
    expect(
      store.upsertDay({ date: "2026-01-02", ruqyah: true }).adhkar_ticks,
    ).toEqual(ids);
  });
  it("ticks the optional sihr passages without touching self-ruqyah's completion", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT, "ruqyah");
    const optional = optionalItemIds(NASR_CONTENT, "ruqyah");
    const first = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: optional[0]!,
      done: true,
    });
    expect(first.adhkar_ticks).toEqual([optional[0]]);
    expect(first.ruqyah).toBe(false);
    for (const id of ids)
      store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: true });
    expect(store.day("2026-01-01").ruqyah).toBe(true);
    const unticked = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: optional[0]!,
      done: false,
    });
    expect(unticked.ruqyah).toBe(true);
    expect(unticked.adhkar_ticks).toEqual(ids);
  });
  it("keeps optional ticks when self-ruqyah is marked from its row", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT, "ruqyah");
    const optional = optionalItemIds(NASR_CONTENT, "ruqyah");
    store.setAdhkarItem({ date: "2026-01-01", item_id: optional[1]!, done: true });
    expect(
      store.upsertDay({ date: "2026-01-01", ruqyah: true }).adhkar_ticks,
    ).toEqual([...ids, optional[1]]);
    expect(
      store.upsertDay({ date: "2026-01-01", ruqyah: false }).adhkar_ticks,
    ).toEqual([optional[1]]);
  });
  it("does not read optional items as done on a legacy completed day", () => {
    store = new NasrStore(":memory:");
    store.db
      .prepare("INSERT INTO nasr_days (date, ruqyah) VALUES (?, 1)")
      .run("2026-01-01");
    expect(store.day("2026-01-01").adhkar_ticks).toEqual(
      adhkarItemIds(NASR_CONTENT, "ruqyah"),
    );
  });
  it("returns each date's ticks in morning then evening guide order", () => {
    store = new NasrStore(":memory:");
    const morning = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    const evening = adhkarItemIds(NASR_CONTENT, "evening_adhkar");
    store.setAdhkarItem({
      date: "2026-01-01",
      item_id: evening[0]!,
      done: true,
    });
    for (const id of [morning[2]!, morning[0]!]) {
      store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: true });
    }
    store.setAdhkarItem({
      date: "2026-01-02",
      item_id: evening[1]!,
      done: true,
    });
    expect(store.days().map((day) => [day.date, day.adhkar_ticks])).toEqual([
      ["2026-01-01", [morning[0], morning[2], evening[0]]],
      ["2026-01-02", [evening[1]]],
    ]);
  });
  it("counts and deletes adhkar ticks on reset", () => {
    store = new NasrStore(":memory:");
    const ids = [
      ...adhkarItemIds(NASR_CONTENT, "morning_adhkar").slice(0, 2),
      adhkarItemIds(NASR_CONTENT, "evening_adhkar")[0]!,
    ];
    for (const id of ids) {
      store.setAdhkarItem({ date: "2026-01-01", item_id: id, done: true });
    }
    const reset = store.reset();
    expect(reset.deleted.nasr_adhkar_ticks).toBe(3);
    expect(
      store.db.prepare("SELECT COUNT(*) AS count FROM nasr_adhkar_ticks").get()
        ?.count,
    ).toBe(0);
    expect(store.day("2026-01-01").adhkar_ticks).toEqual([]);
  });
  it("keeps the CSV header and output unchanged by partial ticks", () => {
    store = new NasrStore(":memory:");
    store.upsertDay({ date: "2026-01-01", fajr: "ontime" });
    const before = store.exportCsv();
    store.setAdhkarItem({
      date: "2026-01-01",
      item_id: adhkarItemIds(NASR_CONTENT, "morning_adhkar")[0]!,
      done: true,
    });
    expect(store.exportCsv().split("\n")[0]).toBe(
      "date,fajr,dhuhr,asr,maghrib,isha,morning_adhkar,evening_adhkar,night_ayat_kursi,night_baqarah,night_three_suras,ruqyah,daily_duas,istighfar_count,note",
    );
    expect(store.exportCsv()).toBe(before);
  });
  it("reads stored ticks without a day row and ignores removed guide ids", () => {
    store = new NasrStore(":memory:");
    const id = adhkarItemIds(NASR_CONTENT, "morning_adhkar")[0]!;
    const insert = store.db.prepare(
      "INSERT INTO nasr_adhkar_ticks (date, practice, item_id) VALUES (?, ?, ?)",
    );
    insert.run("2026-01-01", "morning_adhkar", "removed-item");
    insert.run("2026-01-01", "morning_adhkar", id);
    expect(store.day("2026-01-01").adhkar_ticks).toEqual([id]);
    store.upsertDay({ date: "2026-01-01", fajr: "ontime" });
    expect(store.days()[0]!.adhkar_ticks).toEqual([id]);
  });
  it("rolls back a row update if writing its ticks fails", () => {
    store = new NasrStore(":memory:");
    const id = adhkarItemIds(NASR_CONTENT, "morning_adhkar")[0]!;
    const existing = store.setAdhkarItem({
      date: "2026-01-01",
      item_id: id,
      done: true,
    });
    store.db.exec(`
      CREATE TRIGGER reject_ticks BEFORE INSERT ON nasr_adhkar_ticks
      BEGIN SELECT RAISE(ABORT, 'tick write failed'); END;
    `);
    expect(() =>
      store.upsertDay({ date: "2026-01-01", morning_adhkar: true }),
    ).toThrow("tick write failed");
    expect(store.day("2026-01-01")).toEqual(existing);
  });
  it("rolls back item ticks if writing the day fails", () => {
    store = new NasrStore(":memory:");
    const ids = adhkarItemIds(NASR_CONTENT, "morning_adhkar");
    const existing = store.upsertDay({
      date: "2026-01-01",
      morning_adhkar: true,
    });
    store.db.exec(`
      CREATE TRIGGER reject_day BEFORE UPDATE ON nasr_days
      BEGIN SELECT RAISE(ABORT, 'day write failed'); END;
    `);
    expect(() =>
      store.setAdhkarItem({
        date: "2026-01-01",
        item_id: ids[0]!,
        done: false,
      }),
    ).toThrow("day write failed");
    expect(store.day("2026-01-01")).toEqual(existing);
  });
});

describe("nasr duas", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const text = (title: string): DuaText => ({
    title,
    arabic: null,
    transliteration: null,
    meaning: null,
    repetitions: "Once",
    reference: "",
    grade: null,
    note: null,
  });
  const ids = (key: DuaKey) => adhkarItemIds(store.content(), key);
  const tick = (date: string, item_id: string, done = true) =>
    store.setAdhkarItem({ date, item_id, done });
  /** Adds a dua to a list and returns its id. */
  const add = (item_key: DuaKey, title: string) => {
    store.saveDua({ item_key, text: text(title) });
    return ids(item_key).at(-1)!;
  };
  /** After both shipped daily duas had joined their list. */
  const past = "2026-12-24";

  it("serves the shipped guides until a list is changed", () => {
    store = new NasrStore(":memory:");
    expect(store.content()).toBe(NASR_CONTENT);
  });
  it("adds a dua to the end of its list and keeps it after a reopen", () => {
    const path = join(mkdtempSync(join(tmpdir(), "nasr-")), "nasr.sqlite");
    store = new NasrStore(path);
    const id = add("daily_duas", "Travel");
    store.close();
    store = new NasrStore(path);
    expect(ids("daily_duas")).toEqual(["dua-istighfar", "dua-tahlil", id]);
    expect(store.content().find((item) => item.id === id)).toMatchObject({
      title: "Travel",
      item_key: "daily_duas",
    });
    expect(ids("morning_adhkar")).toEqual(
      adhkarItemIds(NASR_CONTENT, "morning_adhkar"),
    );
  });
  it("edits a shipped dua in place, and drops the edit when it is put back", () => {
    store = new NasrStore(":memory:");
    const shipped = NASR_CONTENT.find((item) => item.id === "dua-istighfar")!;
    store.saveDua({
      id: "dua-istighfar",
      item_key: "daily_duas",
      text: text("My title"),
    });
    expect(ids("daily_duas")).toEqual(["dua-istighfar", "dua-tahlil"]);
    expect(store.duas().find((dua) => dua.id === "dua-istighfar")?.title).toBe(
      "My title",
    );
    store.saveDua({ id: "dua-istighfar", item_key: "daily_duas", text: shipped });
    expect(
      store.db
        .prepare("SELECT text FROM nasr_duas WHERE id = 'dua-istighfar'")
        .get()?.text,
    ).toBeNull();
    expect(store.duas().find((dua) => dua.id === "dua-istighfar")).toEqual(
      shipped,
    );
  });
  it("reorders a list, and refuses an order for a list that has changed", () => {
    store = new NasrStore(":memory:");
    store.reorderDuas({
      item_key: "daily_duas",
      ids: ["dua-tahlil", "dua-istighfar"],
    });
    expect(ids("daily_duas")).toEqual(["dua-tahlil", "dua-istighfar"]);
    add("daily_duas", "Travel");
    for (const stale of [
      ["dua-istighfar", "dua-tahlil"],
      ["dua-istighfar", "dua-tahlil", "dua-tahlil"],
    ])
      expect(() =>
        store.reorderDuas({ item_key: "daily_duas", ids: stale }),
      ).toThrow("changed since");
    expect(ids("daily_duas").slice(0, 2)).toEqual(["dua-tahlil", "dua-istighfar"]);
  });
  it("moves a dua to another list with its ticks", () => {
    store = new NasrStore(":memory:");
    store.upsertDay({ date: past, daily_duas: true });
    const tahlil = store.duas().find((dua) => dua.id === "dua-tahlil")!;
    store.saveDua({ id: "dua-tahlil", item_key: "morning_adhkar", text: tahlil });
    expect(ids("daily_duas")).toEqual(["dua-istighfar"]);
    expect(ids("morning_adhkar").at(-1)).toBe("dua-tahlil");
    expect(store.day(past).daily_duas).toBe(true);
    expect(store.day(past).adhkar_ticks).toEqual(["dua-tahlil", "dua-istighfar"]);
    // Its tick was logged under the old list and can still be changed.
    const morning = store.upsertDay({ date: past, morning_adhkar: true });
    expect(morning.adhkar_ticks).toEqual([
      ...ids("morning_adhkar"),
      "dua-istighfar",
    ]);
    expect(tick(past, "dua-tahlil", false).adhkar_ticks).not.toContain("dua-tahlil");
  });
  it("removes a dua without touching the days it was logged on", () => {
    store = new NasrStore(":memory:");
    store.upsertDay({ date: past, daily_duas: true });
    store.removeDua("dua-tahlil");
    expect(ids("daily_duas")).toEqual(["dua-istighfar"]);
    expect(store.day(past).daily_duas).toBe(true);
    expect(
      store.db
        .prepare("SELECT COUNT(*) AS count FROM nasr_adhkar_ticks")
        .get()?.count,
    ).toBe(2);
    expect(() => tick(past, "dua-tahlil")).toThrow("Unknown adhkar item");
    expect(() => store.removeDua("dua-tahlil")).toThrow("no longer in your lists");
  });
  it("keeps at least one dua in a list", () => {
    store = new NasrStore(":memory:");
    store.removeDua("dua-tahlil");
    expect(() => store.removeDua("dua-istighfar")).toThrow("at least one dua");
    expect(() =>
      store.saveDua({
        id: "dua-istighfar",
        item_key: "evening_adhkar",
        text: text("Moved"),
      }),
    ).toThrow("at least one dua");
    expect(ids("daily_duas")).toEqual(["dua-istighfar"]);
  });
  it("changes only the duas Settings lists", () => {
    store = new NasrStore(":memory:");
    for (const id of ["night-kursi", "ruqyah-fatiha", "istighfar-short"])
      expect(() => store.removeDua(id)).toThrow("no longer in your lists");
    expect(store.content()).toBe(NASR_CONTENT);
  });
  it("does not read a new dua as done on earlier completed days", () => {
    store = new NasrStore(":memory:");
    store.upsertDay({ date: past, daily_duas: true });
    // A day from before item ticks existed: its row alone says it was done.
    store.db
      .prepare("INSERT INTO nasr_days (date, morning_adhkar) VALUES (?, 1)")
      .run("2025-01-01");
    const morning = add("morning_adhkar", "Morning");
    const daily = add("daily_duas", "Travel");
    // Even once every dua the day was completed with has gone.
    store.removeDua("dua-istighfar");
    store.removeDua("dua-tahlil");
    expect(store.day(past).daily_duas).toBe(true);
    expect(store.day(past).adhkar_ticks).toEqual([]);
    expect(store.day("2025-01-01").adhkar_ticks).toEqual(
      adhkarItemIds(NASR_CONTENT.filter(item => !item.since), "morning_adhkar"),
    );
    expect(store.day("2025-01-01").adhkar_ticks).not.toContain(morning);
    // Ticking it there adds the tick and leaves the day done.
    const ticked = tick(past, daily);
    expect(ticked.adhkar_ticks).toEqual([daily]);
    expect(ticked.daily_duas).toBe(true);
    const legacy = tick("2025-01-01", morning);
    expect(legacy.morning_adhkar).toBe(true);
    expect(legacy.adhkar_ticks).toEqual([...adhkarItemIds(NASR_CONTENT.filter(item => !item.since), "morning_adhkar"), morning]);
  });
  it("keeps an earlier completed day done through a tick and its undo", () => {
    store = new NasrStore(":memory:");
    store.upsertDay({ date: past, daily_duas: true });
    const added = add("daily_duas", "Travel");
    for (const id of [added, "dua-tahlil"]) {
      const start = store.day(past).adhkar_ticks.includes(id);
      tick(past, id, !start);
      expect(tick(past, id, start).daily_duas).toBe(true);
    }
    // One of the duas that day did hold still counts.
    expect(tick(past, "dua-tahlil", false).daily_duas).toBe(false);
    // An earlier day logged for the first time needs only those too.
    tick("2026-12-25", "dua-tahlil");
    expect(tick("2026-12-25", "dua-istighfar").daily_duas).toBe(true);
    // Once none of them are listed, ticks never undo the day.
    tick(past, "dua-tahlil");
    store.removeDua("dua-istighfar");
    store.removeDua("dua-tahlil");
    tick(past, added);
    expect(tick(past, added, false).daily_duas).toBe(true);
  });
  it("keeps a day completed before the new morning duas were added done", () => {
    store = new NasrStore(":memory:");
    const early = "2026-12-22";
    const late = "2026-12-23";
    const original = adhkarItemIds(NASR_CONTENT.filter(item => !item.since), "morning_adhkar");
    for (const date of [early, late]) for (const id of original) tick(date, id);
    expect(store.day(early).morning_adhkar).toBe(true);
    expect(store.day(late).morning_adhkar).toBe(false);
    const added = add("morning_adhkar", "Travel");
    const id = "morning_adhkar-dominion";
    store.saveDua({ id, item_key: "morning_adhkar", text: text("Morning") });
    for (const item of [added, id])
      for (const done of [true, false])
        expect(tick(early, item, done).morning_adhkar).toBe(true);
    expect(tick(early, original[0]!, false).morning_adhkar).toBe(false);
    expect(tick(early, original[0]!).morning_adhkar).toBe(true);
  });
  it("completes an earlier day with duas that have all been replaced since", () => {
    store = new NasrStore(":memory:");
    const added = [add("daily_duas", "Travel"), add("daily_duas", "Rain")];
    store.removeDua("dua-istighfar");
    store.removeDua("dua-tahlil");
    expect(tick(past, added[0]!).daily_duas).toBe(false);
    expect(tick(past, added[1]!).daily_duas).toBe(true);
    // A saved completion can be cleared separately after both ticks are off.
    for (const id of added) expect(tick(past, id, false).daily_duas).toBe(true);
    const cleared = store.upsertDay({ date: past, daily_duas: false });
    expect(cleared.daily_duas).toBe(false);
    expect(cleared.adhkar_ticks).toEqual([]);
  });
  it("recounts today when its lists change", () => {
    store = new NasrStore(":memory:");
    const today = getToday(store.settings().timezone);
    store.upsertDay({ date: today, daily_duas: true, morning_adhkar: true });
    const id = add("daily_duas", "Travel");
    expect(store.day(today).daily_duas).toBe(false);
    expect(store.day(today).morning_adhkar).toBe(true);
    store.removeDua(id);
    expect(store.day(today).daily_duas).toBe(true);
  });
  it("leaves today without a row when nothing is logged on it", () => {
    store = new NasrStore(":memory:");
    add("daily_duas", "Travel");
    expect(store.days()).toEqual([]);
  });
  it("keeps the lists on reset and holds them in the JSON export", () => {
    store = new NasrStore(":memory:");
    const id = add("daily_duas", "Travel");
    store.reset();
    expect(ids("daily_duas")).toContain(id);
    expect(store.exportJson().duas.map((dua) => dua.id)).toContain(id);
  });
});
