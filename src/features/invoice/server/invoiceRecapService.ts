import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import {
  UNNAMED_CUSTOMER_LABEL,
  compareRecapCustomers,
  orderPaymentStatuses,
  summarizeCustomerRecap,
  type CustomerRecap,
  type CustomerRecapEntry,
} from '../logic/customerRecap';
import { bigIntToSafeNumber, type PencatatanRow } from '../logic/pencatatan';
import { paymentStatusSchema, type LedgerFilterQuery } from '../schema';
import {
  LEDGER_ROW_SELECT,
  resolveInvoiceFilter,
  toRow,
  type LedgerInvoiceRecord,
} from './invoiceService';

/** `YYYY-MM-DD` of a UTC-midnight bound, compared with the DATE column `invoiceDate`. */
function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * The ledger filters as a SQL condition on the `Invoice` columns. It renders the same
 * `resolveInvoiceFilter` decision as `buildInvoiceWhere`, so the recap counts exactly the invoices
 * the list shows. Every value is a bound parameter; the SQL text never contains request input.
 * The search mirrors what Prisma generates for `startsWith` and `contains` (insensitive).
 */
export function buildInvoiceFilterSql(query: LedgerFilterQuery): Prisma.Sql {
  const filter = resolveInvoiceFilter(query);
  const conditions: Prisma.Sql[] = [];

  if (filter.paymentStatus) {
    conditions.push(Prisma.sql`"paymentStatus" = ${filter.paymentStatus}::"PaymentStatus"`);
  }
  if (filter.ppnEnabled !== undefined) {
    conditions.push(Prisma.sql`"ppnEnabled" = ${filter.ppnEnabled}`);
  }
  if (filter.invoiceDate?.gte) {
    conditions.push(Prisma.sql`"invoiceDate" >= ${isoDate(filter.invoiceDate.gte)}::date`);
  }
  if (filter.invoiceDate?.lt) {
    conditions.push(Prisma.sql`"invoiceDate" < ${isoDate(filter.invoiceDate.lt)}::date`);
  }
  if (filter.search) {
    conditions.push(
      Prisma.sql`("invoiceNumber" LIKE (${filter.search} || '%') OR "referenceNumber" LIKE (${filter.search} || '%') OR "customerName" ILIKE ('%' || ${filter.search} || '%'))`,
    );
  }

  return conditions.length > 0 ? Prisma.join(conditions, ' AND ') : Prisma.sql`TRUE`;
}

/**
 * The recap customer of an invoice: its name trimmed and in lower case, so spellings that differ
 * only in case or spacing are one customer; a blank name is the "no name" customer. The literal is
 * UNNAMED_CUSTOMER_KEY (a test pins it); it stays in the SQL text so the expression is static.
 */
const CUSTOMER_KEY_SQL = Prisma.sql`COALESCE(NULLIF(LOWER(BTRIM("customerName")), ''), '__tanpa_nama__')`;

/**
 * Containers of one invoice from its payload, counted like `extractContainerSummary`: the main
 * container and every extra one; a size containing LCL counts as LCL (at least 1), a size
 * starting with 20 as 20', with 40 or 45 as 40'. A count that is not a JSON number counts as 0.
 */
const CONTAINER_COUNTS_SQL = Prisma.sql`
  SELECT
    COALESCE(SUM(CASE WHEN e.size LIKE '%LCL%' THEN GREATEST(e.qty, 1) ELSE 0 END), 0) AS "countLcl",
    COALESCE(SUM(CASE WHEN e.size NOT LIKE '%LCL%' AND LEFT(e.size, 2) = '20' THEN e.qty ELSE 0 END), 0) AS "count20",
    COALESCE(SUM(CASE WHEN e.size NOT LIKE '%LCL%' AND LEFT(e.size, 2) IN ('40', '45') THEN e.qty ELSE 0 END), 0) AS "count40"
  FROM (
    SELECT
      CASE WHEN jsonb_typeof(entry -> 'size') = 'string'
        THEN UPPER(BTRIM(entry ->> 'size')) ELSE '' END AS size,
      CASE WHEN jsonb_typeof(entry -> 'count') = 'number'
        THEN GREATEST(0, FLOOR((entry ->> 'count')::numeric)) ELSE 0 END AS qty
    FROM (
      SELECT jsonb_build_object(
        'count', i."payload" -> 'containerCount',
        'size', i."payload" -> 'containerSize'
      ) AS entry
      UNION ALL
      SELECT extra FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(i."payload" -> 'extraContainers') = 'array'
          THEN i."payload" -> 'extraContainers' ELSE '[]'::jsonb END
      ) AS extra
    ) entries
  ) e
  WHERE e.size <> ''`;

