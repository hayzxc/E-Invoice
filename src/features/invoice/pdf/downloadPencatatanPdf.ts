'use client';

import { pdf } from '@react-pdf/renderer';
import { PencatatanReportDocument, type PencatatanReportProps } from './PencatatanReportDocument';

function sanitizePart(value: string): string {
  return value.trim().replace(/[^A-Za-z0-9._-]/g, '_') || 'semua';
}

export async function downloadPencatatanPdf(props: PencatatanReportProps): Promise<void> {
  const blob = await pdf(PencatatanReportDocument(props)).toBlob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Rekap_Pencatatan_${sanitizePart(props.periodLabel)}_${sanitizePart(props.taxLabel)}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
