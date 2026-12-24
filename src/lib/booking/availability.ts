import type { BarberBreak, SpecialAvailability, WorkingHour } from '@/types/database';

export interface TimeSlot {
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  startsAtIso: string;
  endsAtIso: string;
}

export interface ExistingBusyInterval {
  starts_at: string;
  ends_at: string;
  status: string;
}

function toMinutes(timeStr: string): number {
  const [h, m] = timeStr.slice(0, 5).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Returns Tunisia local offset ISO string for a YYYY-MM-DD and HH:MM (Africa/Tunis is UTC+1, no DST).
 */
export function buildTunisIso(date: string, time: string): string {
  const hhmm = time.slice(0, 5);
  return `${date}T${hhmm}:00+01:00`;
}

export function getDayOfWeekFromDate(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Server-authoritative slot calculation respecting:
 * - working_hours (day_of_week)
 * - special_availability (closures or custom hours for specific date)
 * - breaks (daily or day-specific pauses)
 * - service duration
 * - existing pending/confirmed appointments
 * - past times on the current day
 */
export function computeAvailableSlots(params: {
  date: string; // YYYY-MM-DD
  durationMinutes: number;
  workingHours: WorkingHour[];
  breaks: BarberBreak[];
  specialAvailability: SpecialAvailability | null;
  existingAppointments: ExistingBusyInterval[];
  now?: Date;
}): TimeSlot[] {
  const { date, durationMinutes, workingHours, breaks, specialAvailability, existingAppointments } = params;
  const now = params.now ?? new Date();

  if (durationMinutes <= 0) return [];

  const dow = getDayOfWeekFromDate(date);
  let openStart: string | null = null;
  let openEnd: string | null = null;
  let step = 15;

  if (specialAvailability) {
    if (specialAvailability.is_closed) return [];
    openStart = specialAvailability.start_time;
    openEnd = specialAvailability.end_time;
    const wh = workingHours.find((w) => w.day_of_week === dow);
    if (wh?.slot_interval_minutes) step = wh.slot_interval_minutes;
  } else {
    const wh = workingHours.find((w) => w.day_of_week === dow);
    if (!wh || !wh.is_working || !wh.start_time || !wh.end_time) return [];
    openStart = wh.start_time;
    openEnd = wh.end_time;
    step = wh.slot_interval_minutes || 15;
  }

  if (!openStart || !openEnd) return [];

  const startMin = toMinutes(openStart);
  const endMin = toMinutes(openEnd);
  if (endMin <= startMin) return [];

  const dayBreaks = breaks
    .filter((b) => b.day_of_week === null || b.day_of_week === dow)
    .map((b) => ({ start: toMinutes(b.start_time), end: toMinutes(b.end_time) }));

  const busy = existingAppointments
    .filter((a) => a.status === 'pending' || a.status === 'confirmed')
    .map((a) => ({
      start: new Date(a.starts_at).getTime(),
      end: new Date(a.ends_at).getTime(),
    }));

  const slots: TimeSlot[] = [];

  for (let t = startMin; t + durationMinutes <= endMin; t += step) {
    const slotEnd = t + durationMinutes;

    // Skip breaks
    const overlapsBreak = dayBreaks.some((br) => t < br.end && slotEnd > br.start);
    if (overlapsBreak) continue;

    const startTime = fromMinutes(t);
    const endTime = fromMinutes(slotEnd);
    const startsAtIso = buildTunisIso(date, startTime);
    const endsAtIso = buildTunisIso(date, endTime);
    const slotStartMs = new Date(startsAtIso).getTime();
    const slotEndMs = new Date(endsAtIso).getTime();

    // Skip slots already in the past (5-min buffer)
    if (slotStartMs <= now.getTime() + 5 * 60_000) continue;

    // Skip slots overlapping existing appointments
    const overlapsAppt = busy.some((b) => slotStartMs < b.end && slotEndMs > b.start);
    if (overlapsAppt) continue;

    slots.push({ startTime, endTime, startsAtIso, endsAtIso });
  }

  return slots;
}
