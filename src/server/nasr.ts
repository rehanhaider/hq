import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  ADHKAR_KEYS,
  DUA_KEYS,
  NASR_CONTENT,
  adhkarItemIds,
  duaTextSchema,
  emptyDay,
  getToday,
  isDuaKey,
  optionalItemIds,
  practiceDone,
  readingIds,
  nightSuraIds,
  visibleTicks,
  type DuaKey,
  type DuaText,
  type NasrAdhkarTick,
  type NasrContent,
  type NasrDay,
  type NasrDayUpdate,
  type Observation,
  type ObservationCreate,
  type ReorderDuas,
  type ResetResponse,
  type SaveDua,
  type Settings,
  type SettingsUpdate,
} from "../lib/nasr";

const schema = `
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS nasr_days (
  date TEXT PRIMARY KEY,
  fajr TEXT,
  dhuhr TEXT,
  asr TEXT,
  maghrib TEXT,
  isha TEXT,
  morning_adhkar INTEGER NOT NULL DEFAULT 0,
  evening_adhkar INTEGER NOT NULL DEFAULT 0,
  night_ayat_kursi INTEGER NOT NULL DEFAULT 0,
  night_baqarah INTEGER NOT NULL DEFAULT 0,
  night_three_suras INTEGER NOT NULL DEFAULT 0,
  ruqyah INTEGER NOT NULL DEFAULT 0,
  daily_duas INTEGER NOT NULL DEFAULT 0,
  istighfar_count INTEGER NOT NULL DEFAULT 0,
  note TEXT
);
CREATE TABLE IF NOT EXISTS nasr_adhkar_ticks (
  date TEXT NOT NULL,
  practice TEXT NOT NULL,
  item_id TEXT NOT NULL,
  PRIMARY KEY (date, item_id)
);
CREATE TABLE IF NOT EXISTS nasr_duas (
  id TEXT PRIMARY KEY,
  item_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  since TEXT,
  text TEXT,
  removed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS observations (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  text TEXT NOT NULL
);
`;

type DayRow = {
  date: string;
  fajr: string | null;
  dhuhr: string | null;
  asr: string | null;
  maghrib: string | null;
  isha: string | null;
  morning_adhkar: number;
  evening_adhkar: number;
  night_ayat_kursi: number;
  night_baqarah: number;
  night_three_suras: number;
  ruqyah: number;
  daily_duas: number;
  istighfar_count: number;
  note: string | null;
};

type TickRow = { practice: string; item_id: string };

/**
 * A dua Settings has placed, changed or removed. `text` is its wording as
 * JSON, or null while a shipped dua keeps the wording in the source. A
 * removed dua keeps its row, so a shipped one stays gone. `since` is the day
 * Settings added it or moved it to its list, or null when it did neither.
 */
type DuaRow = {
  id: string;
  item_key: string;
  position: number;
  since: string | null;
  text: string | null;
  removed: number;
};

/** The practices that could be marked done before their items had ticks. */
const LEGACY_KEYS = ["morning_adhkar", "evening_adhkar", "ruqyah"] as const;

// Nasr measures a rolling 40-day window, so there is no cycle start date to
// read. A `cycle_start_date` row left by an older version stays in the file,
// unread, rather than being deleted out from under a backup.
const SETTING_KEYS = ["timezone", "istighfar_target"] as const;

function asBool(value: unknown): boolean {
  return value === 1 || value === true;
}

function prayer(value: unknown): NasrDay["fajr"] {
  return value === "ontime" || value === "qada" || value === "missed"
    ? value
    : null;
}

/**
 * The ticks a day's row stands for. A day logged before item ticks existed
 * stores none for a practice it marks done, so it counts only the items HQ
 * had shipped for it on that date. A day that stores ticks is read from them alone,
 * and a dua added later is never implied. Optional items are never implied
 * by the row, only by their own tick.
 */
