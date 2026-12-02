import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { ensurePdfFontsRegistered } from './fonts';
import { computePencatatanTotals, type PencatatanRow } from '../logic/pencatatan';

export type PencatatanReportProps = {
  rows: PencatatanRow[];
  feeColumns: string[];
  showPpnCol: boolean;
  showPphCol: boolean;
  periodLabel: string;
  taxLabel: string;
};

// LEGAL landscape (14 in x 8.5 in) = 1008 pt x 612 pt; page paddingHorizontal = 16 pt each side -> 976 pt
// Table outer borderLeftWidth = 0.75 pt -> exact inner grid width = 975.25 pt.
const TABLE_INNER_WIDTH_PT = 975.25;
const CELL_BORDER_COLOR = '#6b7280';
const HEADER_BORDER_COLOR = '#374151';

function fmtNum(n: number): string {
  if (n === 0) return '-';
  const abs = Math.abs(Math.round(n));
  const formatted = abs.toLocaleString('id-ID');
  return n < 0 ? `-${formatted}` : formatted;
}

function fmtDateShort(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '-';
  const [y = '', m = '', d = ''] = iso.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

/**
 * Carlito registers a no-op hyphenation callback globally in fonts.ts,
 * so long unbroken tokens (e.g. "F,PHY,TC,PNBP,HC" or serial numbers) overflow cells.
 * Insert zero-width spaces after separators and inside long unbroken tokens so they wrap cleanly.
 */
function wrapLongText(value: string, maxTokenLen = 12): string {
  if (!value) return value;
  const withSepBreaks = value.replace(/([,/|;:-])(?!\s)/g, '$1\u200B');
  return withSepBreaks
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part) || part.length <= maxTokenLen) {
        return part;
      }
      const chunks: string[] = [];
      for (let i = 0; i < part.length; i += maxTokenLen) {
        chunks.push(part.slice(i, i + maxTokenLen));
      }
      return chunks.join('\u200B');
    })
    .join('');
}

function formatKetDisplay(value: string): string {
  const normalized = value.trim().replace(/\s*,\s*/g, ', ');
  return wrapLongText(normalized || '-', 9);
}

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Carlito',
    fontSize: 6.5,
    paddingTop: 18,
    paddingBottom: 20,
    paddingHorizontal: 16,
    color: '#111827',
  },
  titleBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1f2937',
    paddingBottom: 4,
  },
  titleText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#111827',
  },
  subtitleText: {
    fontSize: 7.5,
    color: '#4b5563',
  },
  table: {
    width: 976,
    borderTopWidth: 0.75,
    borderLeftWidth: 0.75,
    borderColor: HEADER_BORDER_COLOR,
  },
  headerRow: {
    flexDirection: 'row',
    backgroundColor: '#e5e7eb',
    borderBottomWidth: 0.75,
    borderColor: HEADER_BORDER_COLOR,
  },
  headerLeafSingle: {
    borderRightWidth: 0.5,
    borderColor: HEADER_BORDER_COLOR,
    paddingHorizontal: 3,
    paddingVertical: 4,
    justifyContent: 'center',
    alignItems: 'center',
    flexGrow: 0,
    flexShrink: 0,
    overflow: 'hidden',
  },
  headerGroupWrap: {
    flexDirection: 'column',
    flexGrow: 0,
    flexShrink: 0,
  },
  headerGroupTop: {
    width: '100%',
    borderRightWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: HEADER_BORDER_COLOR,
    backgroundColor: '#e5e7eb',
    paddingHorizontal: 3,
    paddingVertical: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerGroupSubRow: {
    width: '100%',
    flexDirection: 'row',
    flexGrow: 1,
    backgroundColor: '#f3f4f6',
  },
  headerSubCell: {
    borderRightWidth: 0.5,
    borderColor: HEADER_BORDER_COLOR,
    paddingHorizontal: 2.5,
    paddingVertical: 3,
    justifyContent: 'center',
    alignItems: 'center',
    flexGrow: 0,
    flexShrink: 0,
    overflow: 'hidden',
  },
  dataRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderColor: CELL_BORDER_COLOR,
  },
  dataRowAlt: {
    backgroundColor: '#f9fafb',
  },
  totalRow: {
    flexDirection: 'row',
    backgroundColor: '#e5e7eb',
    borderBottomWidth: 0.75,
    borderColor: HEADER_BORDER_COLOR,
  },
  cell: {
    borderRightWidth: 0.5,
    borderColor: CELL_BORDER_COLOR,
    paddingHorizontal: 3,
    paddingVertical: 3,
    justifyContent: 'center',
    flexGrow: 0,
    flexShrink: 0,
    overflow: 'hidden',
  },
  totalCell: {
    borderRightWidth: 0.5,
    borderColor: HEADER_BORDER_COLOR,
    paddingHorizontal: 3,
    paddingVertical: 3.5,
    justifyContent: 'center',
    flexGrow: 0,
    flexShrink: 0,
    overflow: 'hidden',
  },
  thText: {
    fontWeight: 'bold',
    fontSize: 6,
    textAlign: 'center',
  },
  tdText: {
    fontSize: 6,
  },
  tdCenter: {
    fontSize: 6,
    textAlign: 'center',
  },
  tdKet: {
    fontSize: 8.5,
    lineHeight: 1.3,
    textAlign: 'center',
  },
  tdRight: {
    fontSize: 6,
    textAlign: 'right',
  },
  tdBoldRight: {
    fontSize: 6,
    fontWeight: 'bold',
    textAlign: 'right',
  },
  tdBoldCenter: {
    fontSize: 6,
    fontWeight: 'bold',
    textAlign: 'center',
  },
});

