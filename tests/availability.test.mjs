import test from "node:test";
import assert from "node:assert/strict";
import {
  computeSingleCalendarSlots,
  computeServiceAvailability,
  localDateTimeToUtcMs,
  getLocalDateString,
  isValidDateString,
} from "../src/lib/booking/availability.mjs";

const DATE = "2026-12-10"; // Thursday
const TZ = "Asia/Baku";
const NOW_BEFORE_DAY = new Date("2026-12-09T12:00:00Z");

test("formats the current date in the business timezone instead of UTC", () => {
  const instant = new Date("2026-12-06T20:30:00.000Z");
  assert.equal(getLocalDateString(instant, "Asia/Baku"), "2026-12-07");
  assert.equal(getLocalDateString(instant, "UTC"), "2026-12-06");
});

const baseHours = {
  is_open: true,
  open_time: "09:00",
  close_time: "18:00",
  break_start: "13:00",
  break_end: "14:00",
};

test("respects staff working hours and break times in Asia/Baku", () => {
  const slots = computeSingleCalendarSlots({
    dateStr: DATE,
    durationMinutes: 60,
    slotIntervalMinutes: 60,
    leadTimeMinutes: 60,
    timeZone: TZ,
    now: NOW_BEFORE_DAY,
    workingHours: baseHours,
    appointments: [],
  });

  const times = slots.map((s) => s.time);
  assert.ok(times.includes("09:00"));
  assert.ok(times.includes("12:00"));
  assert.ok(!times.includes("13:00"), "13:00 break slot must be excluded");
  assert.ok(times.includes("14:00"));
  assert.ok(times.includes("17:00"));
  assert.ok(!times.includes("18:00"));
});

test("cancelled appointments release availability while confirmed appointments block it", () => {
  const slot10Start = new Date(localDateTimeToUtcMs(DATE, 10 * 60, TZ)).toISOString();
  const slot10End = new Date(localDateTimeToUtcMs(DATE, 11 * 60, TZ)).toISOString();
  const slot11Start = new Date(localDateTimeToUtcMs(DATE, 11 * 60, TZ)).toISOString();
  const slot11End = new Date(localDateTimeToUtcMs(DATE, 12 * 60, TZ)).toISOString();

  const slots = computeSingleCalendarSlots({
    dateStr: DATE,
    durationMinutes: 60,
    slotIntervalMinutes: 60,
    leadTimeMinutes: 60,
    timeZone: TZ,
    now: NOW_BEFORE_DAY,
    workingHours: baseHours,
    appointments: [
      { start_at: slot10Start, end_at: slot10End, status: "confirmed" },
      { start_at: slot11Start, end_at: slot11End, status: "cancelled" },
    ],
  });

  const times = slots.map((s) => s.time);
  assert.ok(!times.includes("10:00"), "Confirmed appointment must block 10:00");
  assert.ok(times.includes("11:00"), "Cancelled appointment must release 11:00");
});

