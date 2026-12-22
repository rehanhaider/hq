import { z } from "zod";

export const prayerStatus = z.enum(["ontime", "qada", "missed"]).nullable();
export type PrayerStatus = z.infer<typeof prayerStatus>;

export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  }, "Use a valid calendar date");

export const nasrDaySchema = z.object({
  date: dateString,
  fajr: prayerStatus.default(null),
  dhuhr: prayerStatus.default(null),
  asr: prayerStatus.default(null),
  maghrib: prayerStatus.default(null),
  isha: prayerStatus.default(null),
  morning_adhkar: z.boolean().default(false),
  evening_adhkar: z.boolean().default(false),
  night_ayat_kursi: z.boolean().default(false),
  night_baqarah: z.boolean().default(false),
  night_three_suras: z.boolean().default(false),
  ruqyah: z.boolean().default(false),
  daily_duas: z.boolean().default(false),
  // The guide item ids ticked off that day, for morning and evening adhkar,
  // self-ruqyah and the daily duas.
  adhkar_ticks: z.array(z.string()).default([]),
  istighfar_count: z.coerce.number().int().min(0).default(0),
  note: z.string().nullable().default(null),
});

export const nasrDayUpdateSchema = z.object({
  date: dateString,
  fajr: prayerStatus.optional(),
  dhuhr: prayerStatus.optional(),
  asr: prayerStatus.optional(),
  maghrib: prayerStatus.optional(),
  isha: prayerStatus.optional(),
  morning_adhkar: z.boolean().optional(),
  evening_adhkar: z.boolean().optional(),
  night_ayat_kursi: z.boolean().optional(),
  night_baqarah: z.boolean().optional(),
  night_three_suras: z.boolean().optional(),
  ruqyah: z.boolean().optional(),
  daily_duas: z.boolean().optional(),
  istighfar_count: z.coerce.number().int().min(0).optional(),
  note: z.string().nullable().optional(),
});

export const nasrAdhkarTickSchema = z.object({
  date: dateString,
  item_id: z.string().min(1),
  done: z.boolean(),
});
export type NasrAdhkarTick = z.infer<typeof nasrAdhkarTickSchema>;

/** The guides Today can open on arrival: the four ticked practices and the night. */
export const nasrGuideKeySchema = z.enum([
  "morning_adhkar",
  "evening_adhkar",
  "night",
  "ruqyah",
  "daily_duas",
]);
export type NasrGuideKey = z.infer<typeof nasrGuideKeySchema>;

/**
 * Today's search parameters: the day shown, absent for today, and a guide to
 * open on arrival. A value that does not parse reads as absent.
 */
export const nasrTodaySearchSchema = z.object({
  date: dateString.optional().catch(undefined),
  guide: nasrGuideKeySchema.optional().catch(undefined),
});
export type NasrTodaySearch = z.infer<typeof nasrTodaySearchSchema>;

export const observationSchema = z.object({
  id: z.string().optional(),
  timestamp: z.string(),
  text: z.string().min(1),
});

export const observationCreateSchema = z.object({
  text: z.string().min(1),
});

export const nasrContentItemKeySchema = z.enum([
  "morning_adhkar",
  "evening_adhkar",
  "night_ayat",
  "ruqyah",
  "daily_duas",
  "istighfar",
]);

export const evidenceGradeSchema = z.enum(["sahih", "hasan", "mawquf"]);

export const nasrContentSchema = z.object({
  id: z.string(),
  item_key: nasrContentItemKeySchema,
  title: z.string(),
  arabic: z.string().nullable(),
  transliteration: z.string().nullable(),
  meaning: z.string().nullable(),
  repetitions: z.string(),
  reference: z.string(),
  // Null for a passage recited by scholarly practice, with no narration to grade.
  grade: evidenceGradeSchema.nullable(),
  sort_order: z.number().int().nonnegative(),
  note: z.string().nullable(),
  // Ticked on its own and left out of the practice's completion.
  optional: z.boolean().optional(),
  // The day Settings put it in its list. Absent for one that was always there.
  since: dateString.optional(),
});

/** The lists a dua can be in: morning, evening, and the ones with no set time. */
export const duaKeySchema = nasrContentItemKeySchema.extract([
  "morning_adhkar",
  "evening_adhkar",
  "daily_duas",
]);
export type DuaKey = z.infer<typeof duaKeySchema>;

const optionalText = z
  .string()
  .trim()
  .max(5000)
  .transform((value) => value || null)
  .nullable();

/** What a dua says, apart from which list it is in and where. */
export const duaTextSchema = z.object({
  title: z.string().trim().min(1, "Give the dua a title").max(200),
  arabic: optionalText,
  transliteration: optionalText,
  meaning: optionalText,
  repetitions: z.string().trim().min(1, "Say how many times it is said").max(100),
  reference: z.string().trim().max(500),
  grade: evidenceGradeSchema.nullable(),
  note: optionalText,
});
export type DuaText = z.infer<typeof duaTextSchema>;

/** Without an id this adds a dua. With one it edits it, or moves it to another list. */
export const saveDuaSchema = z.object({
  id: z.string().min(1).optional(),
  item_key: duaKeySchema,
  text: duaTextSchema,
});
export type SaveDua = z.infer<typeof saveDuaSchema>;

export const removeDuaSchema = z.object({ id: z.string().min(1) });

/** The whole list in its new order. */
export const reorderDuasSchema = z.object({
  item_key: duaKeySchema,
  ids: z.array(z.string().min(1)).min(1),
});
export type ReorderDuas = z.infer<typeof reorderDuasSchema>;

export const settingsSchema = z.object({
  timezone: z.string().default("Asia/Kolkata"),
  istighfar_target: z.coerce.number().int().positive().default(100),
});

export const settingsUpdateSchema = z.object({
  timezone: z.string().optional(),
  istighfar_target: z.coerce.number().int().positive().optional(),
});

export const resetRequestSchema = z.object({
  confirm: z.literal("RESET"),
});

export type NasrDay = z.infer<typeof nasrDaySchema>;
export type NasrDayUpdate = z.infer<typeof nasrDayUpdateSchema>;
export type Observation = z.infer<typeof observationSchema>;
export type ObservationCreate = z.infer<typeof observationCreateSchema>;
export type NasrContentItemKey = z.infer<typeof nasrContentItemKeySchema>;
export type EvidenceGrade = z.infer<typeof evidenceGradeSchema>;
export type NasrContent = z.infer<typeof nasrContentSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
export type ResetRequest = z.infer<typeof resetRequestSchema>;
export type ResetResponse = {
  backup_path: string;
  deleted: Record<string, number>;
};

export function emptyDay(date: string): NasrDay {
  return {
    date,
    fajr: null,
    dhuhr: null,
    asr: null,
    maghrib: null,
    isha: null,
    morning_adhkar: false,
    evening_adhkar: false,
    night_ayat_kursi: false,
    night_baqarah: false,
    night_three_suras: false,
    ruqyah: false,
    daily_duas: false,
    adhkar_ticks: [],
    istighfar_count: 0,
    note: null,
  };
}
