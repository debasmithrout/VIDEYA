import { ValidationError } from './errors.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type DatePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'month'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export interface ResolvedIstDateRange {
  preset: DatePreset;
  startDateIst: string;
  endDateIst: string;
  startUtcMs: number;
  endUtcMsExclusive: number;
  periodLabel: string;
}

const YYYY_MM_DD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Formats a UTC epoch milliseconds value as `YYYY-MM-DD` in Asia/Kolkata (IST, UTC+05:30).
 */
export function toIstDateString(utcMs: number = Date.now()): string {
  const istShifted = new Date(utcMs + IST_OFFSET_MS);
  const year = istShifted.getUTCFullYear();
  const month = String(istShifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istShifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a UTC timestamp into `YYYY-MM-DDTHH:mm:ss+05:30` for deterministic IST audit & display strings.
 */
export function toIstIsoTimestamp(input: Date | string | number = Date.now()): string {
  const ms = typeof input === 'number' ? input : new Date(input).getTime();
  if (!Number.isFinite(ms)) {
    throw new ValidationError('Invalid timestamp value for IST conversion.');
  }
  const shifted = new Date(ms + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+05:30`;
}

/**
 * Parses an ISO or IST timestamp into UTC epoch milliseconds; rejects invalid date strings.
 */
export function parseIstTimestampMs(value: string, fieldName = 'timestamp'): number {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) {
    throw new ValidationError(`Invalid ISO/IST datetime for ${fieldName}.`, {
      field: fieldName,
      value,
    });
  }
  return ms;
}

/**
 * Parses a calendar date `YYYY-MM-DD` in IST and returns UTC epoch ms at 00:00:00 IST.
 */
export function parseIstDateStartUtcMs(dateStr: string, fieldName = 'date'): number {
  const match = YYYY_MM_DD_RE.exec(dateStr.trim());
  if (!match) {
    throw new ValidationError(`Invalid ${fieldName} format. Expected YYYY-MM-DD in IST.`, {
      field: fieldName,
      value: dateStr,
    });
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const utcMidnight = Date.UTC(year, month - 1, day);
  const check = new Date(utcMidnight);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new ValidationError(`Calendar date "${dateStr}" for ${fieldName} does not exist.`, {
      field: fieldName,
      value: dateStr,
    });
  }

  return utcMidnight - IST_OFFSET_MS;
}

export function addIstDays(dateStr: string, days: number): string {
  const startUtcMs = parseIstDateStartUtcMs(dateStr, 'date');
  return toIstDateString(startUtcMs + days * DAY_MS + IST_OFFSET_MS / 10); // mid-day safety avoids any edge math
}

/**
 * Resolves standard dashboard & finance presets strictly against Asia/Kolkata (UTC+05:30).
 */
export function resolveIstDateRange(params: {
  preset?: DatePreset;
  start?: string;
  end?: string;
  nowMs?: number;
}): ResolvedIstDateRange {
  const nowMs = params.nowMs ?? Date.now();
  const todayIst = toIstDateString(nowMs);
  const preset: DatePreset = params.preset ?? '30d';

  let startDateIst: string;
  let endDateIst: string;

  if (preset === 'custom') {
    if (!params.start || !params.end) {
      throw new ValidationError(
        'Custom preset requires both start and end dates in YYYY-MM-DD format.'
      );
    }
    startDateIst = params.start.trim();
    endDateIst = params.end.trim();
  } else if (params.start && params.end) {
    startDateIst = params.start.trim();
    endDateIst = params.end.trim();
  } else {
    const [yearStr, monthStr] = todayIst.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);

    switch (preset) {
      case 'today':
        startDateIst = todayIst;
        endDateIst = todayIst;
        break;
      case 'yesterday': {
        const yday = addIstDays(todayIst, -1);
        startDateIst = yday;
        endDateIst = yday;
        break;
      }
      case '7d':
        startDateIst = addIstDays(todayIst, -6);
        endDateIst = todayIst;
        break;
      case '30d':
        startDateIst = addIstDays(todayIst, -29);
        endDateIst = todayIst;
        break;
      case 'month':
      case 'this_month':
        startDateIst = `${yearStr}-${monthStr}-01`;
        endDateIst = todayIst;
        break;
      case 'last_month': {
        const prevMonth = month === 1 ? 12 : month - 1;
        const prevYear = month === 1 ? year - 1 : year;
        const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
        startDateIst = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
        endDateIst = `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        break;
      }
      case 'this_year':
        startDateIst = `${yearStr}-01-01`;
        endDateIst = todayIst;
        break;
      default:
        throw new ValidationError(`Unsupported date preset: ${String(preset)}`);
    }
  }

  const startUtcMs = parseIstDateStartUtcMs(startDateIst, 'start');
  const endStartUtcMs = parseIstDateStartUtcMs(endDateIst, 'end');
  if (endStartUtcMs < startUtcMs) {
    throw new ValidationError('end date must be on or after start date in IST.', {
      startDateIst,
      endDateIst,
    });
  }

  return {
    preset,
    startDateIst,
    endDateIst,
    startUtcMs,
    endUtcMsExclusive: endStartUtcMs + DAY_MS,
    periodLabel: `${startDateIst} to ${endDateIst} (IST)`,
  };
}

export function isTimestampInIstRange(isoTimestamp: string, range: ResolvedIstDateRange): boolean {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return false;
  return ms >= range.startUtcMs && ms < range.endUtcMsExclusive;
}

export function getIstMonthKey(isoTimestamp: string): string {
  const ms = Date.parse(isoTimestamp);
  const ist = new Date(ms + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getIstWeekKey(isoTimestamp: string): string {
  const ms = Date.parse(isoTimestamp);
  const ist = new Date(ms + IST_OFFSET_MS);
  const utcDay = ist.getUTCDay(); // 0 Sun .. 6 Sat
  const mondayOffset = utcDay === 0 ? -6 : 1 - utcDay;
  const monday = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + mondayOffset));
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, '0')}-${String(
    monday.getUTCDate()
  ).padStart(2, '0')}`;
}
