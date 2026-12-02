import type { CertificateDateLocale } from '../types';

const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTHS_ID = [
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

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

export function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12) {
    return null;
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

export function isValidIsoDate(iso: string): boolean {
  return parseIsoDate(iso) !== null;
}

export function formatLongDate(iso: string, locale: CertificateDateLocale = 'en'): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) {
    return '';
  }
  const months = locale === 'id' ? MONTHS_ID : MONTHS_EN;
  const monthName = months[parsed.month - 1];
  if (!monthName) {
    return '';
  }
  return `${monthName} ${parsed.day}, ${parsed.year}`;
}

const SHORT_MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatShortDate(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) {
    return '';
  }
  const monthName = SHORT_MONTHS_EN[parsed.month - 1];
  if (!monthName) {
    return '';
  }
  const shortYear = String(parsed.year % 100).padStart(2, '0');
  return `${parsed.day}-${monthName}-${shortYear}`;
}
