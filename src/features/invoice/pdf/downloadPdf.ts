'use client';

import { pdf } from '@react-pdf/renderer';
import { InvoiceDocument } from './InvoiceDocument';
import type { InvoiceView } from '../types';

function sanitizeFilePart(value: string): string {
  return value.trim().replace(/[^A-Za-z0-9._-]/g, '_') || 'draft';
}

export async function downloadInvoicePdf(
  view: InvoiceView,
  invoiceNumber: string,
  referenceNumber: string,
): Promise<void> {
  const blob = await pdf(InvoiceDocument({ view })).toBlob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Invoice_${sanitizeFilePart(invoiceNumber)}_${sanitizeFilePart(referenceNumber)}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
