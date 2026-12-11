// Printed letterhead (kop surat) and stamp (stempel), taken from public/Header_Stamp_Template.pdf.
// Both images live in public/, so every account prints the same ones.

export const LETTERHEAD_IMAGE_SRC = '/kop-surat.png';
export const STAMP_IMAGE_SRC = '/stempel.png';

/** The letterhead image spans the full page width; its height in points on a 612 pt wide page. */
export const LETTERHEAD_SOURCE_WIDTH_PT = 612;
export const LETTERHEAD_SOURCE_HEIGHT_PT = 104;

/** Top space, in 15 pt row units, that keeps the Messrs line just below the printed letterhead. */
export const LETTERHEAD_PRINTED_UNITS = 4;

/** Stamp size and offset as in the template: under the signer lines, a little right of them. */
export const STAMP_WIDTH_PT = 128;
export const STAMP_HEIGHT_PT = 80;
export const STAMP_OFFSET_X_PT = 32;
