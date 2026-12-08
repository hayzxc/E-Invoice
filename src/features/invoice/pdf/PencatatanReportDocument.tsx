import React from 'react';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { ensurePdfFontsRegistered } from './fonts';
import { summarizeCustomerRecap, type CustomerRecapEntry } from '../logic/customerRecap';
import { computePencatatanTotals, type PencatatanRow } from '../logic/pencatatan';
import type { ReportBankAccount } from '../logic/reportBankAccounts';
import {
  CELL_PADDING_EM,
  DETAIL_HEADERS,
  fitWords,
  fmtDateShort,
  fmtNum,
  formatKet,
  PAGE_MARGIN_X_PT,
  planPencatatanLayout,
  rowValue,
  totalValue,
  valueHeaderLabel,
  type ValueColumn,
} from './pencatatanLayout';

export type PencatatanReportProps = {
  rows: PencatatanRow[];
  feeColumns: string[];
  showPpnCol: boolean;
  showPphCol: boolean;
  periodLabel: string;
  taxLabel: string;
  /** Printed after the invoice table when the report is filtered by a payment status. */
  customerRecap?: CustomerRecapEntry[];
  /** Accounts printed at the bottom left under the totals; none on an unfiltered report. */
  bankAccounts?: ReportBankAccount[];
};

const TABLE_OUTER_BORDER_PT = 0.75;
const CELL_BORDER_COLOR = '#6b7280';
const HEADER_BORDER_COLOR = '#374151';

const pageStyles = StyleSheet.create({
  page: {
    fontFamily: 'Carlito',
    paddingTop: 18,
    paddingBottom: 20,
    paddingHorizontal: PAGE_MARGIN_X_PT,
    color: '#111827',
  },
  printNote: {
    position: 'absolute',
    bottom: 7,
    left: PAGE_MARGIN_X_PT,
    right: PAGE_MARGIN_X_PT,
    fontSize: 6,
    color: '#6b7280',
    textAlign: 'right',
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
});

/** Table styles scale with the font size the layout picked. */
function tableStyles(f: number) {
  const padX = CELL_PADDING_EM * f;
  const padY = 0.45 * f;
  const fixedCell = { flexGrow: 0, flexShrink: 0, overflow: 'hidden' as const };
  return StyleSheet.create({
    table: {
      borderTopWidth: TABLE_OUTER_BORDER_PT,
      borderLeftWidth: TABLE_OUTER_BORDER_PT,
      borderColor: HEADER_BORDER_COLOR,
    },
    headerRow: {
      flexDirection: 'row',
      backgroundColor: '#e5e7eb',
      borderBottomWidth: 0.75,
      borderColor: HEADER_BORDER_COLOR,
    },
    headerLeaf: {
      ...fixedCell,
      borderRightWidth: 0.5,
      borderColor: HEADER_BORDER_COLOR,
      paddingHorizontal: padX,
      paddingVertical: padY,
      justifyContent: 'center',
      alignItems: 'center',
    },
    headerGroupWrap: { flexDirection: 'column', flexGrow: 0, flexShrink: 0 },
    headerGroupTop: {
      width: '100%',
      borderRightWidth: 0.5,
      borderBottomWidth: 0.5,
      borderColor: HEADER_BORDER_COLOR,
      paddingHorizontal: padX,
      paddingVertical: padY,
      justifyContent: 'center',
      alignItems: 'center',
    },
    headerGroupSubRow: {
      width: '100%',
      flexDirection: 'row',
      flexGrow: 1,
      backgroundColor: '#f3f4f6',
    },
    dataRow: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: CELL_BORDER_COLOR },
    dataRowAlt: { backgroundColor: '#f9fafb' },
    totalRow: {
      flexDirection: 'row',
      backgroundColor: '#e5e7eb',
      borderBottomWidth: 0.75,
      borderColor: HEADER_BORDER_COLOR,
    },
    cell: {
      ...fixedCell,
      borderRightWidth: 0.5,
      borderColor: CELL_BORDER_COLOR,
      paddingHorizontal: padX,
      paddingVertical: padY,
      justifyContent: 'center',
    },
    totalCell: {
      ...fixedCell,
      borderRightWidth: 0.5,
      borderColor: HEADER_BORDER_COLOR,
      paddingHorizontal: padX,
      paddingVertical: padY * 1.2,
      justifyContent: 'center',
    },
    th: { fontSize: f, fontWeight: 'bold', textAlign: 'center' },
    td: { fontSize: f },
    tdCenter: { fontSize: f, textAlign: 'center' },
    tdRight: { fontSize: f, textAlign: 'right' },
    tdBoldRight: { fontSize: f, fontWeight: 'bold', textAlign: 'right' },
    tdBoldCenter: { fontSize: f, fontWeight: 'bold', textAlign: 'center' },
    revisiBadge: {
      marginTop: 0.25 * f,
      backgroundColor: '#dc2626',
      borderRadius: 1.5,
      paddingHorizontal: 0.5 * f,
      paddingVertical: 0.15 * f,
    },
    revisiText: { fontSize: 0.8 * f, fontWeight: 'bold', color: '#ffffff' },
  });
}

