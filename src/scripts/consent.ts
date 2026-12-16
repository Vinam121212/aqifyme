// Consent and consent-gated storage. Nothing but the consent choice itself is stored until "Allow".
// Every storage call is wrapped: blocked storage (e.g. Safari private mode) must never break the page.
export interface Consent { preferences: boolean }
export const CONSENT_KEY = 'aqf_consent';
export const PREF_KEYS = ['aqf_place', 'aqf_scale', 'aqf_theme'] as const;

const store = (): Storage | null => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};

export function getConsent(): Consent | null {
  try {
    const v = JSON.parse(store()?.getItem(CONSENT_KEY) ?? 'null');
    return v && typeof v.preferences === 'boolean' ? { preferences: v.preferences } : null;
  } catch { return null; }
}

export function setConsent(c: Consent): void {
  try { store()?.setItem(CONSENT_KEY, JSON.stringify({ preferences: c.preferences, at: new Date().toISOString() })); } catch { /* ignore */ }
  if (!c.preferences) clearPrefs();
}

export function prefGet(key: string): string | null {
  if (!getConsent()?.preferences) return null;
  try { return store()?.getItem(key) ?? null; } catch { return null; }
}

export function prefSet(key: string, value: string): void {
  if (!getConsent()?.preferences) return;
  try { store()?.setItem(key, value); } catch { /* ignore */ }
}

export function clearPrefs(): void {
  for (const k of PREF_KEYS) {
    try { store()?.removeItem(k); } catch { /* ignore */ }
  }
}
