// Recovers a deleted Invoice row from the dead tuple Postgres keeps on disk until VACUUM (or
// autovacuum) removes it for good, so run it as soon as a deletion is noticed. Plain JavaScript so
// it runs with bare Node, no TS toolchain.
// Usage (reads DATABASE_URL from .env; the role must be a superuser, for pageinspect):
//   npm run recover-invoice -- find <nomor-invoice>
//   npm run recover-invoice -- dump <nomor-invoice> <file.json> [<halaman>,<slot>]
//   npm run recover-invoice -- restore <file.json>
// find and dump read the table pages with the pageinspect extension inside a transaction that is
// always rolled back, so they leave nothing behind in the database. Only restore writes: it
// inserts the row exactly as it was (same id, number and timestamps) and commits only after every
// column reads back equal to the file.
import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

const TABLE = 'Invoice';
const QUOTED_TABLE = '"Invoice"';
const POSTGRES_EPOCH_MS = Date.UTC(2000, 0, 1);
const MS_PER_DAY = 86_400_000;
// t_infomask bits: xmax only locked the row (SELECT ... FOR UPDATE), or its transaction aborted.
// Either way the tuple was not deleted.
const HEAP_XMAX_LOCK_ONLY = 0x0080;
const HEAP_XMAX_INVALID = 0x0800;

/** @param {string} name */
function quoteIdent(name) {
  return `"${name.replaceAll('"', '""')}"`;
}

/**
 * Postgres timestamps are microseconds since 2000-01-01 UTC. Returns the text form Postgres
 * accepts back as input, keeping every microsecond.
 * @param {bigint} micros
 */