const RECAP_FONT_SIZE = 7;
const RECAP_COLUMNS = [
  { key: 'no', width: 24, align: 'center' },
  { key: 'customer', width: 230, align: 'left' },
  { key: 'count', width: 62, align: 'center' },
  { key: 'c20', width: 34, align: 'center' },
  { key: 'c40', width: 34, align: 'center' },
  { key: 'lcl', width: 34, align: 'center' },
  { key: 'total', width: 90, align: 'right' },
] as const;

type RecapColumnKey = (typeof RECAP_COLUMNS)[number]['key'];

const recapStyles = StyleSheet.create({
  section: { marginBottom: 10 },
  title: { fontSize: 9, fontWeight: 'bold', marginBottom: 4 },
  table: {
    alignSelf: 'flex-start',
    borderTopWidth: TABLE_OUTER_BORDER_PT,
    borderLeftWidth: TABLE_OUTER_BORDER_PT,
    borderColor: HEADER_BORDER_COLOR,
  },
  headerRow: { flexDirection: 'row', backgroundColor: '#e5e7eb' },
  row: { flexDirection: 'row' },
  totalRow: { flexDirection: 'row', backgroundColor: '#e5e7eb' },
  cell: {
    borderRightWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: CELL_BORDER_COLOR,
    paddingHorizontal: 3,
    paddingVertical: 2,
    justifyContent: 'center',
  },
  text: { fontSize: RECAP_FONT_SIZE },
  bold: { fontSize: RECAP_FONT_SIZE, fontWeight: 'bold' },
});

function recapCells(values: Record<RecapColumnKey, string>, bold: boolean): React.ReactElement[] {
  return RECAP_COLUMNS.map((column) => (
    <View key={column.key} style={[recapStyles.cell, { width: column.width }]}>
      <Text style={[bold ? recapStyles.bold : recapStyles.text, { textAlign: column.align }]}>
        {values[column.key]}
      </Text>
    </View>
  ));
}

const countCell = (count: number) => (count > 0 ? String(count) : '');

/** Per-customer sums of the server recap; called inline so it stays part of one element tree. */
function renderCustomerRecap(groups: CustomerRecapEntry[], taxLabel: string): React.ReactElement {
  const summary = summarizeCustomerRecap(groups);
  return (
    <View style={recapStyles.section}>
      <Text style={recapStyles.title}>REKAP PER CUSTOMER ({taxLabel.toUpperCase()})</Text>
      <View style={recapStyles.table}>
        <View style={recapStyles.headerRow} wrap={false}>
          {recapCells(
            {
              no: 'NO',
              customer: 'NAMA CUSTOMER',
              count: 'JUMLAH INVOICE',
              c20: "20'",
              c40: "40'",
              lcl: 'LCL',
              total: 'TOTAL TAGIHAN',
            },
            true,
          )}
        </View>
        {groups.map((group, index) => (
          <View key={group.customerKey} style={recapStyles.row} wrap={false}>
            {recapCells(
              {
                no: String(index + 1),
                customer: group.customerName,
                count: String(group.invoiceCount),
                c20: countCell(group.count20),
                c40: countCell(group.count40),
                lcl: countCell(group.countLcl),
                total: fmtNum(group.grandTotal),
              },
              false,
            )}
          </View>
        ))}
        <View style={recapStyles.totalRow} wrap={false}>
          {recapCells(
            {
              no: '',
              customer: `TOTAL (${summary.customerCount} customer)`,
              count: String(summary.invoiceCount),
              c20: countCell(summary.count20),
              c40: countCell(summary.count40),
              lcl: countCell(summary.countLcl),
              total: fmtNum(summary.grandTotal),
            },
            true,
          )}
        </View>
      </View>
    </View>
  );
}