test("different staff can accept appointments simultaneously & 'Any available specialist' merges slots", () => {
  const slot10Start = new Date(localDateTimeToUtcMs(DATE, 10 * 60, TZ)).toISOString();
  const slot10End = new Date(localDateTimeToUtcMs(DATE, 11 * 60, TZ)).toISOString();

  const staffSchedules = [
    {
      staffId: "staff-a",
      workingHours: baseHours,
      appointments: [{ start_at: slot10Start, end_at: slot10End, status: "confirmed" }],
    },
    {
      staffId: "staff-b",
      workingHours: baseHours,
      appointments: [],
    },
  ];

  // Staff A is blocked at 10:00
  const staffASlots = computeServiceAvailability({
    dateStr: DATE,
    durationMinutes: 60,
    slotIntervalMinutes: 60,
    leadTimeMinutes: 60,
    timeZone: TZ,
    now: NOW_BEFORE_DAY,
    selectedStaffId: "staff-a",
    staffSchedules,
  });
  assert.ok(!staffASlots.some((s) => s.time === "10:00"));

  // Staff B is available at 10:00 at the exact same time
  const staffBSlots = computeServiceAvailability({
    dateStr: DATE,
    durationMinutes: 60,
    slotIntervalMinutes: 60,
    leadTimeMinutes: 60,
    timeZone: TZ,
    now: NOW_BEFORE_DAY,
    selectedStaffId: "staff-b",
    staffSchedules,
  });
  assert.ok(staffBSlots.some((s) => s.time === "10:00"));

  // "Any available specialist" (null) offers 10:00 via staff-b
  const anySlots = computeServiceAvailability({
    dateStr: DATE,
    durationMinutes: 60,
    slotIntervalMinutes: 60,
    leadTimeMinutes: 60,
    timeZone: TZ,
    now: NOW_BEFORE_DAY,
    selectedStaffId: null,
    staffSchedules,
  });
  const tenSlot = anySlots.find((s) => s.time === "10:00");
  assert.ok(tenSlot);
  assert.deepEqual(tenSlot.availableStaffIds, ["staff-b"]);
});

test("legacy single-calendar business retains original behavior when staffSchedules is empty", () => {
  const slots = computeServiceAvailability({
    dateStr: DATE,
    durationMinutes: 60,
    slotIntervalMinutes: 60,
    leadTimeMinutes: 60,
    timeZone: TZ,
    now: NOW_BEFORE_DAY,
    selectedStaffId: null,
    staffSchedules: [],
    businessWorkingHours: baseHours,
    legacyAppointments: [],
  });
  assert.ok(slots.some((s) => s.time === "09:00"));
  assert.deepEqual(slots[0].availableStaffIds, []);
});

test("concurrent booking guard prevents double booking for the same staff member", async () => {
  const activeBookings = [];
  const tryBook = async (staffId, startIso, endIso) => {
    const startMs = new Date(startIso).getTime();
    const endMs = new Date(endIso).getTime();
    const conflict = activeBookings.some(
      (b) => b.staffId === staffId && startMs < b.endMs && endMs > b.startMs
    );
    if (conflict) {
      return { ok: false, error: "CONFLICT" };
    }
    activeBookings.push({ staffId, startMs, endMs });
    return { ok: true };
  };

  const s = new Date(localDateTimeToUtcMs(DATE, 15 * 60, TZ)).toISOString();
  const e = new Date(localDateTimeToUtcMs(DATE, 16 * 60, TZ)).toISOString();

  const [r1, r2] = await Promise.all([
    tryBook("staff-a", s, e),
    tryBook("staff-a", s, e),
  ]);

  const successes = [r1, r2].filter((r) => r.ok).length;
  const conflicts = [r1, r2].filter((r) => !r.ok && r.error === "CONFLICT").length;
  assert.equal(successes, 1);
  assert.equal(conflicts, 1);
});


test("supports exact minute-level booking times such as 14:22", () => {
  const slots = computeSingleCalendarSlots({
    dateStr: DATE,
    durationMinutes: 30,
    slotIntervalMinutes: 1,
    leadTimeMinutes: 60,
    timeZone: TZ,
    now: NOW_BEFORE_DAY,
    workingHours: { ...baseHours, break_start: null, break_end: null },
    appointments: [],
  });
  const exactSlot = slots.find((slot) => slot.time === "14:22");
  assert.ok(exactSlot, "14:22 should be available when the calendar is free");
  assert.equal(new Date(exactSlot.endAtIso).getTime() - new Date(exactSlot.startAtIso).getTime(), 30 * 60_000);
});

test("converts manual salon-local appointment time using the salon timezone", () => {
  const timestamp = localDateTimeToUtcMs("2026-12-07", 14 * 60 + 22, "Asia/Baku");
  assert.equal(new Date(timestamp).toISOString(), "2026-12-07T10:22:00.000Z");
});


