export interface AvailabilitySlot {
  time: string;
  startAtIso: string;
  endAtIso: string;
  availableStaffIds: string[];
}

export interface WorkingHoursInput {
  is_open: boolean;
  open_time: string;
  close_time: string;
  break_start?: string | null;
  break_end?: string | null;
}

export interface AppointmentRangeInput {
  start_at: string;
  end_at: string;
  status: string;
}

export function timeToMinutes(timeStr: string): number;
export function minutesToTime(totalMinutes: number): string;
export function localDateTimeToUtcMs(dateStr: string, minutesFromMidnight: number, timeZone?: string): number;
export function getWeekday(dateStr: string): number;
export function getLocalDateString(date?: Date, timeZone?: string): string;
export function isValidDateString(dateStr: string): boolean;
export function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean;

export function computeSingleCalendarSlots(params: {
  dateStr: string;
  durationMinutes: number;
  slotIntervalMinutes?: number;
  leadTimeMinutes?: number;
  timeZone?: string;
  now?: Date;
  workingHours: WorkingHoursInput | null;
  appointments: AppointmentRangeInput[];
}): Array<{ time: string; startAtIso: string; endAtIso: string }>;

export function computeServiceAvailability(params: {
  dateStr: string;
  durationMinutes: number;
  slotIntervalMinutes?: number;
  leadTimeMinutes?: number;
  timeZone?: string;
  now?: Date;
  selectedStaffId: string | null;
  staffSchedules: Array<{
    staffId: string;
    workingHours: WorkingHoursInput | null;
    appointments: AppointmentRangeInput[];
  }>;
  businessWorkingHours?: WorkingHoursInput | null;
  legacyAppointments?: AppointmentRangeInput[];
}): AvailabilitySlot[];