function formatMicros(micros) {
  let millis = micros / 1000n;
  let rest = micros % 1000n;
  if (rest < 0n) {
    rest += 1000n;
    millis -= 1n;
  }
  const iso = new Date(POSTGRES_EPOCH_MS + Number(millis)).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 23)}${String(rest).padStart(3, '0')}`;
}

/**
 * Decodes one attribute as pageinspect's tuple_data_split(..., do_detoast => true) returns it:
 * varlena values without their header, fixed-width values as their raw little-endian bytes.
 * The result is in the text form Postgres accepts as input for the column's type.
 * @param {{ type: string, isEnum: boolean }} column
 * @param {Buffer | null} raw
 * @param {Map<number, string>} enumLabels enum value oid -> label
 * @returns {string | number | boolean | null}
 */
export function decodeAttribute(column, raw, enumLabels) {
  if (raw === null) return null;
  if (column.isEnum) {
    const label = enumLabels.get(raw.readUInt32LE(0));
    if (label === undefined)
      throw new Error(`Label enum untuk oid ${raw.readUInt32LE(0)} tidak ada.`);
    return label;
  }
  switch (column.type) {
    case 'text':
    case 'character varying':
      return raw.toString('utf8');
    case 'boolean':
      return raw[0] === 1;
    case 'smallint':
      return raw.readInt16LE(0);
    case 'integer':
      return raw.readInt32LE(0);
    case 'bigint':
      return raw.readBigInt64LE(0).toString();
    case 'date':
      return new Date(POSTGRES_EPOCH_MS + raw.readInt32LE(0) * MS_PER_DAY)
        .toISOString()
        .slice(0, 10);
    case 'timestamp without time zone':
      return formatMicros(raw.readBigInt64LE(0));
    case 'timestamp with time zone':
      return `${formatMicros(raw.readBigInt64LE(0))}+00`;
    default:
      throw new Error(`Tipe kolom "${column.type}" belum didukung oleh script ini.`);
  }
}

/**
 * Tells what a tuple version is: the current row, a deleted row, or an older version that an
 * UPDATE replaced (its ctid points at the newer version).
 * @param {{ page: number, slot: number, xmax: string, ctid: string, infomask: number }} version
 * @returns {'aktif' | 'dihapus' | 'versi lama'}
 */
export function classifyVersion({ page, slot, xmax, ctid, infomask }) {
  if (xmax === '0' || infomask & HEAP_XMAX_LOCK_ONLY || infomask & HEAP_XMAX_INVALID) {
    return 'aktif';
  }
  return ctid === `(${page},${slot})` ? 'dihapus' : 'versi lama';
}

/**
 * Runs work while pageinspect is available, inside a transaction that is always rolled back, so
 * the extension (and anything else work creates) never stays in the database.
 * @template T
 * @param {pg.Client} db
 * @param {() => Promise<T>} work
 */
async function withPageinspect(db, work) {
  await db.query('BEGIN');
  try {
    await db.query('CREATE EXTENSION IF NOT EXISTS pageinspect');
    return await work();
  } finally {
    await db.query('ROLLBACK');
  }
}

/** @param {pg.Client} db */
async function loadColumns(db) {
  const { rows } = await db.query(
    `SELECT a.attnum, a.attname AS name, a.atttypid::regtype::text AS type,
            format_type(a.atttypid, a.atttypmod) AS "sqlType", t.typtype = 'e' AS "isEnum"
       FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid
      WHERE a.attrelid = $1::text::regclass AND a.attnum > 0 AND NOT a.attisdropped
      ORDER BY a.attnum`,
    [QUOTED_TABLE],
  );
  return rows;
}

/**
 * Every tuple version of the invoice still on disk, live or dead. Must run inside withPageinspect.
 * @param {pg.Client} db
 * @param {string} invoiceNumber
 */
async function scanVersions(db, invoiceNumber) {
  const columns = await loadColumns(db);
  const numberColumn = columns.find((c) => c.name === 'invoiceNumber');
  if (!numberColumn) throw new Error('Kolom invoiceNumber tidak ditemukan.');
  const { rows } = await db.query(
    `SELECT p AS page, lp AS slot, t_xmin::text AS xmin, t_xmax::text AS xmax, t_ctid::text AS ctid,
            t_infomask AS infomask,
            tuple_data_split($1::text::regclass, t_data, t_infomask, t_infomask2, t_bits, true) AS cols
       FROM generate_series(0, (pg_relation_size($1::text::regclass) / current_setting('block_size')::int - 1)::int) AS p,
            heap_page_items(get_raw_page($1::text, p))
      WHERE lp_flags = 1 AND t_data IS NOT NULL`,
    [QUOTED_TABLE],
  );
  return {
    columns,
    versions: rows
      .filter((r) => r.cols[numberColumn.attnum - 1]?.toString('utf8') === invoiceNumber)
      .map((r) => ({ ...r, status: classifyVersion(r) })),
  };
}

/** @param {pg.Client} db @param {string} invoiceNumber */
async function liveRowExists(db, invoiceNumber) {
  const { rowCount } = await db.query(`SELECT 1 FROM ${QUOTED_TABLE} WHERE "invoiceNumber" = $1`, [
    invoiceNumber,
  ]);
  return rowCount > 0;
}

/** @param {{ page: number, slot: number, status: string, xmin: string, xmax: string }} v */
function describeVersion(v) {
  return `${v.page},${v.slot}  ${v.status.padEnd(10)}  xmin=${v.xmin} xmax=${v.xmax}`;
}

/**
 * Turns the chosen dead tuple into a row object. jsonb has no client-side decoder, so the raw
 * bytes are handed back to Postgres through a binary-coercible bytea -> jsonb cast that exists
 * only inside the rolled-back transaction.
 * @param {pg.Client} db
 * @param {Awaited<ReturnType<typeof loadColumns>>} columns
 * @param {Buffer[]} cols
 */
async function decodeRow(db, columns, cols) {
  const { rows: enumRows } = await db.query('SELECT oid::int AS oid, enumlabel FROM pg_enum');
  const enumLabels = new Map(enumRows.map((e) => [e.oid, e.enumlabel]));
  let castReady = false;
  /** @type {Record<string, unknown>} */
  const row = {};
  for (const column of columns) {
    const raw = cols[column.attnum - 1] ?? null;
    if (column.type === 'jsonb' && raw !== null) {
      if (!castReady) {
        await db.query('CREATE CAST (bytea AS jsonb) WITHOUT FUNCTION');
        castReady = true;
      }
      const { rows } = await db.query('SELECT ($1::bytea)::jsonb::text AS value', [raw]);
      row[column.name] = JSON.parse(rows[0].value);
    } else {
      row[column.name] = decodeAttribute(column, raw, enumLabels);
    }
  }
  return row;
}

/** @param {pg.Client} db @param {string} file */
async function restore(db, file) {
  const parsed = JSON.parse(await readFile(file, 'utf8'));
  if (parsed?.table !== TABLE || typeof parsed.row?.id !== 'string') {
    throw new Error(`${file} bukan hasil "dump" dari script ini.`);
  }
  /** @type {Record<string, unknown>} */
  const row = parsed.row;
  const columns = await loadColumns(db);
  const unknown = Object.keys(row).filter((key) => !columns.some((c) => c.name === key));
  if (unknown.length > 0) throw new Error(`Kolom tidak dikenal di file: ${unknown.join(', ')}`);
  const used = columns.filter((c) => c.name in row);
  const params = used.map((c) =>
    c.type === 'jsonb' && row[c.name] !== null ? JSON.stringify(row[c.name]) : row[c.name],
  );
  const casts = used.map((c, i) => `$${i + 1}::${c.sqlType}`);

  await db.query('BEGIN');
  try {
    const existing = await db.query(`SELECT 1 FROM ${QUOTED_TABLE} WHERE id = $1`, [row.id]);
    if (existing.rowCount > 0)
      throw new Error(`Invoice dengan id ${row.id} masih ada; tidak ada yang dipulihkan.`);
    await db.query(
      `INSERT INTO ${QUOTED_TABLE} (${used.map((c) => quoteIdent(c.name)).join(', ')}) VALUES (${casts.join(', ')})`,
      params,
    );
    const check = await db.query(
      `SELECT count(*)::int AS n FROM ${QUOTED_TABLE}
        WHERE ${used.map((c, i) => `${quoteIdent(c.name)} IS NOT DISTINCT FROM ${casts[i]}`).join(' AND ')}`,
      params,
    );
    if (check.rows[0].n !== 1)
      throw new Error('Verifikasi gagal: baris yang tersimpan tidak sama dengan file.');
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
  return `Invoice ${row.invoiceNumber} (id ${row.id}) dipulihkan.`;
}

/** @param {pg.Client} db @param {string[]} args */
async function run(db, [command, arg1, arg2, arg3]) {
  switch (command) {
    case 'find': {
      if (!arg1) throw new Error('Nomor invoice wajib diisi.');
      const { versions } = await withPageinspect(db, () => scanVersions(db, arg1));
      const live = await liveRowExists(db, arg1);
      if (versions.length === 0) {
        return `Tidak ada versi invoice ${arg1} di disk (belum pernah ada, atau sudah dibersihkan VACUUM).`;
      }
      return [
        `Invoice ${arg1}: ${live ? 'masih ada di tabel' : 'TIDAK ada di tabel'}.`,
        'halaman,slot  status      transaksi',
        ...versions.map(describeVersion),
      ].join('\n');
    }
    case 'dump': {
      if (!arg1 || !arg2)
        throw new Error('Pakai: dump <nomor-invoice> <file.json> [<halaman>,<slot>]');
      if (await liveRowExists(db, arg1)) {
        throw new Error(`Invoice ${arg1} masih ada di tabel; tidak ada yang perlu dipulihkan.`);
      }
      const result = await withPageinspect(db, async () => {
        const { columns, versions } = await scanVersions(db, arg1);
        const deleted = versions.filter((v) => v.status === 'dihapus');
        const chosen = arg3
          ? deleted.find((v) => `${v.page},${v.slot}` === arg3)
          : deleted.length === 1
            ? deleted[0]
            : undefined;
        if (!chosen) {
          throw new Error(
            deleted.length === 0
              ? `Tidak ada versi terhapus invoice ${arg1} di disk.`
              : `Pilih satu versi dengan <halaman>,<slot>:\n${deleted.map(describeVersion).join('\n')}`,
          );
        }
        return {
          table: TABLE,
          recoveredFrom: {
            page: chosen.page,
            slot: chosen.slot,
            xmin: chosen.xmin,
            xmax: chosen.xmax,
          },
          row: await decodeRow(db, columns, chosen.cols),
        };
      });
      await writeFile(arg2, `${JSON.stringify(result, null, 2)}\n`);
      return `Invoice ${arg1} disimpan ke ${arg2}. Periksa isinya, lalu jalankan: restore ${arg2}`;
    }
    case 'restore':
      if (!arg1) throw new Error('Pakai: restore <file.json>');
      return restore(db, arg1);
    default:
      throw new Error(
        'Perintah: find <nomor-invoice> | dump <nomor-invoice> <file.json> [<halaman>,<slot>] | restore <file.json>',
      );
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL belum diatur.');
  }
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    console.log(await run(db, process.argv.slice(2)));
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : 'Gagal menjalankan perintah.');
    process.exitCode = 1;
  });
}
