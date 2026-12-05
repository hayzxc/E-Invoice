import { describe, expect, it } from 'vitest';
import { ALPHA_AGRO_SAMPLE, ARSANTA_CAFAM_SAMPLE } from '../samples';
import {
  buildCertificateText,
  buildConsignmentText,
  buildDocumentCode,
  formatPphRateLabel,
  formatPpnRateLabel,
  yearCodeFromIsoDate,
} from './codes';

describe('codes & string formatting (Section 10.3)', () => {
  it('builds document codes and year codes', () => {
    expect(buildDocumentCode('659687', '2025-01-16')).toBe('659687/PACS/025');
    expect(buildDocumentCode('659070', '2024-10-21')).toBe('659070/PACS/024');
    expect(yearCodeFromIsoDate('2030-05-01')).toBe('030');
    expect(buildDocumentCode('659687', '2025-01-16', 'CUSTOM/001')).toBe('CUSTOM/001');
  });

  it('builds consignment text', () => {
    expect(buildConsignmentText(1, '20')).toBe("1X20'");
    expect(buildConsignmentText(2, '40')).toBe("2X40'");
    expect(buildConsignmentText(1, 'LCL')).toBe('LCL');
    expect(buildConsignmentText(2, '20', '', [{ count: 1, size: '40' }])).toBe("2X20', 1X40'");
    expect(
      buildConsignmentText(1, '20', '', [
        { count: 2, size: '40' },
        { count: 1, size: '45' },
      ]),
    ).toBe("1X20', 2X40', 1X45'");
    expect(buildConsignmentText(1, '20', "2X40'HC")).toBe("2X40'HC");
  });

  it('builds certificate text', () => {
    expect(
      buildCertificateText(
        ALPHA_AGRO_SAMPLE.certificateNumbers,
        ALPHA_AGRO_SAMPLE.certificateDate,
        ALPHA_AGRO_SAMPLE.certificateDateLocale,
      ),
    ).toBe('0100839, 0058357 DATED JANUARY 10, 2025');

    expect(
      buildCertificateText(
        ARSANTA_CAFAM_SAMPLE.certificateNumbers,
        ARSANTA_CAFAM_SAMPLE.certificateDate,
        ARSANTA_CAFAM_SAMPLE.certificateDateLocale,
      ),
    ).toBe('0100233, 0057559, 0057560, 0057561, 0057562 DATED OKTOBER 18, 2024');

    expect(buildCertificateText(['0100839', '0058357'], '', 'en')).toBe('0100839, 0058357');
  });

  it('formats PPN and PPh 22 rate labels', () => {
    expect(formatPpnRateLabel(1100)).toBe('PPN 11%');
    expect(formatPpnRateLabel(1150)).toBe('PPN 11,5%');
    expect(formatPphRateLabel(200)).toBe('PPH 22 2%');
  });
});
