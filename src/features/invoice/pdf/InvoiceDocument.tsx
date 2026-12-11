import React from 'react';
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
  type DocumentProps,
} from '@react-pdf/renderer';
import { TEMPLATE_LABELS } from '../constants';
import type { InvoiceView } from '../types';
import { type ColumnLetter, spanWidthNumber, spanWidthPercent } from './columns';
import { ensurePdfFontsRegistered } from './fonts';
import { breakAtSeparators } from './breakAtSeparators';
import {
  LETTERHEAD_IMAGE_SRC,
  LETTERHEAD_SOURCE_HEIGHT_PT,
  LETTERHEAD_SOURCE_WIDTH_PT,
  STAMP_HEIGHT_PT,
  STAMP_IMAGE_SRC,
  STAMP_OFFSET_X_PT,
  STAMP_WIDTH_PT,
} from './stationery';

ensurePdfFontsRegistered();

const ROW_UNIT_PT = 15;
const QTY_COLUMN_F_MAX_CHARS = 3;
// Column I fits "Rp" + up to 9 chars (e.g. "1.000.000") at 11pt; longer prices
// ("10.000.000", "430.419.000") borrow the empty column J for every fee row so
// the price column stays aligned.
const PRICE_COLUMN_I_MAX_CHARS = 9;
// Empty columns J..K (15.5%) are the slack that long values borrow from.
const FREE_SLACK_PERCENT = spanWidthNumber('J', 'K');
const PRICE_EXTRA_PERCENT = spanWidthNumber('J');
// Conservative estimate for Carlito 11pt on the narrowest content width (A4).
const CHAR_WIDTH_PT = 5.6;
const DESCRIPTION_QTY_GAP_PT = 8;
const PAGE_SIDE_PADDING_PT = 50.4;
const CONTENT_WIDTH_PT = 595.28 - 2 * PAGE_SIDE_PADDING_PT;
const PAGE_WIDTH_PT: Record<'LEGAL' | 'A4', number> = { LEGAL: 612, A4: 595.28 };
// A container / seal grid shares the E..L value width between its columns. An entry wider than
// its column (minus a gap to the next one) is broken after a separator (breakAtSeparators).
const GRID_COLUMN_GAP_PT = 4;
const DETAIL_VALUE_WIDTH_PT = (CONTENT_WIDTH_PT * spanWidthNumber('E', 'L')) / 100;

