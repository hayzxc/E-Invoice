'use client';

import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  currentYearMonth,
  defaultPeriodForMode,
  editRangeEnd,
  getWeekRangeForDate,
  shiftDateRangeDays,
  shiftMonthRange,
  type LedgerPeriod,
  type PeriodMode,
} from '../logic/ledgerPeriod';

const MODE_OPTIONS: ReadonlyArray<{ mode: PeriodMode; label: string }> = [
  { mode: 'months', label: 'Bulan / Rentang' },
  { mode: 'week', label: 'Mingguan' },
  { mode: 'all', label: 'Semua Periode' },
];

const SEGMENT_GROUP =
  'inline-flex flex-wrap rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-1';
const STEPPER_GROUP =
  'inline-flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-0.5';
const STEP_BUTTON =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-[var(--text)] transition-colors hover:bg-[#e8f4f8] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';
const RANGE_INPUT =
  'h-9 min-w-0 rounded-[4px] bg-transparent px-1.5 text-[13px] font-semibold text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

function segmentClass(active: boolean): string {
  return `h-8 rounded-[6px] px-3 text-[13px] font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
    active
      ? 'bg-[var(--accent)] text-white shadow-xs'
      : 'text-[var(--text)] hover:bg-[#e8f4f8] hover:text-[var(--accent)]'
  }`;
}

function SegmentButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={segmentClass(active)}>
      {children}
    </button>
  );
}

/** `<` [from] – [to] `>`: a range with one input per end and a step button on each side. */
function RangeStepper({
  label,
  inputType,
  from,
  to,
  fromLabel,
  toLabel,
  previousLabel,
  nextLabel,
  onStep,
  onEdit,
}: {
  label: string;
  inputType: 'month' | 'date';
  from: string;
  to: string;
  fromLabel: string;
  toLabel: string;
  previousLabel: string;
  nextLabel: string;
  onStep: (direction: -1 | 1) => void;
  onEdit: (end: 'from' | 'to', value: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className={STEPPER_GROUP}>
      <button
        type="button"
        aria-label={previousLabel}
        onClick={() => onStep(-1)}
        className={STEP_BUTTON}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      <input
        type={inputType}
        aria-label={fromLabel}
        value={from}
        max={to}
        onChange={(e) => onEdit('from', e.target.value)}
        className={RANGE_INPUT}
      />
      <span aria-hidden="true" className="px-0.5 text-[var(--muted)]">
        –
      </span>
      <input
        type={inputType}
        aria-label={toLabel}
        value={to}
        min={from}
        onChange={(e) => onEdit('to', e.target.value)}
        className={RANGE_INPUT}
      />
      <button
        type="button"
        aria-label={nextLabel}
        onClick={() => onStep(1)}
        className={STEP_BUTTON}
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function MonthRangeControls({
  period,
  today,
  onChange,
}: {
  period: Extract<LedgerPeriod, { mode: 'months' }>;
  today: Date;
  onChange: (period: LedgerPeriod) => void;
}) {
  const thisMonth = currentYearMonth(today);
  const isThisMonth = period.monthFrom === thisMonth && period.monthTo === thisMonth;
  return (
    <>
      <RangeStepper
        label="Rentang bulan"
        inputType="month"
        from={period.monthFrom}
        to={period.monthTo}
        fromLabel="Dari bulan"
        toLabel="Sampai bulan"
        previousLabel="Geser ke bulan sebelumnya"
        nextLabel="Geser ke bulan berikutnya"
        onStep={(direction) =>
          onChange({
            mode: 'months',
            ...shiftMonthRange(period.monthFrom, period.monthTo, direction),
          })
        }
        onEdit={(end, value) => {
          const range = editRangeEnd({ from: period.monthFrom, to: period.monthTo }, end, value);
          onChange({ mode: 'months', monthFrom: range.from, monthTo: range.to });
        }}
      />
      <div className={SEGMENT_GROUP}>
        <SegmentButton
          active={isThisMonth}
          onClick={() => onChange({ mode: 'months', monthFrom: thisMonth, monthTo: thisMonth })}
        >
          Bulan Ini
        </SegmentButton>
      </div>
    </>
  );
}

function WeekRangeControls({
  period,
  today,
  onChange,
}: {
  period: Extract<LedgerPeriod, { mode: 'week' }>;
  today: Date;
  onChange: (period: LedgerPeriod) => void;
}) {
  const thisWeek = getWeekRangeForDate(today);
  const lastWeek = shiftDateRangeDays(thisWeek.dateFrom, thisWeek.dateTo, -7);
  const isRange = (range: { dateFrom: string; dateTo: string }) =>
    period.dateFrom === range.dateFrom && period.dateTo === range.dateTo;
  return (
    <>
      <RangeStepper
        label="Rentang tanggal"
        inputType="date"
        from={period.dateFrom}
        to={period.dateTo}
        fromLabel="Dari tanggal"
        toLabel="Sampai tanggal"
        previousLabel="Geser 7 hari ke belakang"
        nextLabel="Geser 7 hari ke depan"
        onStep={(direction) =>
          onChange({
            mode: 'week',
            ...shiftDateRangeDays(period.dateFrom, period.dateTo, direction * 7),
          })
        }
        onEdit={(end, value) => {
          const range = editRangeEnd({ from: period.dateFrom, to: period.dateTo }, end, value);
          onChange({ mode: 'week', dateFrom: range.from, dateTo: range.to });
        }}
      />
      <div role="group" aria-label="Pilihan minggu cepat" className={SEGMENT_GROUP}>
        <SegmentButton
          active={isRange(thisWeek)}
          onClick={() => onChange({ mode: 'week', ...thisWeek })}
        >
          Minggu Ini
        </SegmentButton>
        <SegmentButton
          active={isRange(lastWeek)}
          onClick={() => onChange({ mode: 'week', ...lastWeek })}
        >
          Minggu Lalu
        </SegmentButton>
      </div>
    </>
  );
}

/** Period filter of the ledger: one month or a range of months, one week or dates, or all. */
export function PeriodFilter({
  period,
  onChange,
}: {
  period: LedgerPeriod;
  onChange: (period: LedgerPeriod) => void;
}) {
  const today = new Date();

  const controls = (() => {
    switch (period.mode) {
      case 'months':
        return <MonthRangeControls period={period} today={today} onChange={onChange} />;
      case 'week':
        return <WeekRangeControls period={period} today={today} onChange={onChange} />;
      case 'all':
        return null;
      default: {
        const exhaustive: never = period;
        return exhaustive;
      }
    }
  })();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
        Periode
      </span>
      <div role="group" aria-label="Mode periode" className={SEGMENT_GROUP}>
        {MODE_OPTIONS.map((option) => (
          <SegmentButton
            key={option.mode}
            active={period.mode === option.mode}
            onClick={() => {
              // Re-clicking the active mode keeps a range the admin already picked.
              if (period.mode !== option.mode) onChange(defaultPeriodForMode(option.mode, today));
            }}
          >
            {option.label}
          </SegmentButton>
        ))}
      </div>
      {controls}
    </div>
  );
}
