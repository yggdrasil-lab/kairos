import { describe, expect, it } from 'vitest';
import type {
  Commitment,
  DaySchedule,
  GridBlock,
  HydratedWorkout,
  NapRecoveryBlock,
  ResolvedSlice,
} from '../types';
import {
  buildTimelineEntries,
  CATEGORY_META,
  computeSliceProgress,
  formatDuration,
  formatHydratedWorkoutDetail,
  formatMinute,
  formatMinuteRange,
  formatNapDuration,
  getAucklandClockSnapshot,
  getAucklandWeekdayIndex,
  getTentativeCommitments,
  groupBlocksByWeekday,
  isReadOnlyKratos,
  minuteToTimeInput,
  parseTimeToMinute,
  resolveCategoryMeta,
  resolveCommitmentForSlice,
  sliceToFallbackCommitment,
  WEEKDAYS,
} from '../schedule';

function makeSlice(overrides: Partial<ResolvedSlice> = {}): ResolvedSlice {
  return {
    slice_id: 'slice-1',
    kind: 'grid_block',
    source_id: 1,
    title: 'Focus Block',
    start_minute: 540,
    end_minute: 600,
    category: 'deep_work',
    source: null,
    nudge_mode: 'boundary',
    flexible: true,
    urgent_quiet_bypass: false,
    has_conflict: false,
    suppressed_tail: false,
    extension_count: 0,
    notes: null,
    tentative: false,
    ...overrides,
  };
}

function makeCommitment(overrides: Partial<Commitment> = {}): Commitment {
  return {
    id: 10,
    title: 'Sync Call',
    target_date: '2026-04-06',
    start_minute: 600,
    end_minute: 630,
    all_day: false,
    source: 'manual',
    external_ref: null,
    nudge_mode: 'boundary',
    urgent_quiet_bypass: false,
    notes: null,
    has_conflict: false,
    tentative: false,
    ...overrides,
  };
}

function makeBlock(overrides: Partial<GridBlock> = {}): GridBlock {
  return {
    id: 1,
    title: 'Deep Work',
    day_of_week: 0,
    start_minute: 540,
    end_minute: 660,
    category: 'deep_work',
    nudge_mode: 'boundary',
    flexible: false,
    active: true,
    notes: null,
    ...overrides,
  };
}

function makeSchedule(overrides: Partial<DaySchedule> = {}): DaySchedule {
  return {
    target_date: '2026-04-06',
    slices: [],
    all_day_commitments: [],
    timed_commitments: [],
    has_conflicts: false,
    ...overrides,
  };
}

describe('schedule metadata and guards', () => {
  it('defines Monday-first weekdays and resolves category metadata', () => {
    expect(WEEKDAYS).toHaveLength(7);
    expect(WEEKDAYS[0]).toEqual({ dayOfWeek: 0, short: 'Mon', label: 'Monday' });
    expect(WEEKDAYS[6]).toEqual({ dayOfWeek: 6, short: 'Sun', label: 'Sunday' });
    expect(resolveCategoryMeta(null)).toEqual(CATEGORY_META.general);
    expect(resolveCategoryMeta('health')).toEqual(CATEGORY_META.health);
    expect(resolveCategoryMeta('custom_tag')).toEqual({
      label: 'custom_tag',
      badgeVariant: 'idle',
    });
  });

  it('flags Kratos and explicitly read-only entries', () => {
    expect(isReadOnlyKratos('kratos')).toBe(true);
    expect(isReadOnlyKratos('manual', true)).toBe(true);
    expect(isReadOnlyKratos('iris', false)).toBe(false);
    expect(isReadOnlyKratos(null)).toBe(false);
  });
});

