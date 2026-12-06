/**
 * Pure, timezone-aware availability calculation engine for Appointly.
 * Supports multi-staff beauty salons, "Any available specialist", breaks,
 * cancelled appointment release, and legacy single-calendar businesses.
 */

const ACTIVE_BLOCKING_STATUSES = new Set(["pending", "confirmed"]);

/**
 * Return the calendar date in an IANA timezone as YYYY-MM-DD.
 * This avoids UTC date drift for businesses whose local date differs from UTC.
 * @param {Date} date
 * @param {string} timeZone
 * @returns {string}
 */
export function getLocalDateString(date = new Date(), timeZone = "Asia/Baku") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

/**
 * Parse "HH:MM" or "HH:MM:SS" into minutes from midnight.
 * @param {string} timeStr
 * @returns {number}
 */
export function timeToMinutes(timeStr) {
  const [hStr, mStr] = String(timeStr).split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    throw new Error(`Invalid time string: ${timeStr}`);
  }
  return h * 60 + m;
}

/**
 * Format minutes from midnight to "HH:MM".
 * @param {number} totalMinutes
 * @returns {string}
 */
export function minutesToTime(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Validate a real Gregorian calendar date in YYYY-MM-DD form.
 * @param {string} dateStr
 * @returns {boolean}
 */
export function isValidDateString(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

/**
 * Compute UTC epoch ms for a local date + minutes in a given IANA timezone.
 * @param {string} dateStr "YYYY-MM-DD"
 * @param {number} minutesFromMidnight
 * @param {string} timeZone
 * @returns {number}
 */
export function localDateTimeToUtcMs(dateStr, minutesFromMidnight, timeZone = "Asia/Baku") {
  if (!isValidDateString(dateStr)
    || !Number.isInteger(minutesFromMidnight)
    || minutesFromMidnight < 0
    || minutesFromMidnight >= 24 * 60) {
    throw new Error("Invalid local date/time");
  }

  const [year, month, day] = dateStr.split("-").map(Number);
  const hours = Math.floor(minutesFromMidnight / 60);
  const mins = minutesFromMidnight % 60;
  const utcGuess = Date.UTC(year, month - 1, day, hours, mins, 0, 0);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const getZonedParts = (instantMs) => Object.fromEntries(
    formatter.formatToParts(new Date(instantMs)).map((part) => [part.type, part.value])
  );
  const desired = { year, month, day, hour: hours, minute: mins };
  const offsets = new Set();

  // Sample both sides of nearby offset transitions. A single offset guess is
  // insufficient around daylight-saving gaps and repeated wall-clock times.
  for (const deltaHours of [-36, -24, -12, 0, 12, 24, 36]) {
    const sampleMs = utcGuess + deltaHours * 60 * 60_000;
    const parts = getZonedParts(sampleMs);
    const zonedAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
      0
    );
    offsets.add(zonedAsUtc - sampleMs);
  }

  const candidates = [];
  for (const offsetMs of offsets) {
    const candidateMs = utcGuess - offsetMs;
    const parts = getZonedParts(candidateMs);
    if (
      Number(parts.year) === desired.year
      && Number(parts.month) === desired.month
      && Number(parts.day) === desired.day
      && Number(parts.hour) === desired.hour
      && Number(parts.minute) === desired.minute
      && Number(parts.second) === 0
    ) {
      candidates.push(candidateMs);
    }
  }

  const uniqueCandidates = [...new Set(candidates)];
  if (uniqueCandidates.length === 0) {
    throw new Error("Nonexistent local time in timezone");
  }
  if (uniqueCandidates.length > 1) {
    throw new Error("Ambiguous local time in timezone");
  }
  return uniqueCandidates[0];
}

/**
 * Get weekday (0=Sunday .. 6=Saturday) for a "YYYY-MM-DD" date string.
 * @param {string} dateStr
 * @returns {number}
 */
export function getWeekday(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Check if two intervals [aStart, aEnd) and [bStart, bEnd) overlap.
 */
export function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Compute available slots for a single calendar (either a specific staff member or legacy business).
 *
 * @param {Object} params
 * @param {string} params.dateStr "YYYY-MM-DD"
 * @param {number} params.durationMinutes
 * @param {number} [params.slotIntervalMinutes=30]
 * @param {number} [params.leadTimeMinutes=60]
 * @param {string} [params.timeZone='Asia/Baku']
 * @param {Date} [params.now=new Date()]
 * @param {{ is_open: boolean, open_time: string, close_time: string, break_start?: string | null, break_end?: string | null } | null} params.workingHours
 * @param {Array<{ start_at: string, end_at: string, status: string }>} params.appointments
 * @returns {Array<{ time: string, startAtIso: string, endAtIso: string }>}
 */
export function computeSingleCalendarSlots({
  dateStr,
  durationMinutes,
  slotIntervalMinutes = 30,
  leadTimeMinutes = 60,
  timeZone = "Asia/Baku",
  now = new Date(),
  workingHours,
  appointments,
}) {
  if (!workingHours || !workingHours.is_open) {
    return [];
  }

  const openMin = timeToMinutes(workingHours.open_time);
  const closeMin = timeToMinutes(workingHours.close_time);
  if (closeMin - openMin < durationMinutes) {
    return [];
  }

  const hasBreak = Boolean(workingHours.break_start && workingHours.break_end);
  const breakStartMin = hasBreak ? timeToMinutes(workingHours.break_start) : null;
  const breakEndMin = hasBreak ? timeToMinutes(workingHours.break_end) : null;

  const minAllowedMs = now.getTime() + leadTimeMinutes * 60_000;

  const activeRanges = (appointments || [])
    .filter((a) => ACTIVE_BLOCKING_STATUSES.has(a.status))
    .map((a) => ({
      startMs: new Date(a.start_at).getTime(),
      endMs: new Date(a.end_at).getTime(),
    }));

  const slots = [];
  for (let startMin = openMin; startMin + durationMinutes <= closeMin; startMin += slotIntervalMinutes) {
    const endMin = startMin + durationMinutes;

    if (hasBreak && breakStartMin !== null && breakEndMin !== null) {
      if (intervalsOverlap(startMin, endMin, breakStartMin, breakEndMin)) {
        continue;
      }
    }

    let startMs;
    let endMs;
    try {
      startMs = localDateTimeToUtcMs(dateStr, startMin, timeZone);
      // Also validate the local end wall-time. This excludes appointments
      // whose elapsed duration crosses a DST gap or repeated-hour ambiguity.
      endMs = localDateTimeToUtcMs(dateStr, endMin, timeZone);
    } catch {
      continue;
    }
    if (endMs - startMs !== durationMinutes * 60_000) {
      continue;
    }

    if (startMs < minAllowedMs) {
      continue;
    }

    const hasConflict = activeRanges.some((r) =>
      intervalsOverlap(startMs, endMs, r.startMs, r.endMs)
    );
    if (hasConflict) {
      continue;
    }

    slots.push({
      time: minutesToTime(startMin),
      startAtIso: new Date(startMs).toISOString(),
      endAtIso: new Date(endMs).toISOString(),
    });
  }

  return slots;
}

/**
 * Compute available slots for a beauty salon service, supporting:
 * - Specific staffId
 * - "any" (staffId = null when staffSchedules is non-empty)
 * - Legacy single-calendar business (staffSchedules is empty)
 *
 * @param {Object} params
 * @param {string} params.dateStr
 * @param {number} params.durationMinutes
 * @param {number} [params.slotIntervalMinutes=30]
 * @param {number} [params.leadTimeMinutes=60]
 * @param {string} [params.timeZone='Asia/Baku']
 * @param {Date} [params.now=new Date()]
 * @param {string | null} params.selectedStaffId
 * @param {Array<{ staffId: string, workingHours: Object | null, appointments: Array }>} params.staffSchedules
 * @param {Object | null} [params.businessWorkingHours=null]
 * @param {Array} [params.legacyAppointments=[]]
 * @returns {Array<{ time: string, startAtIso: string, endAtIso: string, availableStaffIds: string[] }>}
 */
export function computeServiceAvailability({
  dateStr,
  durationMinutes,
  slotIntervalMinutes = 30,
  leadTimeMinutes = 60,
  timeZone = "Asia/Baku",
  now = new Date(),
  selectedStaffId,
  staffSchedules,
  businessWorkingHours = null,
  legacyAppointments = [],
}) {
  // Legacy single-calendar mode
  if (!staffSchedules || staffSchedules.length === 0) {
    return computeSingleCalendarSlots({
      dateStr,
      durationMinutes,
      slotIntervalMinutes,
      leadTimeMinutes,
      timeZone,
      now,
      workingHours: businessWorkingHours,
      appointments: legacyAppointments,
    }).map((s) => ({ ...s, availableStaffIds: [] }));
  }

  // Specific staff member selected
  if (selectedStaffId) {
    const target = staffSchedules.find((s) => s.staffId === selectedStaffId);
    if (!target) {
      return [];
    }
    return computeSingleCalendarSlots({
      dateStr,
      durationMinutes,
      slotIntervalMinutes,
      leadTimeMinutes,
      timeZone,
      now,
      workingHours: target.workingHours,
      appointments: target.appointments,
    }).map((s) => ({ ...s, availableStaffIds: [target.staffId] }));
  }

  // "Any available specialist": union of slots across all eligible staff
  const slotMap = new Map();
  for (const staff of staffSchedules) {
    const staffSlots = computeSingleCalendarSlots({
      dateStr,
      durationMinutes,
      slotIntervalMinutes,
      leadTimeMinutes,
      timeZone,
      now,
      workingHours: staff.workingHours,
      appointments: staff.appointments,
    });
    for (const slot of staffSlots) {
      const existing = slotMap.get(slot.time);
      if (existing) {
        existing.availableStaffIds.push(staff.staffId);
      } else {
        slotMap.set(slot.time, {
          ...slot,
          availableStaffIds: [staff.staffId],
        });
      }
    }
  }

  return Array.from(slotMap.values()).sort((a, b) => a.time.localeCompare(b.time));
}
