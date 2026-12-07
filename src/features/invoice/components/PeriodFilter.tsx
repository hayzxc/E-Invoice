'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  currentYearMonth,
  defaultPeriodForMode,
  editRangeEnd,
  formatPeriodShortLabel,
  getWeekRangeForDate,
  isSamePeriod,
  shiftDateRangeDays,
  shiftMonthRange,
  type LedgerPeriod,
  type PeriodMode,
} from '../logic/ledgerPeriod';

const MODE_OPTIONS: ReadonlyArray<{ mode: PeriodMode; label: string }> = [
  { mode: 'months', label: 'Bulanan' },
  { mode: 'week', label: 'Mingguan' },
  { mode: 'all', label: 'Semua' },
];

/** Shared look of the filter bar's 40px controls, so the period, shortcut and tax controls line up. */
export const FILTER_CONTROL =
  'inline-flex h-10 items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--text)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

const STEP_BUTTON =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-[var(--text)] transition-colors hover:bg-[#e8f4f8] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';
const RANGE_INPUT =
  'h-9 min-w-0 flex-1 rounded-[4px] bg-transparent px-1.5 text-[13px] font-semibold text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

function segmentClass(active: boolean): string {
  return `h-8 flex-1 rounded-[6px] px-3 text-[13px] font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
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

function PanelLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
      {children}
    </div>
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
    <div
      role="group"
      aria-label={label}
      className="flex w-full items-center rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-0.5"
    >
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
  const lastMonth = shiftMonthRange(thisMonth, thisMonth, -1);
  const isRange = (range: { monthFrom: string; monthTo: string }) =>
    period.monthFrom === range.monthFrom && period.monthTo === range.monthTo;
  return (
    <>
      <PanelLabel>Rentang bulan</PanelLabel>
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
      <div role="group" aria-label="Pilihan bulan cepat" className="mt-2 flex gap-1.5">
        <SegmentButton
          active={isRange({ monthFrom: thisMonth, monthTo: thisMonth })}
          onClick={() => onChange({ mode: 'months', monthFrom: thisMonth, monthTo: thisMonth })}
        >
          Bulan Ini
        </SegmentButton>
        <SegmentButton
          active={isRange(lastMonth)}
          onClick={() => onChange({ mode: 'months', ...lastMonth })}
        >
          Bulan Lalu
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
      <PanelLabel>Rentang tanggal</PanelLabel>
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
      <div role="group" aria-label="Pilihan minggu cepat" className="mt-2 flex gap-1.5">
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

/**
 * Period filter of the ledger: a button showing the period that opens a panel to pick a month or
 * a range of months, a week or dates, or every period. Changes apply as they are made.
 */
export function PeriodFilter({
  period,
  onChange,
}: {
  period: LedgerPeriod;
  onChange: (period: LedgerPeriod) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const today = new Date();
  const label = formatPeriodShortLabel(period);

  // Light dismiss: a press outside the filter or Escape closes the panel.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && wrapperRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const controls = (() => {
    switch (period.mode) {
      case 'months':
        return <MonthRangeControls period={period} today={today} onChange={onChange} />;
      case 'week':
        return <WeekRangeControls period={period} today={today} onChange={onChange} />;
      case 'all':
        return (
          <p className="text-[13px] text-[var(--muted)]">
            Menampilkan semua invoice tanpa batas tanggal.
          </p>
        );
      default: {
        const exhaustive: never = period;
        return exhaustive;
      }
    }
  })();

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onBlur={(event) => {
        // Tabbing out of the panel closes it; a blur with no new focus (a click on plain text in
        // the panel, or Safari not focusing a clicked button) keeps it open.
        const next = event.relatedTarget;
        if (next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Periode: ${label}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={`${FILTER_CONTROL} min-w-[12rem] justify-between font-medium hover:border-[var(--accent)]/60`}
      >
        <span className="inline-flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
          <span className="whitespace-nowrap">{label}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-[var(--muted)] transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          id={panelId}
          role="group"
          aria-label="Pilih periode"
          className="absolute top-full left-0 z-30 mt-2 w-[min(23rem,calc(100vw-2rem))] rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-lg"
        >
          <PanelLabel>Mode periode</PanelLabel>
          <div
            role="group"
            aria-label="Mode periode"
            className="mb-3 flex rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-1"
          >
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

          <div className="mt-3 flex justify-end border-t border-[var(--border)] pt-3">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              className="h-8 rounded-[6px] bg-[var(--accent)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
            >
              Selesai
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Jumps to the current month, or to the current week when the weekly mode is on. Disabled while
 * that period is already shown.
 */
export function CurrentPeriodButton({
  period,
  onChange,
}: {
  period: LedgerPeriod;
  onChange: (period: LedgerPeriod) => void;
}) {
  const mode = period.mode === 'week' ? 'week' : 'months';
  const target = defaultPeriodForMode(mode, new Date());
  const isCurrent = isSamePeriod(period, target);
  return (
    <button
      type="button"
      disabled={isCurrent}
      onClick={() => onChange(target)}
      className={`${FILTER_CONTROL} font-medium enabled:hover:border-[var(--accent)]/60 enabled:hover:text-[var(--accent)] disabled:cursor-default disabled:text-[var(--muted)] disabled:opacity-70`}
    >
      {mode === 'week' ? 'Minggu ini' : 'Bulan ini'}
    </button>
  );
}
