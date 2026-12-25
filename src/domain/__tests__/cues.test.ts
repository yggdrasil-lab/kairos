import { describe, expect, it } from 'vitest';
import type { FrictionNote, GridBlock, HabitCue, PassiveSignalStatus } from '../types';
import {
  formatBlockChipLabel,
  formatPassiveRuleLabel,
  FRICTION_TAG_META,
  FRICTION_TAG_OPTIONS,
  getActiveCuesForGridBlock,
  getBlockFrictionNotes,
  getMondayOfWeek,
  getPassiveRuleSelectOptions,
  groupCuesByZoneChain,
  PASSIVE_RULE_OPTIONS,
  resolvePassiveBadgeState,
  shiftIsoDate,
} from '../cues';

function makeCue(overrides: Partial<HabitCue> = {}): HabitCue {
  return {
    id: 1,
    title: 'Place shoes by door',
    zone_chain: 'Entryway',
    chain_order: 1,
    passive_rule: null,
    active: true,
    notes: null,
    grid_block_ids: [],
    recent_friction: [],
    ...overrides,
  };
}

function makeNote(overrides: Partial<FrictionNote> = {}): FrictionNote {
  return {
    id: 1,
    target_date: '2026-04-06',
    tag: 'tired',
    note: 'Low energy',
    habit_cue_id: 1,
    grid_block_id: 10,
    cue_title: 'Place shoes by door',
    block_title: 'Morning Walk',
    created_at: '2026-04-06T08:00:00Z',
    ...overrides,
  };
}

function makeBlock(overrides: Partial<GridBlock> = {}): GridBlock {
  return {
    id: 10,
    title: 'Morning Walk',
    day_of_week: 2,
    start_minute: 420,
    end_minute: 480,
    category: 'health',
    nudge_mode: 'boundary',
    flexible: false,
    active: true,
    notes: null,
    ...overrides,
  };
}

describe('passive rules and friction metadata', () => {
  it('exposes all four friction tag options', () => {
    expect(FRICTION_TAG_OPTIONS).toHaveLength(4);
    expect(FRICTION_TAG_OPTIONS[0]).toBe(FRICTION_TAG_META.tired);
  });

  it('formats canonical, legacy, unknown, and null passive rules', () => {
    expect(formatPassiveRuleLabel(null)).toBeNull();
    expect(formatPassiveRuleLabel('eir_morning_weigh_in')).toBe('Morning Weigh-in (Eir)');
    expect(formatPassiveRuleLabel('kratos_fast_completed')).toBe('Auto: Kratos fast logged');
    expect(formatPassiveRuleLabel('custom_signal')).toBe('Auto: custom_signal');
  });

  it('appends unknown or legacy passive rules to select options without mutating defaults', () => {
    const baseOptions = getPassiveRuleSelectOptions();
    expect(baseOptions).toEqual(PASSIVE_RULE_OPTIONS);

    const existingRule = getPassiveRuleSelectOptions('eir_morning_weigh_in');
    expect(existingRule).toHaveLength(PASSIVE_RULE_OPTIONS.length);

    const legacyOptions = getPassiveRuleSelectOptions('kratos_fast_completed');
    expect(legacyOptions).toHaveLength(PASSIVE_RULE_OPTIONS.length + 1);
    expect(legacyOptions[legacyOptions.length - 1]).toEqual({
      value: 'kratos_fast_completed',
      label: 'Auto: Kratos fast logged',
    });
  });

  it('resolves passive badge state for observed, pending, and missing signals', () => {
    expect(resolvePassiveBadgeState(null)).toBeNull();
    expect(resolvePassiveBadgeState('eir_fasted_walk_40m')).toEqual({
      label: 'Fasted Walk 40m (Eir)',
      variant: 'idle',
      observed: false,
    });

    const signals: Record<string, PassiveSignalStatus> = {
      eir_fasted_walk_40m: {
        rule_key: 'eir_fasted_walk_40m',
        label: 'Walk pending',
        observed: true,
        fact_label: '42m logged',
        observed_at: '2026-04-06T07:45:00Z',
        source: 'eir',
        peer_available: true,
      },
      kratos_workout_completed: {
        rule_key: 'kratos_workout_completed',
        label: 'No workout yet',
        observed: false,
        fact_label: null,
        observed_at: null,
        source: 'kratos',
        peer_available: true,
      },
    };

    expect(resolvePassiveBadgeState('eir_fasted_walk_40m', signals)).toEqual({
      label: '42m logged',
      variant: 'success',
      observed: true,
    });
    expect(resolvePassiveBadgeState('kratos_workout_completed', signals)).toEqual({
      label: 'No workout yet',
      variant: 'idle',
      observed: false,
    });
  });
});