const recapSqlRowSchema = z.object({
  customerKey: z.string(),
  customerName: z.string().nullable(),
  invoiceCount: z.number().int().nonnegative(),
  count20: z.number().int().nonnegative(),
  count40: z.number().int().nonnegative(),
  countLcl: z.number().int().nonnegative(),
  grandTotal: z.bigint(),
  paymentStatuses: z.array(paymentStatusSchema),
});

/** The one read the recap makes. A PrismaClient satisfies it; tests pass a fake. */
export type CustomerRecapReader = {
  $queryRaw(query: Prisma.Sql): Promise<unknown>;
};

/**
 * Every customer of the filter with its invoice count, containers, total and statuses, from one
 * grouped query. No row limit: the database sums every matching invoice.
 */
export async function listCustomerRecap(
  db: CustomerRecapReader,
  query: LedgerFilterQuery,
): Promise<CustomerRecap> {
  const rows = await db.$queryRaw(Prisma.sql`
    SELECT
      "customerKey",
      MIN("displayName") AS "customerName",
      COUNT(*)::int AS "invoiceCount",
      COALESCE(SUM("count20"), 0)::int AS "count20",
      COALESCE(SUM("count40"), 0)::int AS "count40",
      COALESCE(SUM("countLcl"), 0)::int AS "countLcl",
      COALESCE(SUM("grandTotal"), 0)::bigint AS "grandTotal",
      ARRAY_AGG(DISTINCT "paymentStatus"::text) AS "paymentStatuses"
    FROM (
      SELECT
        ${CUSTOMER_KEY_SQL} AS "customerKey",
        NULLIF(BTRIM(i."customerName"), '') AS "displayName",
        i."grandTotal",
        i."paymentStatus",
        c."count20",
        c."count40",
        c."countLcl"
      FROM "Invoice" i
      CROSS JOIN LATERAL (${CONTAINER_COUNTS_SQL}) c
      WHERE ${buildInvoiceFilterSql(query)}
    ) invoices
    GROUP BY "customerKey"`);

  const groups: CustomerRecapEntry[] = recapSqlRowSchema
    .array()
    .parse(rows)
    .map((row) => ({
      customerKey: row.customerKey,
      customerName: row.customerName ?? UNNAMED_CUSTOMER_LABEL,
      invoiceCount: row.invoiceCount,
      count20: row.count20,
      count40: row.count40,
      countLcl: row.countLcl,
      grandTotal: bigIntToSafeNumber(row.grandTotal),
      paymentStatuses: orderPaymentStatuses(row.paymentStatuses),
    }))
    .sort(compareRecapCustomers);

  return { groups, summary: summarizeCustomerRecap(groups) };
}

const LEDGER_ORDER_SQL = Prisma.sql`"invoiceDate" ASC, "invoiceNumber" ASC`;

const invoiceIdRowsSchema = z.array(z.object({ id: z.string() }));

/** The two reads of one customer's invoices. A PrismaClient satisfies it; tests pass a fake. */
export type CustomerInvoicesReader = CustomerRecapReader & {
  invoice: {
    findMany(args: {
      where: { id: { in: string[] } };
      select: typeof LEDGER_ROW_SELECT;
    }): Promise<LedgerInvoiceRecord[]>;
  };
};

/**
 * The invoices of one recap customer within the filter, in ledger order. The ids are matched with
 * the recap's own customer-key expression, so the list always holds exactly the invoices the
 * customer's recap line counts. Prisma's case-insensitive `equals` is not used: it renders an
 * unescaped ILIKE, where `_` and `%` in a name would match other customers.
 */
export async function listCustomerInvoices(
  db: CustomerInvoicesReader,
  query: LedgerFilterQuery,
  customerKey: string,
): Promise<PencatatanRow[]> {
  const idRows = invoiceIdRowsSchema.parse(
    await db.$queryRaw(Prisma.sql`
      SELECT "id" FROM "Invoice"
      WHERE ${buildInvoiceFilterSql(query)} AND ${CUSTOMER_KEY_SQL} = ${customerKey}
      ORDER BY ${LEDGER_ORDER_SQL}`),
  );
  const ids = idRows.map((row) => row.id);
  if (ids.length === 0) {
    return [];
  }

  const records = await db.invoice.findMany({
    where: { id: { in: ids } },
    select: LEDGER_ROW_SELECT,
  });
  const position = new Map(ids.map((id, index) => [id, index]));
  return records.sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0)).map(toRow);
}