function renderValueGrid(blocks: string[][][], fontSize: number) {
  return blocks.map((rows, b) => (
    <View key={`block-${b}`} style={b > 0 ? { marginTop: ROW_UNIT_PT } : undefined}>
      {rows.map((cells, r) => (
        <View key={`row-${r}`} style={{ flexDirection: 'row' }}>
          {cells.map((cell, c) => (
            <View key={`cell-${c}`} style={{ width: `${100 / cells.length}%` }}>
              <Text style={{ fontSize }}>
                {breakAtSeparators(
                  cell,
                  DETAIL_VALUE_WIDTH_PT / cells.length - GRID_COLUMN_GAP_PT,
                  fontSize,
                )}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  ));
}

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Carlito',
    fontSize: 11,
    color: '#000000',
    paddingLeft: PAGE_SIDE_PADDING_PT, // 0.7 in
    paddingRight: PAGE_SIDE_PADDING_PT,
    paddingBottom: 54, // 0.75 in
    lineHeight: 1.25,
  },
  row: {
    flexDirection: 'row',
    minHeight: ROW_UNIT_PT,
    alignItems: 'baseline',
  },
  bold: {
    fontWeight: 'bold',
  },
  centerText: {
    textAlign: 'center',
  },
  accountingCell: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  descriptionWithQty: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingRight: 2,
  },
  currencySymbol: {
    flexShrink: 0,
    marginRight: 3,
  },
  totalOuterBox: {
    borderTopWidth: 0.75,
    borderTopColor: '#000000',
    borderBottomWidth: 0.75,
    borderBottomColor: '#000000',
    paddingBottom: 1.5,
  },
  totalInnerBox: {
    borderBottomWidth: 0.75,
    borderBottomColor: '#000000',
    paddingTop: 1,
    paddingBottom: 1,
  },
});

function Cell({
  from,
  to = from,
  extra = 0,
  children,
}: {
  from: ColumnLetter;
  to?: ColumnLetter;
  /** Percent added to (or, if negative, removed from) the column span. */
  extra?: number;
  children?: React.ReactNode;
}) {
  const width =
    extra === 0 ? spanWidthPercent(from, to) : `${(spanWidthNumber(from, to) + extra).toFixed(2)}%`;
  return <View style={{ width }}>{children}</View>;
}

/**
 * Extra width (percent) the description+qty area (E..F) needs so a long qty
 * does not overlap its description. Every fee row shifts by the same amount
 * so the X / unit / price columns stay aligned.
 */
function qtyExtraPercent(view: InvoiceView, maxExtra: number): number {
  let neededPt = 0;
  for (const fee of view.feeRows) {
    if (fee.kind === 'heading' || fee.qtyPrefix) continue;
    if (fee.qtyText.length <= QTY_COLUMN_F_MAX_CHARS) continue;
    const pt =
      (fee.description.length + fee.qtyText.length) * CHAR_WIDTH_PT + DESCRIPTION_QTY_GAP_PT;
    neededPt = Math.max(neededPt, pt);
  }
  const neededPercent = (neededPt / CONTENT_WIDTH_PT) * 100 - spanWidthNumber('E', 'F');
  return Math.min(Math.max(0, neededPercent), maxExtra);
}

function Spacer({ units }: { units: number }) {
  if (units <= 0) {
    return null;
  }
  return <View style={{ height: units * ROW_UNIT_PT }} />;
}

function AccountingAmount({ value, fontSize = 11 }: { value: string; fontSize?: number }) {
  return (
    <View style={styles.accountingCell}>
      <Text style={[styles.currencySymbol, { fontSize }]}>Rp</Text>
      <Text style={{ fontSize, flexShrink: 0 }}>{value}</Text>
    </View>
  );
}

export function InvoiceDocument({
  view,
}: {
  view: InvoiceView;
}): React.ReactElement<DocumentProps> {
  const paddingTop = 54 + view.page.letterheadUnits * ROW_UNIT_PT;
  const messrsRowCount = Math.max(4, view.header.messrs.length);
  const priceExtra = view.feeRows.some((fee) => fee.priceText.length > PRICE_COLUMN_I_MAX_CHARS)
    ? PRICE_EXTRA_PERCENT
    : 0;
  // Keep 1% of the free J..K slack so the price never touches column L.
  const qtyExtra = qtyExtraPercent(view, FREE_SLACK_PERCENT - priceExtra - 1);
  const slackLeft = -(qtyExtra + priceExtra);
  const { letterheadAndStamp } = view.page;
  const pageWidth = PAGE_WIDTH_PT[view.page.size];
  const letterheadHeight = (LETTERHEAD_SOURCE_HEIGHT_PT * pageWidth) / LETTERHEAD_SOURCE_WIDTH_PT;
  const signerColumnLeft =
    ((pageWidth - 2 * PAGE_SIDE_PADDING_PT) * spanWidthNumber('A', 'G')) / 100;

  return (
    <Document>
      <Page size={view.page.size} style={[styles.page, { paddingTop }]}>
        {letterheadAndStamp ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image is not an HTML img
          <Image
            src={LETTERHEAD_IMAGE_SRC}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: pageWidth,
              height: letterheadHeight,
            }}
          />
        ) : null}

        {Array.from({ length: messrsRowCount }, (_, idx) => {
          const line = view.header.messrs[idx] ?? '';
          return (
            <View key={`messrs-${idx}`} style={styles.row}>
              <Cell from="A">
                {idx === 0 ? <Text style={{ fontSize: 11 }}>{TEMPLATE_LABELS.messrs}</Text> : null}
              </Cell>
              {idx === 0 ? (
                <>
                  <Cell from="B" to="J">
                    <Text style={[styles.bold, { fontSize: 12 }]}>{line}</Text>
                  </Cell>
                  <Cell from="K" to="L">
                    <Text style={[styles.bold, { fontSize: 12 }]}>{view.header.numberText}</Text>
                  </Cell>
                </>
              ) : idx === 1 ? (
                <>
                  <Cell from="B" to="J">
                    <Text style={[styles.bold, { fontSize: 12 }]}>{line}</Text>
                  </Cell>
                  <Cell from="K">
                    <Text style={{ fontSize: 11 }}>{view.header.place}</Text>
                  </Cell>
                  <Cell from="L">
                    <Text style={{ fontSize: 11 }}>{view.header.dateText}</Text>
                  </Cell>
                </>
              ) : (
                <Cell from="B" to="L">
                  <Text style={[styles.bold, { fontSize: 12 }]}>{line}</Text>
                </Cell>
              )}
            </View>
          );
        })}

        <Spacer units={1} />

        {view.detailRows.map((row) => (
          <React.Fragment key={row.key}>
            <View style={styles.row}>
              <Cell from="A" to="C">
                {row.label ? <Text style={{ fontSize: row.labelSize }}>{row.label}</Text> : null}
              </Cell>
              <Cell from="D">{row.label ? <Text style={{ fontSize: 11 }}>:</Text> : null}</Cell>
              {row.extra ? (
                <>
                  <Cell from="E" to="G">
                    <Text style={{ fontSize: row.valueSize }}>{row.valueLines[0] ?? ''}</Text>
                  </Cell>
                  <Cell from="H" to="L">
                    <Text style={{ fontSize: row.valueSize }}>{row.extra.text}</Text>
                  </Cell>
                </>
              ) : (
                <Cell from="E" to="L">
                  {row.valueGrid
                    ? renderValueGrid(row.valueGrid, row.valueSize)
                    : row.valueLines.map((line, i) => (
                        <Text key={`${row.key}-${i}`} style={{ fontSize: row.valueSize }}>
                          {line}
                        </Text>
                      ))}
                </Cell>
              )}
            </View>
            <Spacer units={row.gapAfter} />
          </React.Fragment>
        ))}

        <View style={styles.row}>
          <Cell from="A" to="C">
            <Text style={{ fontSize: 11 }}>{TEMPLATE_LABELS.ourFee}</Text>
          </Cell>
          <Cell from="D">
            <Text style={{ fontSize: 11 }}>:</Text>
          </Cell>
          <Cell from="E" to="L">
            {view.ourFeeTitle ? <Text style={{ fontSize: 11 }}>{view.ourFeeTitle}</Text> : null}
          </Cell>
        </View>

        {view.feeRows.map((fee, idx) => {
          if (fee.kind === 'heading') {
            return (
              <View key={`fee-${idx}`} style={styles.row}>
                <Cell from="A" to="D" />
                <Cell from="E" to="L">
                  <Text style={{ fontSize: 11 }}>{fee.description}</Text>
                </Cell>
              </View>
            );
          }

          return (
            <View key={`fee-${idx}`} style={styles.row}>
              <Cell from="A" to="D" />
              {fee.qtyPrefix ? (
                <Cell from="E" to="F" extra={qtyExtra}>
                  <Text style={{ fontSize: 11, textAlign: 'right', paddingRight: 6 }}>
                    {`${fee.qtyPrefix} ${fee.qtyText}`}
                  </Text>
                </Cell>
              ) : fee.qtyText.length > QTY_COLUMN_F_MAX_CHARS ? (
                <Cell from="E" to="F" extra={qtyExtra}>
                  <View style={styles.descriptionWithQty}>
                    <Text style={{ fontSize: 11 }}>{fee.description}</Text>
                    <Text style={{ fontSize: 11 }}>{fee.qtyText}</Text>
                  </View>
                </Cell>
              ) : (
                <>
                  <Cell from="E" extra={qtyExtra}>
                    <Text style={{ fontSize: 11 }}>{fee.description}</Text>
                  </Cell>
                  <Cell from="F">
                    <Text style={[styles.centerText, { fontSize: 11 }]}>{fee.qtyText}</Text>
                  </Cell>
                </>
              )}
              <Cell from="G">
                <Text style={[styles.centerText, { fontSize: 11 }]}>{fee.qtyText ? 'X' : ''}</Text>
              </Cell>
              <Cell from="H">
                <Text style={{ fontSize: 11 }}>{fee.unitLabel}</Text>
              </Cell>
              <Cell from="I" extra={priceExtra}>
                <AccountingAmount value={fee.priceText} fontSize={11} />
              </Cell>
              <Cell from="J" to="K" extra={slackLeft} />
              <Cell from="L">
                <AccountingAmount value={fee.amountText} fontSize={11} />
              </Cell>
            </View>
          );
        })}

        <Spacer units={1} />

        <View style={styles.row}>
          <Cell from="A" to="I" />
          <Cell from="J" to="K">
            <Text style={[styles.bold, { fontSize: 12 }]}>{view.total.labelText}</Text>
          </Cell>
          <Cell from="L">
            <View style={styles.totalOuterBox}>
              <View style={styles.totalInnerBox}>
                <View style={styles.accountingCell}>
                  <Text style={[styles.bold, { fontSize: 12 }]}>Rp</Text>
                  <Text style={[styles.bold, { fontSize: 12 }]}>{view.total.amountText}</Text>
                </View>
              </View>
            </View>
          </Cell>
        </View>

        <Spacer units={1} />

        <View style={styles.row}>
          <Cell from="A" to="B" />
          <Cell from="C">
            <Text style={{ fontSize: 10 }}>{TEMPLATE_LABELS.say}</Text>
          </Cell>
          <Cell from="D">
            <Text style={{ fontSize: 10 }}>:</Text>
          </Cell>
          <Cell from="E" to="L">
            <Text style={{ fontSize: 10 }}>{view.say}</Text>
          </Cell>
        </View>

        <Spacer units={2} />

        {/* The stamp belongs with the signer lines: never split them over two pages. */}
        <View
          wrap={!letterheadAndStamp}
          style={
            letterheadAndStamp
              ? { position: 'relative', minHeight: 2 * ROW_UNIT_PT + STAMP_HEIGHT_PT }
              : undefined
          }
        >
          <View style={styles.row}>
            <Cell from="A" to="G">
              <Text style={{ fontSize: 11 }}>{view.footer.documentCode}</Text>
            </Cell>
            <Cell from="H" to="L">
              <Text style={[styles.bold, { fontSize: 12 }]}>
                {view.footer.signerLines[0] ?? ''}
              </Text>
            </Cell>
          </View>
          <View style={styles.row}>
            <Cell from="A" to="G">
              <Text style={{ fontSize: 10 }}>{view.footer.initials}</Text>
            </Cell>
            <Cell from="H" to="L">
              <Text style={[styles.bold, { fontSize: 12 }]}>
                {view.footer.signerLines[1] ?? ''}
              </Text>
            </Cell>
          </View>

          {view.bank.rows.length > 0 ? (
            <>
              <Spacer units={1} />

              <View style={styles.row}>
                <Cell from="A" />
                <Cell from="B" to="L">
                  <Text style={{ fontSize: 11 }}>{TEMPLATE_LABELS.paymentSentTo}</Text>
                </Cell>
              </View>

              {view.bank.rows.map((bankRow) => (
                <View key={bankRow.label} style={styles.row}>
                  <Cell from="A" />
                  <Cell from="B" to="C">
                    <Text style={{ fontSize: 11 }}>{bankRow.label}</Text>
                  </Cell>
                  <Cell from="D">
                    <Text style={{ fontSize: 11 }}>:</Text>
                  </Cell>
                  <Cell from="E" to="L">
                    <Text style={{ fontSize: 11 }}>{bankRow.value}</Text>
                  </Cell>
                </View>
              ))}
            </>
          ) : null}

          {letterheadAndStamp ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image is not an HTML img
            <Image
              src={STAMP_IMAGE_SRC}
              style={{
                position: 'absolute',
                top: 2 * ROW_UNIT_PT,
                left: signerColumnLeft + STAMP_OFFSET_X_PT,
                width: STAMP_WIDTH_PT,
                height: STAMP_HEIGHT_PT,
              }}
            />
          ) : null}
        </View>
      </Page>
    </Document>
  );
}