function impliedTicks(row: DayRow | NasrDay, ticks: TickRow[]): TickRow[] {
  const implied = LEGACY_KEYS.filter((key) => {
    const optional = optionalItemIds(NASR_CONTENT, key);
    return (
      asBool(row[key]) &&
      !ticks.some(
        (tick) => tick.practice === key && !optional.includes(tick.item_id),
      )
    );
  }).flatMap((key) =>
    NASR_CONTENT.filter(
      (item) => item.item_key === key && !item.optional && (!item.since || item.since <= row.date),
    ).map((item) => ({ practice: key, item_id: item.id })),
  );
  // Older nights recorded only the combined flag for the three suras.
  if (asBool(row.night_three_suras) && !ticks.some(tick => nightSuraIds.includes(tick.item_id))) {
    return [...implied, ...nightSuraIds.map(item_id => ({ practice: "reading", item_id }))];
  }
  return implied;
}

function normalizeDay(
  row: DayRow | NasrDay,
  ticks: TickRow[],
  content: readonly NasrContent[],
): NasrDay {
  const done = new Set(
    [...ticks, ...impliedTicks(row, ticks)].map((tick) => tick.item_id),
  );
  return {
    date: row.date,
    fajr: prayer(row.fajr),
    dhuhr: prayer(row.dhuhr),
    asr: prayer(row.asr),
    maghrib: prayer(row.maghrib),
    isha: prayer(row.isha),
    morning_adhkar: asBool(row.morning_adhkar),
    evening_adhkar: asBool(row.evening_adhkar),
    night_ayat_kursi: asBool(row.night_ayat_kursi),
    night_baqarah: asBool(row.night_baqarah),
    night_three_suras: asBool(row.night_three_suras),
    ruqyah: asBool(row.ruqyah),
    daily_duas: asBool(row.daily_duas),
    adhkar_ticks: visibleTicks(content, done),
    istighfar_count: row.istighfar_count ?? 0,
    note: row.note ?? null,
  };
}

