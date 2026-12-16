import { describe, expect, it } from 'vitest';
import { barRows, hourProfile, lineChart } from '../../src/scripts/chart';

const times = ['2026-12-16T20:00', '2026-12-16T21:00', '2026-12-16T22:00', '2026-12-16T23:00', '2026-12-17T00:00'];

describe('lineChart', () => {
  it('breaks the line at missing values', () => {
    const svg = lineChart({ times, series: [{ label: 'AQI', values: [10, 20, null, 40, 50], colour: '#fff' }], unit: 'AQI' });
    expect(svg.match(/class="ln"/g)).toHaveLength(2);
  });
  it('describes min, max and now for screen readers', () => {
    const svg = lineChart({ times, series: [{ label: 'AQI', values: [10, 20, 30, 40, 50], colour: '#fff' }], nowIndex: 2, unit: 'AQI' });
    expect(svg).toContain('role="img"');
    expect(svg).toMatch(/aria-label="[^"]*lowest 10[^"]*highest 50[^"]*now 30/);
  });
  it('draws limit lines with labels and escapes them', () => {
    const svg = lineChart({ times, series: [{ label: 'x', values: [1, 2, 3, 4, 5], colour: '#fff' }], unit: 'µg/m³',
      hlines: [{ value: 15, label: 'WHO <15>', colour: '#0f0' }] });
    expect(svg).toContain('WHO &lt;15&gt;');
  });
  it('copes with an all-missing series', () => {
    const svg = lineChart({ times, series: [{ label: 'x', values: [null, null, null, null, null], colour: '#fff' }], unit: '' });
    expect(svg).toContain('No data');
  });
});

describe('barRows', () => {
  it('sizes bars in proportion to the largest value', () => {
    const html = barRows([{ label: 'A', value: 50, colour: '#f00', text: '50' }, { label: 'B', value: 100, colour: '#0f0', text: '100' }]);
    expect(html).toContain('width:50.0%');
    expect(html).toContain('width:100.0%');
  });
  it('marks your own row', () => {
    expect(barRows([{ label: 'Me', value: 1, colour: '#f00', text: '1', mine: true }])).toContain('class="brow mine"');
  });
});

describe('hourProfile', () => {
  it('draws 24 columns and names the worst and best hour', () => {
    const hours = Array.from({ length: 24 }, (_, h) => (h === 23 ? 100 : h === 14 ? 5 : 50));
    const html = hourProfile({ hours, worst: 23, best: 14 }, () => '#fff');
    expect(html.match(/class="hc"/g)).toHaveLength(24);
    expect(html).toContain('11 PM');
    expect(html).toContain('2 PM');
  });
});
