import { TERBILANG_MAX, TERBILANG_STYLE } from '../constants';

const DIGIT_WORDS = [
  '',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
] as const;

function spellUnderThousand(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const remainder = n % 100;

  if (hundreds === 1) {
    parts.push('seratus');
  } else if (hundreds > 1) {
    parts.push(`${DIGIT_WORDS[hundreds]} ratus`);
  }

  if (remainder === 10) {
    parts.push('sepuluh');
  } else if (remainder === 11) {
    parts.push('sebelas');
  } else if (remainder >= 12 && remainder <= 19) {
    const unit = DIGIT_WORDS[remainder - 10] ?? '';
    parts.push(TERBILANG_STYLE.fuseBelas ? `${unit}belas` : `${unit} belas`);
  } else if (remainder >= 20) {
    const tens = Math.floor(remainder / 10);
    const ones = remainder % 10;
    parts.push(`${DIGIT_WORDS[tens]} puluh`);
    if (ones > 0) {
      parts.push(DIGIT_WORDS[ones] ?? '');
    }
  } else if (remainder > 0) {
    parts.push(DIGIT_WORDS[remainder] ?? '');
  }

  return parts.join(' ');
}

export function terbilangRupiah(n: number): string {
  if (!Number.isInteger(n) || Math.abs(n) > TERBILANG_MAX) {
    throw new Error('Input terbilang harus integer dalam batas yang didukung');
  }

  if (n === 0) {
    return 'nol rupiah';
  }

  const isNegative = n < 0;
  let remaining = Math.abs(n);
  const groupChunks: string[] = [];
  let unitIndex = 0;

  while (remaining > 0) {
    const groupValue = remaining % 1000;
    remaining = Math.floor(remaining / 1000);

    if (groupValue > 0) {
      if (unitIndex === 1 && groupValue === 1) {
        groupChunks.unshift('seribu');
      } else {
        const spelled = spellUnderThousand(groupValue);
        const unitName = TERBILANG_STYLE.unitNames[unitIndex] ?? '';
        groupChunks.unshift(unitName ? `${spelled} ${unitName}` : spelled);
      }
    }

    unitIndex += 1;
  }

  const body = groupChunks.join(' ');
  return isNegative ? `minus ${body} rupiah` : `${body} rupiah`;
}
