import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

type Column = { type: string; isEnum: boolean };
type ScriptModule = {
  decodeAttribute: (
    column: Column,
    raw: Buffer | null,
    enumLabels: Map<number, string>,
  ) => string | number | boolean | null;
  classifyVersion: (version: {
    page: number;
    slot: number;
    xmax: string;
    ctid: string;
    infomask: number;
  }) => 'aktif' | 'dihapus' | 'versi lama';
};

function isScriptModule(mod: unknown): mod is ScriptModule {
  return (
    typeof mod === 'object' &&
    mod !== null &&
    'decodeAttribute' in mod &&
    typeof mod.decodeAttribute === 'function' &&
    'classifyVersion' in mod &&
    typeof mod.classifyVersion === 'function'
  );
}

const hex = (value: string) => Buffer.from(value, 'hex');
const noEnums = new Map<number, string>();

// The CLI is plain JavaScript (it runs without a TypeScript toolchain). The byte fixtures are
// real attribute values pageinspect returned for an invoice recovered from the live database.
describe('scripts/recover-deleted-invoice.mjs', () => {
  let script: ScriptModule;

  beforeAll(async () => {
    const mod: unknown = await import(
      /* @vite-ignore */ path.resolve(process.cwd(), 'scripts/recover-deleted-invoice.mjs')
    );
    if (!isScriptModule(mod)) throw new Error('recover-deleted-invoice.mjs exports are missing');
    script = mod;
  });

  it.each([
    ['text', '3236313230303639', '26120069'],
    ['date', '6f260000', '2026-12-09'],
    ['bigint', 'ea432a0000000000', '2769898'],
    ['integer', '01000000', 1],
    ['boolean', '01', true],
    ['boolean', '00', false],
    ['timestamp without time zone', 'b0e62f1931050300', '2026-12-09 12:09:24.238000'],
    ['timestamp with time zone', 'b0e62f1931050300', '2026-12-09 12:09:24.238000+00'],
  ])('decodes a %s attribute into Postgres input text', (type, bytes, expected) => {
    expect(script.decodeAttribute({ type, isEnum: false }, hex(bytes), noEnums)).toBe(expected);
  });

  it('keeps sub-millisecond digits and dates before 2000', () => {
    const micros = Buffer.alloc(8);
    micros.writeBigInt64LE(-1n);
    expect(
      script.decodeAttribute(
        { type: 'timestamp without time zone', isEnum: false },
        micros,
        noEnums,
      ),
    ).toBe('1999-12-31 23:59:59.999999');
  });

  it('maps an enum oid to its label', () => {
    const labels = new Map([[16584, 'UNPAID']]);
    expect(
      script.decodeAttribute({ type: 'PaymentStatus', isEnum: true }, hex('c8400000'), labels),
    ).toBe('UNPAID');
  });

  it('keeps NULL and refuses types it cannot decode', () => {
    expect(script.decodeAttribute({ type: 'text', isEnum: false }, null, noEnums)).toBeNull();
    expect(() =>
      script.decodeAttribute({ type: 'numeric', isEnum: false }, hex('00'), noEnums),
    ).toThrow(/belum didukung/);
  });

  it.each([
    [{ page: 24, slot: 3, xmax: '12481', ctid: '(24,3)', infomask: 0x0503 }, 'dihapus'],
    [{ page: 24, slot: 3, xmax: '12481', ctid: '(24,7)', infomask: 0x0503 }, 'versi lama'],
    [{ page: 24, slot: 3, xmax: '0', ctid: '(24,3)', infomask: 0x0903 }, 'aktif'],
    [{ page: 24, slot: 3, xmax: '12481', ctid: '(24,3)', infomask: 0x0083 }, 'aktif'],
    [{ page: 24, slot: 3, xmax: '12481', ctid: '(24,3)', infomask: 0x0803 }, 'aktif'],
  ] as const)('classifies %o as %s', (version, expected) => {
    expect(script.classifyVersion(version)).toBe(expected);
  });
});
