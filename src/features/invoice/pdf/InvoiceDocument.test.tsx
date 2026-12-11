import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { TEMPLATE_LABELS } from '../constants';
import { createDefaultSettings } from '../defaults';
import { buildInvoiceView } from '../logic/viewModel';
import { ALPHA_AGRO_SAMPLE } from '../samples';
import { InvoiceDocument } from './InvoiceDocument';

function collectText(node: ReactNode): string[] {
  if (typeof node === 'string' || typeof node === 'number') {
    return [String(node)];
  }
  if (Array.isArray(node)) {
    return node.flatMap(collectText);
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return collectText(node.props.children);
  }
  return [];
}

const settings = createDefaultSettings();

describe('InvoiceDocument bank block', () => {
  it('prints the payment heading with the bank details', () => {
    const texts = collectText(
      InvoiceDocument({ view: buildInvoiceView(ALPHA_AGRO_SAMPLE, settings) }),
    );

    expect(texts).toContain(TEMPLATE_LABELS.paymentSentTo);
  });

  it('leaves out the payment heading when there are no bank details', () => {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, bank: { bankName: '', accountName: '', accountNumber: '' } },
      settings,
    );

    expect(collectText(InvoiceDocument({ view }))).not.toContain(TEMPLATE_LABELS.paymentSentTo);
  });
});

function findElements(
  node: ReactNode,
  predicate: (element: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) {
    return node.flatMap((child) => findElements(child, predicate));
  }
  if (!isValidElement<Record<string, unknown>>(node)) {
    return [];
  }
  const own = predicate(node) ? [node] : [];
  return [...own, ...findElements(node.props.children as ReactNode, predicate)];
}

function spanCells(document: ReactNode, from: string, to: string) {
  return findElements(
    document,
    (element) => element.props.from === from && element.props.to === to,
  );
}

describe('InvoiceDocument bulk quantity layout', () => {
  const baseLine = ALPHA_AGRO_SAMPLE.lines[0];
  if (!baseLine) {
    throw new Error('Sample line missing');
  }
  const bulkDraft = {
    ...ALPHA_AGRO_SAMPLE,
    lines: [
      ...ALPHA_AGRO_SAMPLE.lines,
      {
        ...baseLine,
        id: 'bulk',
        description: 'Muat di Tilamuta',
        showQty: true,
        quantity: 3981.5,
        unitLabel: '',
        unitPrice: 10_000,
      },
    ],
  };

  it('puts description and long quantity together in one E..F cell', () => {
    const cells = spanCells(
      InvoiceDocument({ view: buildInvoiceView(bulkDraft, settings) }),
      'E',
      'F',
    );

    const combined = cells.filter((cell) => {
      const texts = collectText(cell);
      return texts.includes('Muat di Tilamuta') && texts.includes('3981.5');
    });
    expect(combined).toHaveLength(1);
  });

  it('keeps the separate E and F cells when every quantity is short', () => {
    const cells = spanCells(
      InvoiceDocument({ view: buildInvoiceView(ALPHA_AGRO_SAMPLE, settings) }),
      'E',
      'F',
    );

    expect(cells).toHaveLength(0);
  });
});

describe('InvoiceDocument container / seal grid', () => {
  const containers = Array.from({ length: 7 }, (_, i) => `TLLU${4037500 + i}/00978${i}`);

  function gridTexts(list: string[]) {
    const view = buildInvoiceView(
      { ...ALPHA_AGRO_SAMPLE, containerSealNumber: list.join('\n') },
      settings,
    );
    const [cell] = spanCells(InvoiceDocument({ view }), 'E', 'L').filter((c) =>
      collectText(c).some((t) => t.replaceAll('\n', '') === list[0]),
    );
    return collectText(cell);
  }

  it('prints the entries 5 down, then the next column, row by row', () => {
    expect(gridTexts(containers).filter(Boolean)).toEqual([
      containers[0],
      containers[5],
      containers[1],
      containers[6],
      containers[2],
      containers[3],
      containers[4],
    ]);
  });

  it('wraps an entry wider than its column after a separator', () => {
    const wide = 'WHSU2443494/WHA1859629';
    const printed = gridTexts([wide, ...containers.slice(1)]).find(
      (t) => t.replaceAll('\n', '') === wide,
    );

    expect(printed).toBe('WHSU2443494/\nWHA1859629');
  });
});

describe('InvoiceDocument letterhead and stamp', () => {
  function imageSources(letterheadAndStamp: boolean) {
    const view = buildInvoiceView(ALPHA_AGRO_SAMPLE, { ...settings, letterheadAndStamp });
    return findElements(InvoiceDocument({ view }), (element) => 'src' in element.props).map(
      (element) => element.props.src,
    );
  }

  it('prints no letterhead or stamp image when switched off', () => {
    expect(imageSources(false)).toEqual([]);
  });

  it('prints the letterhead and the stamp when switched on', () => {
    expect(imageSources(true)).toEqual(['/kop-surat.png', '/stempel.png']);
  });
});