describe('commitment resolution', () => {
  it('maps a slice to a fallback commitment defaulting null source to iris', () => {
    const slice = makeSlice({
      source_id: 42,
      title: 'Draft Review',
      start_minute: 600,
      end_minute: 645,
      source: null,
      nudge_mode: 'two-stage',
      urgent_quiet_bypass: true,
      notes: 'Bring notes',
      has_conflict: true,
      tentative: true,
      read_only: true,
    });

    const fallback = sliceToFallbackCommitment(slice, '2026-04-06');
    expect(fallback).toMatchObject({
      id: 42,
      title: 'Draft Review',
      target_date: '2026-04-06',
      source: 'iris',
      all_day: false,
      nudge_mode: 'two-stage',
      urgent_quiet_bypass: true,
      notes: 'Bring notes',
      has_conflict: true,
      tentative: true,
      read_only: true,
    });
  });

  it('prefers matching timed commitment over fallback', () => {
    const timed = makeCommitment({ id: 7, title: 'Matched Title' });
    const slice = makeSlice({ source_id: 7, title: 'Slice Title', kind: 'commitment' });
    const schedule = makeSchedule({ timed_commitments: [timed] });

    expect(resolveCommitmentForSlice(slice, schedule, '2026-04-06')).toBe(timed);
    expect(resolveCommitmentForSlice(makeSlice({ source_id: 99 }), schedule, '2026-04-06').title).toBe(
      'Focus Block'
    );
    expect(resolveCommitmentForSlice(slice, undefined, '2026-04-06').id).toBe(7);
  });

  it('collects and deduplicates tentative commitments in priority order', () => {
    const allDay = makeCommitment({ id: 1, title: 'All day hold', all_day: true, tentative: true });
    const matchedTimed = makeCommitment({ id: 2, title: 'Timed match', tentative: true });
    const extraTimed = makeCommitment({ id: 4, title: 'Extra timed', tentative: true });
    const confirmed = makeCommitment({ id: 5, title: 'Confirmed', tentative: false });
    const schedule = makeSchedule({
      all_day_commitments: [allDay, confirmed],
      timed_commitments: [matchedTimed, extraTimed],
      slices: [
        makeSlice({ kind: 'grid_block', source_id: 9, tentative: true }),
        makeSlice({ kind: 'commitment', source_id: 2, title: 'Slice 2', tentative: true }),
        makeSlice({ kind: 'commitment', source_id: 3, title: 'Slice only', tentative: true }),
        makeSlice({ kind: 'commitment', source_id: 1, title: 'Dup all day', tentative: true }),
      ],
    });

    const result = getTentativeCommitments(schedule);
    expect(result.map((c) => `${c.id}:${c.title}`)).toEqual([
      '1:All day hold',
      '2:Timed match',
      '3:Slice only',
      '4:Extra timed',
    ]);
  });
});

describe('formatting helpers', () => {
  it('formats hydrated workout details with and without notes', () => {
    const workout: HydratedWorkout = {
      title: 'Upper A',
      workout_type: 'Strength',
      emphasis: 'Hypertrophy',
      notes: 'Keep RPE 8',
      attached_grid_block_id: 1,
      placement: 'grid_block',
    };
    expect(formatHydratedWorkoutDetail(null)).toBe('');
    expect(formatHydratedWorkoutDetail(workout)).toBe('Hypertrophy - Strength');
    expect(formatHydratedWorkoutDetail(workout, true)).toBe('Hypertrophy - Strength - Keep RPE 8');
    expect(formatHydratedWorkoutDetail({ ...workout, emphasis: null }, true)).toBe(
      'Strength - Keep RPE 8'
    );
  });

  it('formats minutes, ranges, durations, and nap durations', () => {
    expect(formatMinute(-10)).toBe('00:00');
    expect(formatMinute(545.6)).toBe('09:06');
    expect(formatMinute(1500)).toBe('24:00');
    expect(formatMinuteRange(480, 570)).toBe('08:00 - 09:30');
    expect(formatDuration(-5)).toBe('0m');
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(135)).toBe('2h 15m');
    expect(formatNapDuration(1.5)).toBe('1h 30m');
    expect(formatNapDuration(-0.5)).toBe('0m');
  });

  it('parses and converts HH:MM time inputs strictly', () => {
    expect(parseTimeToMinute(' 09:30 ')).toBe(570);
    expect(parseTimeToMinute('24:00')).toBe(1440);
    expect(parseTimeToMinute('24:01')).toBeNull();
    expect(parseTimeToMinute('25:00')).toBeNull();
    expect(parseTimeToMinute('12:60')).toBeNull();
    expect(parseTimeToMinute('9:30')).toBeNull();
    expect(minuteToTimeInput(-5)).toBe('00:00');
    expect(minuteToTimeInput(1440)).toBe('23:59');
  });
});

