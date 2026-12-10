import { textEm } from './pencatatanLayout';

/**
 * Breaks every word of `text` that is wider than `widthPt` over several lines, for the container
 * / seal grid of the invoice. Carlito's hyphenation is switched off (fonts.ts), so react-pdf only
 * wraps at spaces and would let a long word run into the next column. A word is broken after its
 * last `,` `/` or `;` that fits, so "WHSU2443494/WHA1859629" never splits inside a number; only a
 * run with no separator that fits is broken between characters.
 */
export function breakAtSeparators(text: string, widthPt: number, fontSize: number): string {
  if (!text) return text;
  const availableEm = widthPt / fontSize;
  return text
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part) || textEm(part) <= availableEm) return part;
      const pieces: string[] = [];
      let current = '';
      for (const ch of part) {
        if (current && textEm(current + ch) > availableEm) {
          const cut = Math.max(
            current.lastIndexOf(','),
            current.lastIndexOf('/'),
            current.lastIndexOf(';'),
          );
          const rest = current.slice(cut + 1);
          // Breaking at the separator only helps if what follows it still fits with `ch`.
          if (cut >= 0 && textEm(rest + ch) <= availableEm) {
            pieces.push(current.slice(0, cut + 1));
            current = rest;
          } else {
            pieces.push(current);
            current = '';
          }
        }
        current += ch;
      }
      if (current) pieces.push(current);
      return pieces.join('\n');
    })
    .join('');
}
