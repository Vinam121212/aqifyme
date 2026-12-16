import { describe, expect, it } from 'vitest';
import { skyState, weatherState } from '../../src/scripts/sky-state';

// Reference values printed by the Python aqifyme.sky (same maths as the old site)
describe('skyState', () => {
  it('matches Python at noon', () => {
    expect(skyState(3, 12)).toEqual({ aqi: 3, day: 1, dusk: 0, sx: 0.5, sy: 0.9 });
  });
  it('is night at midnight', () => {
    expect(skyState(1, 0)).toEqual({ aqi: 1, day: 0, dusk: 0, sx: 0.5, sy: 0.87 });
  });
  it('matches Python at dusk', () => {
    expect(skyState(2, 17.9)).toEqual({ aqi: 2, day: 0.5, dusk: 1, sx: 0.913, sy: 0.51 });
  });
});

describe('weatherState', () => {
  it('maps moderate rain', () => {
    expect(weatherState({ weather_code: 63, cloud_cover: 80 })).toEqual({ cloud: 0.8, rain: 0.75, snow: 0, storm: 0, fog: 0 });
  });
  it('maps fog', () => {
    expect(weatherState({ weather_code: 45, visibility: 900 })).toEqual({ cloud: 0, rain: 0, snow: 0, storm: 0, fog: 0.85 });
  });
  it('handles no data', () => {
    expect(weatherState(null)).toEqual({ cloud: 0, rain: 0, snow: 0, storm: 0, fog: 0 });
  });
});