describe('cue grouping and block filtering', () => {
  it('groups cues by trimmed zone chain and sorts deterministically', () => {
    const groups = groupCuesByZoneChain([
      makeCue({ id: 4, zone_chain: '   ', chain_order: 1 }),
      makeCue({ id: 3, zone_chain: 'Kitchen', chain_order: 2 }),
      makeCue({ id: 2, zone_chain: 'Kitchen', chain_order: 1 }),
      makeCue({ id: 1, zone_chain: 'Kitchen', chain_order: 1 }),
      makeCue({ id: 5, zone_chain: 'Desk', chain_order: 0 }),
    ]);

    expect(groups.map((g) => g.zoneChain)).toEqual(['Desk', 'General Zone', 'Kitchen']);
    expect(groups[2].cues.map((c) => c.id)).toEqual([1, 2, 3]);
  });

  it('returns only active cues anchored to the target grid block', () => {
    const cues = [
      makeCue({ id: 1, zone_chain: 'Kitchen', active: true, grid_block_ids: [10] }),
      makeCue({ id: 2, zone_chain: 'Kitchen', active: false, grid_block_ids: [10] }),
      makeCue({ id: 3, zone_chain: 'Desk', active: true, grid_block_ids: [20] }),
    ];

    const grouped = getActiveCuesForGridBlock(cues, 10);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].cues.map((c) => c.id)).toEqual([1]);
  });

  it('merges and deduplicates block friction notes sorted newest first', () => {
    const noteOld = makeNote({ id: 1, target_date: '2026-04-04', grid_block_id: 10 });
    const noteDup = makeNote({ id: 2, target_date: '2026-04-05', grid_block_id: 10 });
    const noteUnscoped = makeNote({ id: 3, target_date: '2026-04-06', grid_block_id: null });
    const noteOtherBlock = makeNote({ id: 4, target_date: '2026-04-07', grid_block_id: 99 });

    const cues = [
      makeCue({ id: 1, grid_block_ids: [10], recent_friction: [noteDup, noteUnscoped, noteOtherBlock] }),
      makeCue({ id: 2, grid_block_ids: [20], recent_friction: [makeNote({ id: 5, grid_block_id: null })] }),
    ];

    const result = getBlockFrictionNotes(cues, 10, [noteOld, noteDup, noteOtherBlock]);
    expect(result.map((n) => n.id)).toEqual([3, 2, 1]);
  });

  it('formats block chip labels with weekday fallback', () => {
    expect(formatBlockChipLabel(makeBlock({ day_of_week: 2, title: 'Morning Walk' }))).toBe(
      'Wed / Morning Walk'
    );
    expect(formatBlockChipLabel(makeBlock({ day_of_week: 99, title: 'Mystery' }))).toBe(
      'Day / Mystery'
    );
  });
});

describe('date helpers', () => {
  it('shifts ISO dates across month and year boundaries and guards invalid input', () => {
    expect(shiftIsoDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftIsoDate('not-a-date', 3)).toBe('not-a-date');
  });

  it('computes Monday of the week for any weekday', () => {
    expect(getMondayOfWeek('2026-04-06')).toBe('2026-04-06');
    expect(getMondayOfWeek('2026-04-08')).toBe('2026-04-06');
    expect(getMondayOfWeek('2026-04-12')).toBe('2026-04-06');
  });
});