export function PencatatanReportDocument({
  rows,
  feeColumns,
  showPpnCol,
  showPphCol,
  periodLabel,
  taxLabel,
}: PencatatanReportProps) {
  ensurePdfFontsRegistered();

  const totals = computePencatatanTotals(rows, feeColumns);
  const feeColCount = feeColumns.length + (showPpnCol ? 1 : 0) + (showPphCol ? 1 : 0);
  const wFeeWeight = feeColCount > 8 ? 4.8 : 5.6;

  const baseWeights = {
    wo: 4.4,
    cert: 5.5,
    tglPel: 4.8,
    invNo: 4.4,
    invDate: 4.2,
    cust: 6.8,
    shipper: 7.0,
    dest: 5.5,
    ket: 5.4,
    c20: 2.1,
    c40: 2.1,
    lcl: 2.3,
    noCont: 6.8,
    tbk: 4.8,
    total: 6.2,
  };

  const totalWeight =
    Object.values(baseWeights).reduce((sum, w) => sum + w, 0) + feeColCount * wFeeWeight;

  const toPt = (weight: number): number => (weight / totalWeight) * TABLE_INNER_WIDTH_PT;

  const w = {
    wo: toPt(baseWeights.wo),
    cert: toPt(baseWeights.cert),
    tglPel: toPt(baseWeights.tglPel),
    invNo: toPt(baseWeights.invNo),
    invDate: toPt(baseWeights.invDate),
    cust: toPt(baseWeights.cust),
    shipper: toPt(baseWeights.shipper),
    dest: toPt(baseWeights.dest),
    ket: toPt(baseWeights.ket),
    c20: toPt(baseWeights.c20),
    c40: toPt(baseWeights.c40),
    lcl: toPt(baseWeights.lcl),
    noCont: toPt(baseWeights.noCont),
    tbk: toPt(baseWeights.tbk),
    fee: toPt(wFeeWeight),
    total: toPt(baseWeights.total),
  };

  const wInvoiceGroup = w.invNo + w.invDate;
  const wContainerGroup = w.c20 + w.c40 + w.lcl + w.noCont;
  const wFeesGroup = feeColCount * w.fee;
  const wTotalLabelSpan =
    w.wo + w.cert + w.tglPel + w.invNo + w.invDate + w.cust + w.shipper + w.dest + w.ket;
  const wContTailSpan = w.noCont + w.tbk;

  return (
    <Document title={`Laporan Pencatatan ${periodLabel} ${taxLabel}`}>
      <Page size="LEGAL" orientation="landscape" style={styles.page}>
        <View style={styles.titleBar} fixed>
          <View>
            <Text style={styles.titleText}>
              REKAP PENCATATAN INVOICE — {periodLabel.toUpperCase()} ({taxLabel.toUpperCase()})
            </Text>
          </View>
          <Text style={styles.subtitleText}>Total Transaksi: {rows.length} invoice</Text>
        </View>

        <View style={styles.table}>
          {/* Unified 2-tier Header: single columns span full height; grouped columns share exact parent width */}
          <View style={styles.headerRow} fixed>
            <View style={[styles.headerLeafSingle, { width: w.wo }]}>
              <Text style={styles.thText}>WO</Text>
            </View>
            <View style={[styles.headerLeafSingle, { width: w.cert }]}>
              <Text style={styles.thText}>NO SERTIFIKAT</Text>
            </View>
            <View style={[styles.headerLeafSingle, { width: w.tglPel }]}>
              <Text style={styles.thText}>TGL{'\n'}PELAKSANAAN</Text>
            </View>

            <View style={[styles.headerGroupWrap, { width: wInvoiceGroup }]}>
              <View style={styles.headerGroupTop}>
                <Text style={styles.thText}>INVOICE</Text>
              </View>
              <View style={styles.headerGroupSubRow}>
                <View style={[styles.headerSubCell, { width: w.invNo }]}>
                  <Text style={styles.thText}>NO</Text>
                </View>
                <View style={[styles.headerSubCell, { width: w.invDate }]}>
                  <Text style={styles.thText}>TANGGAL</Text>
                </View>
              </View>
            </View>

            <View style={[styles.headerLeafSingle, { width: w.cust }]}>
              <Text style={styles.thText}>CUSTOMER</Text>
            </View>
            <View style={[styles.headerLeafSingle, { width: w.shipper }]}>
              <Text style={styles.thText}>SHIPPER</Text>
            </View>
            <View style={[styles.headerLeafSingle, { width: w.dest }]}>
              <Text style={styles.thText}>DESTINATION</Text>
            </View>
            <View style={[styles.headerLeafSingle, { width: w.ket }]}>
              <Text style={styles.thText}>KET</Text>
            </View>

            <View style={[styles.headerGroupWrap, { width: wContainerGroup }]}>
              <View style={styles.headerGroupTop}>
                <Text style={styles.thText}>CONTAINER</Text>
              </View>
              <View style={styles.headerGroupSubRow}>
                <View style={[styles.headerSubCell, { width: w.c20 }]}>
                  <Text style={styles.thText}>20&apos;</Text>
                </View>
                <View style={[styles.headerSubCell, { width: w.c40 }]}>
                  <Text style={styles.thText}>40&apos;</Text>
                </View>
                <View style={[styles.headerSubCell, { width: w.lcl }]}>
                  <Text style={styles.thText}>LCL</Text>
                </View>
                <View style={[styles.headerSubCell, { width: w.noCont }]}>
                  <Text style={styles.thText}>NO. CONTAINER</Text>
                </View>
              </View>
            </View>

            <View style={[styles.headerLeafSingle, { width: w.tbk }]}>
              <Text style={styles.thText}>TBK</Text>
            </View>

            {feeColCount > 0 ? (
              <View style={[styles.headerGroupWrap, { width: wFeesGroup }]}>
                <View style={styles.headerGroupTop}>
                  <Text style={styles.thText}>JENIS BIAYA</Text>
                </View>
                <View style={styles.headerGroupSubRow}>
                  {feeColumns.map((col) => (
                    <View key={col} style={[styles.headerSubCell, { width: w.fee }]}>
                      <Text style={styles.thText}>{wrapLongText(col.toUpperCase(), 14)}</Text>
                    </View>
                  ))}
                  {showPpnCol ? (
                    <View style={[styles.headerSubCell, { width: w.fee }]}>
                      <Text style={styles.thText}>PPN</Text>
                    </View>
                  ) : null}
                  {showPphCol ? (
                    <View style={[styles.headerSubCell, { width: w.fee }]}>
                      <Text style={styles.thText}>PPH</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}

            <View style={[styles.headerGroupWrap, { width: w.total }]}>
              <View style={styles.headerGroupTop}>
                <Text style={styles.thText}>TOTAL</Text>
              </View>
              <View style={styles.headerGroupSubRow}>
                <View style={[styles.headerSubCell, { width: w.total }]}>
                  <Text style={styles.thText}>TAGIHAN</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Data Rows */}
          {rows.map((row, idx) => (
            <View
              key={row.id}
              wrap={false}
              style={idx % 2 === 1 ? [styles.dataRow, styles.dataRowAlt] : styles.dataRow}
            >
              <View style={[styles.cell, { width: w.wo }]}>
                <Text style={styles.tdCenter}>{wrapLongText(row.wo || '-')}</Text>
              </View>
              <View style={[styles.cell, { width: w.cert }]}>
                <Text style={styles.tdCenter}>{wrapLongText(row.noSertifikat || '-')}</Text>
              </View>
              <View style={[styles.cell, { width: w.tglPel }]}>
                <Text style={styles.tdCenter}>{fmtDateShort(row.tanggalPelaksanaan)}</Text>
              </View>
              <View style={[styles.cell, { width: w.invNo, alignItems: 'center' }]}>
                <Text style={styles.tdCenter}>{wrapLongText(row.invoiceNo)}</Text>
                {row.isRevised ? (
                  <View
                    style={{
                      marginTop: 1.5,
                      backgroundColor: '#dc2626',
                      borderRadius: 2,
                      paddingHorizontal: 3,
                      paddingVertical: 1,
                    }}
                  >
                    <Text style={{ fontSize: 5, fontWeight: 'bold', color: '#ffffff' }}>
                      REVISI
                    </Text>
                  </View>
                ) : null}
              </View>
              <View style={[styles.cell, { width: w.invDate }]}>
                <Text style={styles.tdCenter}>{fmtDateShort(row.invoiceDate)}</Text>
              </View>
              <View style={[styles.cell, { width: w.cust }]}>
                <Text style={styles.tdText}>{wrapLongText(row.customer || '-', 16)}</Text>
              </View>
              <View style={[styles.cell, { width: w.shipper }]}>
                <Text style={styles.tdText}>{wrapLongText(row.shipper || '-', 16)}</Text>
              </View>
              <View style={[styles.cell, { width: w.dest }]}>
                <Text style={styles.tdText}>{wrapLongText(row.destination || '-', 14)}</Text>
              </View>
              <View style={[styles.cell, { width: w.ket }]}>
                <Text style={styles.tdKet}>{formatKetDisplay(row.ket)}</Text>
              </View>
              <View style={[styles.cell, { width: w.c20 }]}>
                <Text style={styles.tdCenter}>{row.count20 > 0 ? String(row.count20) : ''}</Text>
              </View>
              <View style={[styles.cell, { width: w.c40 }]}>
                <Text style={styles.tdCenter}>{row.count40 > 0 ? String(row.count40) : ''}</Text>
              </View>
              <View style={[styles.cell, { width: w.lcl }]}>
                <Text style={styles.tdCenter}>{row.countLcl > 0 ? String(row.countLcl) : ''}</Text>
              </View>
              <View style={[styles.cell, { width: w.noCont }]}>
                <Text style={styles.tdText}>{wrapLongText(row.noContainer || '-', 14)}</Text>
              </View>
              <View style={[styles.cell, { width: w.tbk }]}>
                <Text style={styles.tdText}>{wrapLongText(row.tbk || '', 12)}</Text>
              </View>
              {feeColumns.map((col) => (
                <View key={col} style={[styles.cell, { width: w.fee }]}>
                  <Text style={styles.tdRight}>{fmtNum(row.fees[col] ?? 0)}</Text>
                </View>
              ))}
              {showPpnCol ? (
                <View style={[styles.cell, { width: w.fee }]}>
                  <Text style={styles.tdRight}>{fmtNum(row.ppnAmount)}</Text>
                </View>
              ) : null}
              {showPphCol ? (
                <View style={[styles.cell, { width: w.fee }]}>
                  <Text style={styles.tdRight}>
                    {row.pphAmount !== 0 ? fmtNum(-row.pphAmount) : '-'}
                  </Text>
                </View>
              ) : null}
              <View style={[styles.cell, { width: w.total }]}>
                <Text style={styles.tdBoldRight}>{fmtNum(row.grandTotal)}</Text>
              </View>
            </View>
          ))}

          {/* Summary Total Row */}
          <View style={styles.totalRow} wrap={false}>
            <View style={[styles.totalCell, { width: wTotalLabelSpan }]}>
              <Text style={styles.tdBoldCenter}>TOTAL</Text>
            </View>
            <View style={[styles.totalCell, { width: w.c20 }]}>
              <Text style={styles.tdBoldCenter}>{totals.count20 || ''}</Text>
            </View>
            <View style={[styles.totalCell, { width: w.c40 }]}>
              <Text style={styles.tdBoldCenter}>{totals.count40 || ''}</Text>
            </View>
            <View style={[styles.totalCell, { width: w.lcl }]}>
              <Text style={styles.tdBoldCenter}>{totals.countLcl || ''}</Text>
            </View>
            <View style={[styles.totalCell, { width: wContTailSpan }]} />
            {feeColumns.map((col) => (
              <View key={col} style={[styles.totalCell, { width: w.fee }]}>
                <Text style={styles.tdBoldRight}>{fmtNum(totals.fees[col] ?? 0)}</Text>
              </View>
            ))}
            {showPpnCol ? (
              <View style={[styles.totalCell, { width: w.fee }]}>
                <Text style={styles.tdBoldRight}>{fmtNum(totals.ppnAmount)}</Text>
              </View>
            ) : null}
            {showPphCol ? (
              <View style={[styles.totalCell, { width: w.fee }]}>
                <Text style={styles.tdBoldRight}>
                  {totals.pphAmount !== 0 ? fmtNum(-totals.pphAmount) : '-'}
                </Text>
              </View>
            ) : null}
            <View style={[styles.totalCell, { width: w.total }]}>
              <Text style={styles.tdBoldRight}>{fmtNum(totals.grandTotal)}</Text>
            </View>
          </View>
        </View>
      </Page>
    </Document>
  );
}
