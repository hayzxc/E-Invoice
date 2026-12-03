import { isValidElement, type ReactNode } from 'react';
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
