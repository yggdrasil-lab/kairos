import { describe, expect, it } from 'vitest';
import type { GridBlock } from '../types';
import {
  buildHourTicks,
  CATEGORY_CALENDAR_STYLES,
  computeBlockLayout,
  computeCalendarBounds,
  computeOpenGaps,
  computeTimeOffsetPx,
  DEFAULT_END_HOUR,
  DEFAULT_START_HOUR,
  DESKTOP_PX_PER_HOUR,
  MIN_VISUAL_BLOCK_PX,
  resolveCategoryCalendarStyle,
} from '../weekCalendar';

function makeBlock(overrides: Partial<GridBlock> = {}): GridBlock {
  return {
    id: 1,
    title: 'Focus',
    day_of_week: 0,
    start_minute: 540,
    end_minute: 600,
    category: 'deep_work',
    nudge_mode: 'boundary',
    flexible: false,
    active: true,
    notes: null,
    ...overrides,
  };
}

describe('week calendar styles and bounds', () => {
  it('resolves category styles with general fallback', () => {
    expect(resolveCategoryCalendarStyle('deep_work')).toBe(CATEGORY_CALENDAR_STYLES.deep_work);
    expect(resolveCategoryCalendarStyle(null)).toBe(CATEGORY_CALENDAR_STYLES.general);
    expect(resolveCategoryCalendarStyle('unknown')).toBe(CATEGORY_CALENDAR_STYLES.general);
  });

  it('uses default bounds when empty or contained, and expands when needed', () => {
    expect(computeCalendarBounds([])).toEqual({
      startHour: DEFAULT_START_HOUR,
      endHour: DEFAULT_END_HOUR,
    });
    expect(computeCalendarBounds([makeBlock({ start_minute: 540, end_minute: 720 })])).toEqual({
      startHour: DEFAULT_START_HOUR,
      endHour: DEFAULT_END_HOUR,
    });
    expect(computeCalendarBounds([makeBlock({ start_minute: 270, end_minute: 1410 })])).toEqual({
      startHour: 4,
      endHour: 24,
    });
  });

  it('computes offsets and hour ticks cleanly', () => {
    expect(computeTimeOffsetPx(570, 6, DESKTOP_PX_PER_HOUR)).toBe(210);
    expect(buildHourTicks(6, 10)).toEqual([6, 7, 8, 9]);
    expect(buildHourTicks(10, 10)).toEqual([]);
  });
});

describe('computeBlockLayout', () => {
  it('classifies micro, compact, and regular densities and enforces min height', () => {
    const micro = computeBlockLayout(makeBlock({ start_minute: 540, end_minute: 550 }), 6, 60);
    expect(micro).toEqual({
      topPx: 180,
      heightPx: MIN_VISUAL_BLOCK_PX,
      durationMinutes: 10,
      density: 'micro',
    });

    const compact = computeBlockLayout(makeBlock({ start_minute: 540, end_minute: 585 }), 6, 60);
    expect(compact.density).toBe('compact');
    expect(compact.heightPx).toBe(45);

    const regular = computeBlockLayout(makeBlock({ start_minute: 540, end_minute: 660 }), 6, 60);
    expect(regular.density).toBe('regular');
    expect(regular.heightPx).toBe(120);
  });

  it('clamps block height before a subsequent non-overlapping block', () => {
    const layout = computeBlockLayout(makeBlock({ start_minute: 540, end_minute: 550 }), 6, 60, 555);
    expect(layout.heightPx).toBe(15);

    const overlapping = computeBlockLayout(
      makeBlock({ start_minute: 540, end_minute: 600 }),
      6,
      60,
      570
    );
    expect(overlapping.heightPx).toBe(60);
  });
});

describe('computeOpenGaps', () => {
  it('finds open waking gaps ignoring inactive blocks and handling overlaps', () => {
    const blocks = [
      makeBlock({ id: 1, start_minute: 480, end_minute: 600 }),
      makeBlock({ id: 2, start_minute: 540, end_minute: 660 }),
      makeBlock({ id: 3, start_minute: 690, end_minute: 1200, active: false }),
      makeBlock({ id: 4, start_minute: 1200, end_minute: 1290 }),
    ];

    const gaps = computeOpenGaps(blocks, 6, 23, 45);
    expect(gaps).toEqual([
      { startMinute: 420, endMinute: 480, durationMinutes: 60 },
      { startMinute: 660, endMinute: 1200, durationMinutes: 540 },
    ]);
  });

  it('returns empty when window is invalid or gaps are shorter than threshold', () => {
    expect(computeOpenGaps([], 23, 6)).toEqual([]);
    expect(
      computeOpenGaps([makeBlock({ start_minute: 420, end_minute: 1300 })], 6, 23, 45)
    ).toEqual([]);
  });
});