const bankStyles = StyleSheet.create({
  box: {
    alignSelf: 'flex-start',
    marginTop: 6,
    borderWidth: 0.75,
    borderColor: HEADER_BORDER_COLOR,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  title: { fontSize: 7.5, fontWeight: 'bold', marginBottom: 1.5 },
  line: { flexDirection: 'row' },
  label: { fontSize: 7.5, width: 62 },
  value: { fontSize: 7.5 },
  accountNumber: { fontSize: 7.5, fontWeight: 'bold' },
});

/** The bank accounts under the totals; called inline so it stays part of one element tree. */
function renderBankAccounts(accounts: ReportBankAccount[]): React.ReactElement {
  const labelled = accounts.length > 1;
  return (
    <View style={bankStyles.box} wrap={false}>
      <Text style={bankStyles.title}>PEMBAYARAN DITRANSFER KE</Text>
      {accounts.map(({ label, bank }) => (
        <View key={label} style={bankStyles.line}>
          <Text style={bankStyles.label}>{labelled ? `Rek. ${label}` : 'No. Rekening'}</Text>
          <Text style={bankStyles.value}>
            {`: ${bank.bankName} — `}
            <Text style={bankStyles.accountNumber}>{bank.accountNumber}</Text>
            {` a.n. ${bank.accountName}`}
          </Text>
        </View>
      ))}
    </View>
  );
}

function valueKey(column: ValueColumn): string {
  return column.kind === 'fee' ? `fee:${column.label}` : column.kind;
}

export function PencatatanReportDocument({
  rows,
  feeColumns,
  showPpnCol,
  showPphCol,
  periodLabel,
  taxLabel,
  customerRecap,
  bankAccounts,
}: PencatatanReportProps) {
  ensurePdfFontsRegistered();

  const totals = computePencatatanTotals(rows, feeColumns);
  const layout = planPencatatanLayout({ rows, feeColumns, showPpnCol, showPphCol });
  const f = layout.fontSize;
  const w = layout.detail;
  const s = tableStyles(f);

  const fit = (text: string, width: number, bold = false) => fitWords(text, width, f, bold);
  const header = (label: string, width: number) => (
    <Text style={s.th}>{fit(label, width, true)}</Text>
  );
  const leaf = (key: keyof typeof DETAIL_HEADERS) => (
    <View style={[s.headerLeaf, { width: w[key] }]}>{header(DETAIL_HEADERS[key], w[key])}</View>
  );
  const group = (
    title: string,
    cells: ReadonlyArray<{ key: string; width: number; label: string }>,
  ) => {
    const width = cells.reduce((sum, cell) => sum + cell.width, 0);
    return (
      <View style={[s.headerGroupWrap, { width }]}>
        <View style={s.headerGroupTop}>{header(title, width)}</View>
        <View style={s.headerGroupSubRow}>
          {cells.map((cell) => (
            <View key={cell.key} style={[s.headerLeaf, { width: cell.width }]}>
              {header(cell.label, cell.width)}
            </View>
          ))}
        </View>
      </View>
    );
  };

  const feeCells = layout.values.filter((v) => v.column.kind !== 'total');
  const totalCol = layout.values.find((v) => v.column.kind === 'total');

  return (
    <Document title={`Laporan Pencatatan ${periodLabel} ${taxLabel}`}>
      <Page size="LEGAL" orientation="landscape" style={pageStyles.page}>
        <View style={pageStyles.titleBar} fixed>
          <View>
            <Text style={pageStyles.titleText}>
              REKAP PENCATATAN INVOICE — {periodLabel.toUpperCase()} ({taxLabel.toUpperCase()})
            </Text>
          </View>
          <Text style={pageStyles.subtitleText}>Total Transaksi: {rows.length} invoice</Text>
        </View>

        <Text style={pageStyles.printNote} fixed>
          Cetak di kertas Legal, landscape, skala 100% (Actual size), bukan &quot;Fit to page&quot;
        </Text>

        {customerRecap ? renderCustomerRecap(customerRecap, taxLabel) : null}

        <View style={[s.table, { width: layout.tableWidth + TABLE_OUTER_BORDER_PT }]}>
          <View style={s.headerRow} fixed>
            {leaf('wo')}
            {leaf('cert')}
            {leaf('tglPel')}
            {group('INVOICE', [
              { key: 'no', width: w.invNo, label: DETAIL_HEADERS.invNo },
              { key: 'date', width: w.invDate, label: DETAIL_HEADERS.invDate },
            ])}
            {leaf('cust')}
            {leaf('shipper')}
            {leaf('dest')}
            {leaf('ket')}
            {group('CONTAINER', [
              { key: '20', width: w.c20, label: DETAIL_HEADERS.c20 },
              { key: '40', width: w.c40, label: DETAIL_HEADERS.c40 },
              { key: 'lcl', width: w.lcl, label: DETAIL_HEADERS.lcl },
              { key: 'no', width: w.noCont, label: DETAIL_HEADERS.noCont },
            ])}
            {feeCells.length > 0
              ? group(
                  'JENIS BIAYA',
                  feeCells.map((v) => ({
                    key: valueKey(v.column),
                    width: v.width,
                    label: valueHeaderLabel(v.column),
                  })),
                )
              : null}
            {totalCol
              ? group('TOTAL', [{ key: 'total', width: totalCol.width, label: 'TAGIHAN' }])
              : null}
          </View>

          {rows.map((row, idx) => (
            <View
              key={row.id}
              wrap={false}
              style={idx % 2 === 1 ? [s.dataRow, s.dataRowAlt] : s.dataRow}
            >
              <View style={[s.cell, { width: w.wo }]}>
                <Text style={s.tdCenter}>{fit(row.wo || '-', w.wo)}</Text>
              </View>
              <View style={[s.cell, { width: w.cert }]}>
                <Text style={s.tdCenter}>{fit(row.noSertifikat || '-', w.cert)}</Text>
              </View>
              <View style={[s.cell, { width: w.tglPel }]}>
                <Text style={s.tdCenter}>{fmtDateShort(row.tanggalPelaksanaan)}</Text>
              </View>
              <View style={[s.cell, { width: w.invNo, alignItems: 'center' }]}>
                <Text style={s.tdCenter}>{fit(row.invoiceNo, w.invNo)}</Text>
                {row.isRevised ? (
                  <View style={s.revisiBadge}>
                    <Text style={s.revisiText}>REVISI</Text>
                  </View>
                ) : null}
              </View>
              <View style={[s.cell, { width: w.invDate }]}>
                <Text style={s.tdCenter}>{fmtDateShort(row.invoiceDate)}</Text>
              </View>
              <View style={[s.cell, { width: w.cust }]}>
                <Text style={s.td}>{fit(row.customer || '-', w.cust)}</Text>
              </View>
              <View style={[s.cell, { width: w.shipper }]}>
                <Text style={s.td}>{fit(row.shipper || '-', w.shipper)}</Text>
              </View>
              <View style={[s.cell, { width: w.dest }]}>
                <Text style={s.td}>{fit(row.destination || '-', w.dest)}</Text>
              </View>
              <View style={[s.cell, { width: w.ket }]}>
                <Text style={s.tdCenter}>{fit(formatKet(row.ket), w.ket)}</Text>
              </View>
              <View style={[s.cell, { width: w.c20 }]}>
                <Text style={s.tdCenter}>{row.count20 > 0 ? String(row.count20) : ''}</Text>
              </View>
              <View style={[s.cell, { width: w.c40 }]}>
                <Text style={s.tdCenter}>{row.count40 > 0 ? String(row.count40) : ''}</Text>
              </View>
              <View style={[s.cell, { width: w.lcl }]}>
                <Text style={s.tdCenter}>{row.countLcl > 0 ? String(row.countLcl) : ''}</Text>
              </View>
              <View style={[s.cell, { width: w.noCont }]}>
                <Text style={s.td}>{fit(row.noContainer || '-', w.noCont)}</Text>
              </View>
              {layout.values.map(({ column, width }) => (
                <View key={valueKey(column)} style={[s.cell, { width }]}>
                  <Text style={column.kind === 'total' ? s.tdBoldRight : s.tdRight}>
                    {rowValue(row, column)}
                  </Text>
                </View>
              ))}
            </View>
          ))}

          <View style={s.totalRow} wrap={false}>
            <View
              style={[
                s.totalCell,
                {
                  width:
                    w.wo +
                    w.cert +
                    w.tglPel +
                    w.invNo +
                    w.invDate +
                    w.cust +
                    w.shipper +
                    w.dest +
                    w.ket,
                },
              ]}
            >
              <Text style={s.tdBoldCenter}>TOTAL</Text>
            </View>
            <View style={[s.totalCell, { width: w.c20 }]}>
              <Text style={s.tdBoldCenter}>{totals.count20 || ''}</Text>
            </View>
            <View style={[s.totalCell, { width: w.c40 }]}>
              <Text style={s.tdBoldCenter}>{totals.count40 || ''}</Text>
            </View>
            <View style={[s.totalCell, { width: w.lcl }]}>
              <Text style={s.tdBoldCenter}>{totals.countLcl || ''}</Text>
            </View>
            <View style={[s.totalCell, { width: w.noCont }]} />
            {layout.values.map(({ column, width }) => (
              <View key={valueKey(column)} style={[s.totalCell, { width }]}>
                <Text style={s.tdBoldRight}>{totalValue(totals, column)}</Text>
              </View>
            ))}
          </View>
        </View>

        {bankAccounts && bankAccounts.length > 0 ? renderBankAccounts(bankAccounts) : null}
      </Page>
    </Document>
  );
}
