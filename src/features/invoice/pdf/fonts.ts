import { Font } from '@react-pdf/renderer';

let registered = false;

export function ensurePdfFontsRegistered(): void {
  if (registered) {
    return;
  }
  Font.register({
    family: 'Carlito',
    fonts: [
      { src: '/fonts/Carlito-Regular.ttf', fontWeight: 'normal' },
      { src: '/fonts/Carlito-Bold.ttf', fontWeight: 'bold' },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}
