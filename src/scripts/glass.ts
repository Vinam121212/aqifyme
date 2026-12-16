// Liquid glass: a specular highlight that follows the cursor across any .card/.glass, and real refraction
// (an SVG displacement backdrop filter) on Chromium, the only engine that renders backdrop-filter: url().
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initGlass(): void {
  const ua = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData;
  if (ua?.brands.some((b) => /Chromium/.test(b.brand))) document.documentElement.classList.add('refract');
  if (reduce()) return;
  let last: HTMLElement | null = null;
  addEventListener('pointermove', (e) => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('.card, .glass') ?? null;
    if (last && last !== el) last.classList.remove('lit');
    last = el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
    el.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
    el.classList.add('lit');
  }, { passive: true });
}
