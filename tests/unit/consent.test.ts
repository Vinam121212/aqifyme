import { beforeEach, describe, expect, it } from 'vitest';
import { clearPrefs, getConsent, prefGet, prefSet, setConsent } from '../../src/scripts/consent';

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    get size() { return m.size; },
  };
}

beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = memoryStorage();
});

describe('consent-gated preferences', () => {
  it('stores nothing without consent', () => {
    prefSet('aqf_place', 'x');
    expect(prefGet('aqf_place')).toBeNull();
    expect(getConsent()).toBeNull();
  });
  it('stores preferences after consent', () => {
    setConsent({ preferences: true });
    prefSet('aqf_place', 'x');
    expect(prefGet('aqf_place')).toBe('x');
  });
  it('declining clears saved preferences', () => {
    setConsent({ preferences: true });
    prefSet('aqf_theme', 'light');
    setConsent({ preferences: false });
    expect(prefGet('aqf_theme')).toBeNull();
    expect(getConsent()).toEqual({ preferences: false });
  });
  it('clearPrefs removes every preference key', () => {
    setConsent({ preferences: true });
    for (const k of ['aqf_place', 'aqf_scale', 'aqf_theme']) prefSet(k, '1');
    clearPrefs();
    for (const k of ['aqf_place', 'aqf_scale', 'aqf_theme']) expect(localStorage.getItem(k)).toBeNull();
  });
  it('survives storage that throws', () => {
    const boom = () => { throw new Error('SecurityError'); };
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: boom, setItem: boom, removeItem: boom };
    expect(() => setConsent({ preferences: true })).not.toThrow();
    expect(() => prefSet('aqf_place', 'x')).not.toThrow();
    expect(prefGet('aqf_place')).toBeNull();
    expect(getConsent()).toBeNull();
  });
});