export class NasrStore {
  readonly db: DatabaseSync;
  readonly path: string;
  constructor(path: string) {
    this.path = path;
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(schema);
    const columns = (
      this.db
        .prepare("SELECT name FROM pragma_table_info('nasr_days')")
        .all() as { name: string }[]
    ).map((column) => column.name);
    if (!columns.includes("daily_duas"))
      this.db.exec(
        "ALTER TABLE nasr_days ADD COLUMN daily_duas INTEGER NOT NULL DEFAULT 0",
      );
  }
  private transaction<T>(work: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  setting(key: string): string | null {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .get(key) as { value: string | null } | undefined;
    return row?.value ?? null;
  }
  setSetting(key: string, value: string | null) {
    this.db
      .prepare(
        "INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(key, value);
  }
  settings(): Settings {
    return {
      timezone: this.setting("timezone") ?? "Asia/Kolkata",
      istighfar_target: parseInt(this.setting("istighfar_target") ?? "100", 10),
    };
  }
  updateSettings(updates: SettingsUpdate): Settings {
    for (const key of SETTING_KEYS) {
      if (key in updates && updates[key] !== undefined) {
        const value = updates[key];
        this.setSetting(key, value === null ? null : String(value));
      }
    }
    return this.settings();
  }
  days(): NasrDay[] {
    const rows = this.db
      .prepare("SELECT * FROM nasr_days ORDER BY date")
      .all() as DayRow[];
    const ticks = this.db
      .prepare("SELECT date, practice, item_id FROM nasr_adhkar_ticks")
      .all() as (TickRow & { date: string })[];
    const stored = new Map<string, TickRow[]>();
    for (const tick of ticks) {
      const day = stored.get(tick.date);
      if (day) day.push(tick);
      else stored.set(tick.date, [tick]);
    }
    const content = this.content();
    return rows.map((row) =>
      normalizeDay(row, stored.get(row.date) ?? [], content),
    );
  }
  day(date: string): NasrDay {
    const { row, ticks } = this.storedDay(date);
    return normalizeDay(row, ticks, this.content());
  }
  private storedDay(date: string) {
    const row = this.db
      .prepare("SELECT * FROM nasr_days WHERE date = ?")
      .get(date) as DayRow | undefined;
    const ticks = this.db
      .prepare("SELECT practice, item_id FROM nasr_adhkar_ticks WHERE date = ?")
      .all(date) as TickRow[];
    return { row: row ?? emptyDay(date), ticks };
  }
  upsertDay(data: NasrDayUpdate): NasrDay {
    return this.transaction(() => {
      const existing = this.day(data.date);
      const pick = <T>(next: T | undefined, prev: T): T =>
        next !== undefined ? next : prev;
      const merged: NasrDay = {
        date: data.date,
        fajr: pick(data.fajr, existing.fajr),
        dhuhr: pick(data.dhuhr, existing.dhuhr),
        asr: pick(data.asr, existing.asr),
        maghrib: pick(data.maghrib, existing.maghrib),
        isha: pick(data.isha, existing.isha),
        morning_adhkar: pick(data.morning_adhkar, existing.morning_adhkar),
        evening_adhkar: pick(data.evening_adhkar, existing.evening_adhkar),
        night_ayat_kursi: pick(data.night_ayat_kursi, existing.night_ayat_kursi),
        night_baqarah: pick(data.night_baqarah, existing.night_baqarah),
        night_three_suras: pick(
          data.night_three_suras,
          existing.night_three_suras,
        ),
        ruqyah: pick(data.ruqyah, existing.ruqyah),
        daily_duas: pick(data.daily_duas, existing.daily_duas),
        adhkar_ticks: existing.adhkar_ticks,
        istighfar_count: pick(data.istighfar_count, existing.istighfar_count),
        note: pick(data.note, existing.note),
      };
      const marked = ADHKAR_KEYS.filter((key) => data[key] !== undefined);
      if (marked.length > 0) this.storeImpliedTicks(data.date);
      this.writeDay(merged);
      const content = this.content();
      // Marking the practice done or not leaves its optional ticks alone.
      for (const key of marked)
        for (const id of adhkarItemIds(content, key))
          this.writeTick(data.date, key, id, data[key]!);
      return this.day(data.date);
    });
  }
  private writeDay(day: NasrDay) {
    this.db
      .prepare(
        `INSERT INTO nasr_days (
          date, fajr, dhuhr, asr, maghrib, isha,
          morning_adhkar, evening_adhkar, night_ayat_kursi, night_baqarah,
          night_three_suras, ruqyah, daily_duas, istighfar_count, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(date) DO UPDATE SET
          fajr=excluded.fajr, dhuhr=excluded.dhuhr, asr=excluded.asr,
          maghrib=excluded.maghrib, isha=excluded.isha,
          morning_adhkar=excluded.morning_adhkar,
          evening_adhkar=excluded.evening_adhkar,
          night_ayat_kursi=excluded.night_ayat_kursi,
          night_baqarah=excluded.night_baqarah,
          night_three_suras=excluded.night_three_suras,
          ruqyah=excluded.ruqyah, daily_duas=excluded.daily_duas,
          istighfar_count=excluded.istighfar_count,
          note=excluded.note`,
      )
      .run(
        day.date,
        day.fajr,
        day.dhuhr,
        day.asr,
        day.maghrib,
        day.isha,
        day.morning_adhkar ? 1 : 0,
        day.evening_adhkar ? 1 : 0,
        day.night_ayat_kursi ? 1 : 0,
        day.night_baqarah ? 1 : 0,
        day.night_three_suras ? 1 : 0,
        day.ruqyah ? 1 : 0,
        day.daily_duas ? 1 : 0,
        day.istighfar_count,
        day.note,
      );
  }
  /**
   * One item's tick. A day's ticks for a dua since moved or removed are left
   * as they are, so changing the list never rewrites what was logged.
   */
  private writeTick(date: string, practice: string, id: string, done: boolean) {
    if (done)
      this.db
        .prepare(
          "INSERT INTO nasr_adhkar_ticks (date, practice, item_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
        )
        .run(date, practice, id);
    else
      this.db
        .prepare("DELETE FROM nasr_adhkar_ticks WHERE date = ? AND item_id = ?")
        .run(date, id);
  }
  /** Stores what a day's row stands for, so one of its items can be unticked. */
  private storeImpliedTicks(date: string) {
    const { row, ticks } = this.storedDay(date);
    for (const tick of impliedTicks(row, ticks))
      this.writeTick(date, tick.practice, tick.item_id, true);
  }
  setAdhkarItem(data: NasrAdhkarTick): NasrDay {
    return this.transaction(() => {
      const content = this.content();
      const key = ADHKAR_KEYS.find((key) =>
        [
          ...adhkarItemIds(content, key),
          ...optionalItemIds(content, key),
        ].includes(data.item_id),
      );
      if (!key && !readingIds.includes(data.item_id)) throw new Error(`Unknown adhkar item: ${data.item_id}`);
      this.storeImpliedTicks(data.date);
      this.writeTick(data.date, key ?? "reading", data.item_id, data.done);
      const day = this.day(data.date);
      const ticks = new Set(day.adhkar_ticks);
      if (key) {
        day[key] = practiceDone(content, key, day.date, ticks, day[key]);
      } else if (nightSuraIds.includes(data.item_id)) {
        day.night_three_suras = nightSuraIds.every(id => ticks.has(id));
      }
      this.writeDay(day);
      return this.day(data.date);
    });
  }
  /**
   * The guides with the changes made in Settings. Placed duas come first in
   * their saved order. A shipped dua with no row, such as one added to the
   * source after the list was changed, follows them.
   */
  content(): readonly NasrContent[] {
    const rows = this.db
      .prepare("SELECT * FROM nasr_duas ORDER BY position")
      .all() as DuaRow[];
    if (rows.length === 0) return NASR_CONTENT;
    const placed = new Set(rows.map((row) => row.id));
    const shipped = new Map(NASR_CONTENT.map((item) => [item.id, item]));
    const list = (key: DuaKey): NasrContent[] => [
      ...rows
        .filter((row) => row.item_key === key && !row.removed)
        .flatMap((row) => {
          const source = shipped.get(row.id);
          const text: DuaText | undefined = row.text
            ? (JSON.parse(row.text) as DuaText)
            : source;
          const since = row.since ?? source?.since;
          return text
            ? [
                {
                  ...text,
                  id: row.id,
                  item_key: key,
                  sort_order: 0,
                  ...(since && { since }),
                },
              ]
            : [];
        }),
      ...NASR_CONTENT.filter(
        (item) => item.item_key === key && !placed.has(item.id),
      ),
    ];
    return [
      ...DUA_KEYS.flatMap((key) =>
        list(key).map((item, index) => ({
          ...item,
          sort_order: (index + 1) * 10,
        })),
      ),
      ...NASR_CONTENT.filter((item) => !isDuaKey(item.item_key)),
    ];
  }
  /** The duas Settings can change, list by list in their order. */
  duas(): NasrContent[] {
    return this.content().filter((item) => isDuaKey(item.item_key));
  }
  private duaIds(key: DuaKey): string[] {
    return adhkarItemIds(this.content(), key);
  }
  private duaListOf(id: string): DuaKey {
    const key = this.duas().find((item) => item.id === id)?.item_key;
    if (!key || !isDuaKey(key))
      throw new Error("This dua is no longer in your lists.");
    return key;
  }
  /** Saves `ids` as the whole of one list, in that order. */
  private placeDuas(key: DuaKey, ids: string[]) {
    const place = this.db.prepare(
      `INSERT INTO nasr_duas (id, item_key, position) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         item_key=excluded.item_key, position=excluded.position`,
    );
    ids.forEach((id, index) => place.run(id, key, index));
  }
  /** A practice is done once every dua in it is, so a list keeps at least one. */
  private assertNotLast(key: DuaKey) {
    if (this.duaIds(key).length === 1)
      throw new Error("A list needs at least one dua. Add another one first.");
  }
  /**
   * Today is still being logged, so its lists are done or not by the duas in
   * them now. Earlier days keep what they were saved with.
   */
  private recountToday(keys: DuaKey[]) {
    const date = getToday(this.settings().timezone);
    if (!this.db.prepare("SELECT 1 FROM nasr_days WHERE date = ?").get(date))
      return;
    const day = this.day(date);
    const content = this.content();
    const ticks = new Set(day.adhkar_ticks);
    this.writeDay({
      ...day,
      ...Object.fromEntries(
        keys.map((key) => [
          key,
          practiceDone(content, key, date, ticks, day[key]),
        ]),
      ),
    });
  }
  saveDua(data: SaveDua): NasrContent[] {
    return this.transaction(() => {
      const from = data.id ? this.duaListOf(data.id) : undefined;
      const id = data.id ?? `dua-${randomBytes(8).toString("hex")}`;
      if (from !== data.item_key) {
        if (from) this.assertNotLast(from);
        this.placeDuas(data.item_key, [...this.duaIds(data.item_key), id]);
        this.db
          .prepare("UPDATE nasr_duas SET since = ? WHERE id = ?")
          .run(getToday(this.settings().timezone), id);
      } else this.placeDuas(from, this.duaIds(from));
      const text = JSON.stringify(duaTextSchema.parse(data.text));
      const shipped = NASR_CONTENT.find((item) => item.id === id);
      this.db
        .prepare("UPDATE nasr_duas SET text = ? WHERE id = ?")
        .run(
          shipped && JSON.stringify(duaTextSchema.parse(shipped)) === text
            ? null
            : text,
          id,
        );
      if (from !== data.item_key)
        this.recountToday(from ? [from, data.item_key] : [data.item_key]);
      return this.duas();
    });
  }
  removeDua(id: string): NasrContent[] {
    return this.transaction(() => {
      const key = this.duaListOf(id);
      this.assertNotLast(key);
      this.placeDuas(key, this.duaIds(key));
      this.db.prepare("UPDATE nasr_duas SET removed = 1 WHERE id = ?").run(id);
      this.recountToday([key]);
      return this.duas();
    });
  }
  reorderDuas({ item_key: key, ids }: ReorderDuas): NasrContent[] {
    return this.transaction(() => {
      const current = this.duaIds(key);
      if (
        ids.length !== current.length ||
        new Set(ids).size !== ids.length ||
        !ids.every((id) => current.includes(id))
      )
        throw new Error("This list has changed since it was loaded.");
      this.placeDuas(key, ids);
      return this.duas();
    });
  }
  observations(): Observation[] {
    return this.db
      .prepare("SELECT * FROM observations ORDER BY timestamp DESC")
      .all() as Observation[];
  }
  createObservation(data: ObservationCreate): Observation {
    const observation = {
      id: randomBytes(8).toString("hex"),
      timestamp: new Date().toISOString(),
      text: data.text,
    };
    this.db
      .prepare("INSERT INTO observations VALUES (?, ?, ?)")
      .run(observation.id, observation.timestamp, observation.text);
    return observation;
  }
  deleteObservation(id: string): boolean {
    const result = this.db
      .prepare("DELETE FROM observations WHERE id = ?")
      .run(id);
    return Number(result.changes) > 0;
  }
  exportJson() {
    return {
      exported_at: new Date().toISOString(),
      settings: this.db.prepare("SELECT * FROM settings").all(),
      duas: this.duas(),
      nasr_days: this.days(),
      observations: this.observations(),
    };
  }
  exportCsv(): string {
    const headers = [
      "date",
      "fajr",
      "dhuhr",
      "asr",
      "maghrib",
      "isha",
      "morning_adhkar",
      "evening_adhkar",
      "night_ayat_kursi",
      "night_baqarah",
      "night_three_suras",
      "ruqyah",
      "daily_duas",
      "istighfar_count",
      "note",
    ];
    const rows = this.days().map((day) =>
      headers
        .map((header) => csvEscape(String(day[header as keyof NasrDay] ?? "")))
        .join(","),
    );
    return [headers.join(","), ...rows].join("\n");
  }
  reset(): ResetResponse {
    const dir = join(
      dirname(this.path === ":memory:" ? "data/nasr.sqlite" : this.path),
      "..",
      "backups",
    );
    mkdirSync(dir, { recursive: true });
    const backupPath = freeBackupPath(dir);
    if (this.path !== ":memory:") {
      this.db.prepare("VACUUM INTO ?").run(backupPath);
    }
    const deleted: Record<string, number> = {};
    for (const table of [
      "observations",
      "nasr_adhkar_ticks",
      "nasr_days",
    ] as const) {
      deleted[table] = Number(
        this.db.prepare(`DELETE FROM ${table}`).run().changes,
      );
    }
    return { backup_path: backupPath, deleted };
  }
  close() {
    this.db.close();
  }
}

function csvEscape(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function timestamp(): string {
  return new Date()
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, "")
    .replace("T", "-");
}

function freeBackupPath(dir: string): string {
  const base = join(dir, `pre-reset-${timestamp()}`);
  if (!existsSync(`${base}.db`)) return `${base}.db`;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}.db`;
    if (!existsSync(candidate)) return candidate;
  }
}

let store: NasrStore | undefined;
export function nasrPath() {
  return resolve(process.env.HQ_NASR_DATABASE ?? "data/nasr.sqlite");
}
export function getNasrStore() {
  return (store ??= new NasrStore(nasrPath()));
}
