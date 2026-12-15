import { DOCUMENT_CODE_MIDDLE } from '../constants';
import type { CertificateDateLocale, ContainerEntry } from '../types';
import { formatLongDate, parseIsoDate } from './dates';

export function yearCodeFromIsoDate(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) {
    return '';
  }
  return String(parsed.year % 1000).padStart(3, '0');
}

export function buildDocumentCode(
  referenceNumber: string,
  invoiceDate: string,
  override = '',
): string {
  const trimmedOverride = override.trim();
  if (trimmedOverride) {
    return trimmedOverride;
  }
  const ref = referenceNumber.trim();
  const yCode = yearCodeFromIsoDate(invoiceDate);
  if (!ref || !yCode) {
    return '';
  }
  return `${ref}/${DOCUMENT_CODE_MIDDLE}/${yCode}`;
}

function formatSingleContainer(count: number, size: string): string {
  const cleanSize = size.trim().replace(/'$/, '');
  if (!cleanSize) {
    return '';
  }
  if (cleanSize.toUpperCase() === 'LCL') {
    return 'LCL';
  }
  return `${count}X${cleanSize}'`;
}

export function buildConsignmentText(
  containerCount: number,
  containerSize: string,
  override = '',
  extraContainers: ContainerEntry[] = [],
): string {
  const trimmedOverride = override.trim();
  if (trimmedOverride) {
    return trimmedOverride;
  }
  const parts = [
    formatSingleContainer(containerCount, containerSize),
    ...extraContainers.map((c) => formatSingleContainer(c.count, c.size)),
  ].filter(Boolean);
  return parts.join(', ');
}

export function buildCertificateText(
  certificateNumbers: string[],
  certificateDate: string,
  locale: CertificateDateLocale,
): string {
  const numbersText = certificateNumbers
    .map((n) => n.trim())
    .filter(Boolean)
    .join(', ');
  const dateText = formatLongDate(certificateDate, locale).toUpperCase();

  if (numbersText && dateText) {
    return `${numbersText} DATED ${dateText}`;
  }
  if (numbersText) {
    return numbersText;
  }
  if (dateText) {
    return `DATED ${dateText}`;
  }
  return '';
}

export function formatPpnRateLabel(rateBps: number): string {
  return formatTaxRateLabel('PPN', rateBps);
}

export function formatPphRateLabel(rateBps: number): string {
  return formatTaxRateLabel('PPH 23', rateBps);
}

function formatTaxRateLabel(prefix: string, rateBps: number): string {
  const whole = Math.floor(rateBps / 100);
  const frac = rateBps % 100;
  if (frac === 0) {
    return `${prefix} ${whole}%`;
  }
  const decimalStr = String(frac).padStart(2, '0').replace(/0+$/, '');
  return `${prefix} ${whole},${decimalStr}%`;
}
