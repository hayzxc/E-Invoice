/**
 * The period filter of the Pencatatan ledger and the calendar arithmetic its controls need.
 * Months are YYYY-MM and dates YYYY-MM-DD strings, both inclusive at each end; strings of one kind
 * compare in calendar order, so plain `<` / `>` decide which end comes first.
 */

export type LedgerPeriod =
  | { mode: 'all' }
  | { mode: 'months'; monthFrom: string; monthTo: string }
  | { mode: 'week'; dateFrom: string; dateTo: string };

export type PeriodMode = LedgerPeriod['mode'];

export type DateRange = { dateFrom: string; dateTo: string };
export type MonthRange = { monthFrom: string; monthTo: string };

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

const pad2 = (value: number) => String(value).padStart(2, '0');

/** YYYY-MM-DD of a date's local calendar day. */
function toLocalIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** YYYY-MM of the local month of `date`. */
export function currentYearMonth(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

/** The Monday–Sunday week, in local time, that contains `date`. */
export function getWeekRangeForDate(date: Date): DateRange {
  // getDay(): Sunday = 0, so Sunday is 6 days after the Monday that starts its week.
  const daysSinceMonday = (date.getDay() + 6) % 7;
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { dateFrom: toLocalIsoDate(monday), dateTo: toLocalIsoDate(sunday) };
}

/** Calendar arithmetic in UTC, so a daylight-saving switch can never skip or repeat a day. */
function addDays(isoDate: string, days: number): string {
  const [year = 0, month = 1, day = 1] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function addMonths(yearMonth: string, months: number): string {
  const [year = 0, month = 1] = yearMonth.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 7);
}

export function shiftDateRangeDays(dateFrom: string, dateTo: string, deltaDays: number): DateRange {
  return { dateFrom: addDays(dateFrom, deltaDays), dateTo: addDays(dateTo, deltaDays) };
}

/** Moves both ends of a month range by `deltaMonths`, keeping its length. */
export function shiftMonthRange(
  monthFrom: string,
  monthTo: string,
  deltaMonths: number,
): MonthRange {
  return { monthFrom: addMonths(monthFrom, deltaMonths), monthTo: addMonths(monthTo, deltaMonths) };
}

type Range = { from: string; to: string };

/**
 * Sets one end of a range as typed into its input. An end moved past the other one pulls the other
 * along, so the range is never reversed. A cleared input (empty value) leaves the range unchanged.
 */
export function editRangeEnd(range: Range, end: 'from' | 'to', value: string): Range {
  if (!value) return range;
  if (end === 'from') {
    return { from: value, to: value > range.to ? value : range.to };
  }
  return { from: value < range.from ? value : range.from, to: value };
}

/** The period a mode switch starts at: the month or Monday–Sunday week containing `today`. */
export function defaultPeriodForMode(mode: PeriodMode, today: Date): LedgerPeriod {
  switch (mode) {
    case 'all':
      return { mode: 'all' };
    case 'months': {
      const month = currentYearMonth(today);
      return { mode: 'months', monthFrom: month, monthTo: month };
    }
    case 'week':
      return { mode: 'week', ...getWeekRangeForDate(today) };
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

function formatMonth(yearMonth: string): string {
  const [year = '', month = ''] = yearMonth.split('-');
  return `${MONTH_NAMES[Number(month) - 1] ?? month} ${year}`;
}

function formatDate(isoDate: string): string {
  const [year = '', month = '', day = ''] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

/** Human label of the period, used in the page heading and the PDF report. */
export function formatPeriodLabel(period: LedgerPeriod): string {
  switch (period.mode) {
    case 'all':
      return 'Semua Periode';
    case 'months':
      return period.monthFrom === period.monthTo
        ? formatMonth(period.monthFrom)
        : `${formatMonth(period.monthFrom)} – ${formatMonth(period.monthTo)}`;
    case 'week':
      return `${formatDate(period.dateFrom)} – ${formatDate(period.dateTo)}`;
    default: {
      const exhaustive: never = period;
      return exhaustive;
    }
  }
}

function shortMonthName(month: string): string {
  return SHORT_MONTH_NAMES[Number(month) - 1] ?? month;
}

function formatShortMonth(yearMonth: string): string {
  const [year = '', month = ''] = yearMonth.split('-');
  return `${shortMonthName(month)} ${year}`;
}

/** `1 – 7 Des 2026`, `30 Nov – 6 Des 2026` or `28 Des 2026 – 3 Jan 2027`. */
function formatShortDateRange(dateFrom: string, dateTo: string): string {
  const [fromYear = '', fromMonth = '', fromDay = ''] = dateFrom.split('-');
  const [toYear = '', toMonth = '', toDay = ''] = dateTo.split('-');
  const end = `${Number(toDay)} ${shortMonthName(toMonth)} ${toYear}`;
  if (fromYear !== toYear) {
    return `${Number(fromDay)} ${shortMonthName(fromMonth)} ${fromYear} – ${end}`;
  }
  if (fromMonth !== toMonth) {
    return `${Number(fromDay)} ${shortMonthName(fromMonth)} – ${end}`;
  }
  return `${Number(fromDay)} – ${end}`;
}

/** Compact label of the period for the filter button. */
export function formatPeriodShortLabel(period: LedgerPeriod): string {
  switch (period.mode) {
    case 'all':
      return 'Semua Periode';
    case 'months':
      return period.monthFrom === period.monthTo
        ? formatShortMonth(period.monthFrom)
        : `${formatShortMonth(period.monthFrom)} – ${formatShortMonth(period.monthTo)}`;
    case 'week':
      return formatShortDateRange(period.dateFrom, period.dateTo);
    default: {
      const exhaustive: never = period;
      return exhaustive;
    }
  }
}

/** Whether two periods cover the same mode and range. */
export function isSamePeriod(a: LedgerPeriod, b: LedgerPeriod): boolean {
  switch (a.mode) {
    case 'all':
      return b.mode === 'all';
    case 'months':
      return b.mode === 'months' && a.monthFrom === b.monthFrom && a.monthTo === b.monthTo;
    case 'week':
      return b.mode === 'week' && a.dateFrom === b.dateFrom && a.dateTo === b.dateTo;
    default: {
      const exhaustive: never = a;
      return exhaustive;
    }
  }
}
