import { prefSet } from './consent';

export function initTheme(): void {
  const btn = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
  if (!btn) return;
  const root = document.documentElement;
  const sync = () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    btn.setAttribute('aria-label', `Switch to ${next} theme`);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', root.dataset.theme === 'dark' ? '#07060b' : '#ffffff');
  };
  btn.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    prefSet('aqf_theme', root.dataset.theme);
    sync();
    document.dispatchEvent(new CustomEvent('aqf:theme'));
  });
  sync();
}