describe('timeline, progress, and grouping', () => {
  it('merges slices and naps sorted by start then end minute', () => {
    const nap: NapRecoveryBlock = {
      start_at: '2026-04-06T13:00:00+12:00',
      end_at: '2026-04-06T13:30:00+12:00',
      start_minute: 780,
      end_minute: 810,
      duration_hours: 0.5,
    };
    const entries = buildTimelineEntries(
      [
        makeSlice({ slice_id: 'late', start_minute: 780, end_minute: 840 }),
        makeSlice({ slice_id: 'early', start_minute: 540, end_minute: 600 }),
      ],
      [nap]
    );
    expect(entries.map((entry) => (entry.kind === 'nap' ? entry.key : entry.slice.slice_id))).toEqual([
      'early',
      'nap-780-810-0',
      'late',
    ]);
  });

  it('computes clamped slice progress and handles zero-duration slices', () => {
    expect(computeSliceProgress(600, 660, 590)).toEqual({
      elapsedMinutes: 0,
      remainingMinutes: 70,
      percent: 0,
    });
    expect(computeSliceProgress(600, 660, 615)).toEqual({
      elapsedMinutes: 15,
      remainingMinutes: 45,
      percent: 25,
    });
    expect(computeSliceProgress(600, 660, 700)).toEqual({
      elapsedMinutes: 60,
      remainingMinutes: 0,
      percent: 100,
    });
    expect(computeSliceProgress(600, 600, 600)).toEqual({
      elapsedMinutes: 0,
      remainingMinutes: 0,
      percent: 0,
    });
  });

  it('groups grid blocks by weekday 0..6 sorted by start_minute', () => {
    const grouped = groupBlocksByWeekday([
      makeBlock({ id: 2, day_of_week: 0, start_minute: 720 }),
      makeBlock({ id: 1, day_of_week: 0, start_minute: 540 }),
      makeBlock({ id: 3, day_of_week: 4, start_minute: 600 }),
      makeBlock({ id: 4, day_of_week: 9, start_minute: 600 }),
    ]);
    expect(Object.keys(grouped)).toEqual(['0', '1', '2', '3', '4', '5', '6']);
    expect(grouped[0].map((b) => b.id)).toEqual([1, 2]);
    expect(grouped[4].map((b) => b.id)).toEqual([3]);
    expect(grouped[1]).toEqual([]);
  });
});

describe('Auckland clock helpers', () => {
  it('computes Monday-based weekday index and guards invalid dates', () => {
    expect(getAucklandWeekdayIndex('2026-04-06')).toBe(0);
    expect(getAucklandWeekdayIndex('2026-04-12')).toBe(6);
    expect(getAucklandWeekdayIndex('invalid')).toBe(0);
  });

  it('converts UTC instants to Pacific/Auckland across NZDT, NZST, and midnight', () => {
    // 2026-01-15T11:00:00Z is 2026-01-16 00:00 NZDT (+13)
    expect(getAucklandClockSnapshot(new Date('2026-01-15T11:00:00Z'))).toEqual({
      isoDate: '2026-01-16',
      minuteOfDay: 0,
      weekdayIndex: 4,
    });
    // 2026-07-15T01:30:00Z is 2026-07-15 13:30 NZST (+12)
    expect(getAucklandClockSnapshot(new Date('2026-07-15T01:30:00Z'))).toEqual({
      isoDate: '2026-07-15',
      minuteOfDay: 810,
      weekdayIndex: 2,
    });
  });
});