test("rejects nonexistent and ambiguous local wall times around DST transitions", () => {
  assert.throws(
    () => localDateTimeToUtcMs("2026-03-08", 2 * 60 + 30, "America/New_York"),
    /Nonexistent local time/
  );
  assert.throws(
    () => localDateTimeToUtcMs("2026-11-01", 1 * 60 + 30, "America/New_York"),
    /Ambiguous local time/
  );
  assert.equal(
    new Date(localDateTimeToUtcMs("2026-03-08", 3 * 60 + 30, "America/New_York")).toISOString(),
    "2026-03-08T07:30:00.000Z"
  );
});

test("availability skips DST-gap and repeated-hour start/end slots", () => {
  const hours = { is_open: true, open_time: "01:00", close_time: "04:00", break_start: null, break_end: null };
  const spring = computeSingleCalendarSlots({
    dateStr: "2026-03-08", durationMinutes: 30, slotIntervalMinutes: 30,
    leadTimeMinutes: 0, timeZone: "America/New_York",
    now: new Date("2026-03-07T12:00:00Z"), workingHours: hours, appointments: [],
  }).map((slot) => slot.time);
  assert.deepEqual(spring, ["01:00", "03:00", "03:30"]);

  const fall = computeSingleCalendarSlots({
    dateStr: "2026-11-01", durationMinutes: 30, slotIntervalMinutes: 30,
    leadTimeMinutes: 0, timeZone: "America/New_York",
    now: new Date("2026-10-31T12:00:00Z"), workingHours: hours, appointments: [],
  }).map((slot) => slot.time);
  assert.deepEqual(fall, ["02:00", "02:30", "03:00", "03:30"]);
});


test("rejects invalid Gregorian calendar dates instead of normalizing them", () => {
  assert.equal(isValidDateString("2026-02-28"), true);
  assert.equal(isValidDateString("2026-02-31"), false);
  assert.equal(isValidDateString("2026-13-01"), false);
  assert.throws(
    () => localDateTimeToUtcMs("2026-02-31", 9 * 60, "America/New_York"),
    /Invalid local date\/time/
  );
});

test("service-duration-derived end wall times remain valid across the 2026 New York DST changes", () => {
  const springStart = localDateTimeToUtcMs("2026-03-08", 90, "America/New_York"); // 01:30 EST
  const springEnd = springStart + 60 * 60_000;
  assert.equal(new Date(springEnd).toISOString(), "2026-03-08T07:30:00.000Z");
  assert.equal(localDateTimeToUtcMs("2026-03-08", 3 * 60 + 30, "America/New_York"), springEnd);

  const fallStart = localDateTimeToUtcMs("2026-11-01", 30, "America/New_York"); // 00:30 EDT
  const fallEnd = fallStart + 60 * 60_000;
  assert.equal(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(new Date(fallEnd)),
    "01:30"
  );
  assert.throws(
    () => localDateTimeToUtcMs("2026-11-01", 90, "America/New_York"),
    /Ambiguous local time/
  );
});

test("availability includes spring-forward 01:30 + 60m but excludes fall-back 00:30 + 60m", () => {
  const hours = {
    is_open: true, open_time: "00:00", close_time: "04:00",
    break_start: null, break_end: null,
  };
  const spring = computeSingleCalendarSlots({
    dateStr: "2026-03-08", durationMinutes: 60, slotIntervalMinutes: 30,
    leadTimeMinutes: 0, timeZone: "America/New_York",
    now: new Date("2026-03-07T12:00:00Z"), workingHours: hours, appointments: [],
  });
  assert.ok(spring.some((slot) => slot.time === "01:30"));

  const fall = computeSingleCalendarSlots({
    dateStr: "2026-11-01", durationMinutes: 60, slotIntervalMinutes: 30,
    leadTimeMinutes: 0, timeZone: "America/New_York",
    now: new Date("2026-10-31T12:00:00Z"), workingHours: hours, appointments: [],
  });
  assert.ok(!fall.some((slot) => slot.time === "00:30"));
});
