import { describe, expect, it } from 'vitest';
import { fmt, hourLabel, outlookSentence } from '../../src/scripts/format';

describe('fmt', () => {
  it('shows a dash for missing values', () => {
    expect(fmt(null)).toBe('—');
    expect(fmt(undefined)).toBe('—');
  });
  it('rounds to the given digits', () => {
    expect(fmt(12.345, 1)).toBe('12.3');
    expect(fmt(1234)).toBe('1,234');
  });
});

describe('hourLabel', () => {
  it('formats 12-hour labels', () => {
    expect(hourLabel('2026-12-16T15:00')).toBe('3 PM');
    expect(hourLabel('2026-12-16T00:00')).toBe('12 AM');
    expect(hourLabel('2026-12-16T12:00')).toBe('12 PM');
  });
});

describe('outlookSentence (same wording as the old site)', () => {
  it('worsen', () => {
    expect(outlookSentence({ kind: 'worsen', category: 'Poor', time: '2026-12-17T02:00', value: 250, low: null, high: null }, 'Moderate'))
      .toBe('Air quality is expected to worsen to Poor around 2 AM, peaking near 250.');
  });
  it('improve', () => {
    expect(outlookSentence({ kind: 'improve', category: 'Satisfactory', time: '2026-12-17T09:00', value: 88, low: null, high: null }, 'Moderate'))
      .toBe('Conditions should improve to Satisfactory by 9 AM (AQI ≈ 88).');
  });
  it('steady', () => {
    expect(outlookSentence({ kind: 'steady', category: 'Moderate', time: null, value: null, low: 120, high: 160 }, 'Moderate'))
      .toBe('Air quality will stay Moderate for the next 12 hours, between 120 and 160.');
  });
  it('none', () => {
    expect(outlookSentence({ kind: 'none', category: null, time: null, value: null, low: null, high: null }, 'Moderate'))
      .toBe('Air quality is currently moderate.');
  });
});
