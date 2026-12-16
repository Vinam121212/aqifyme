// Detail panels: any element with data-detail="<key>" opens a glass <dialog> with that key's content.
// ‹ › and ArrowLeft/ArrowRight move through the order, Esc closes (native dialog), focus returns to the opener,
// and #detail=<key> in the URL opens a panel on load.

export interface PanelContent { title: string; html: string; summary: string }
type Build = (key: string) => PanelContent;

let order: string[] = [];
let build: Build | null = null;
let currentKey: string | null = null;
let opener: HTMLElement | null = null;
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const dialog = () => q<HTMLDialogElement>('[data-panel]');

/** Keys whose boxes are on the page right now, in panel order. */
function available(): string[] {
  return order.filter((k) => k === 'aqi' || document.querySelector(`[data-detail="${CSS.escape(k)}"]`));
}

function setHash(key: string | null) {
  const url = new URL(location.href);
  url.hash = key ? `detail=${key}` : '';
  history.replaceState(history.state, '', key ? url.href : url.href.replace(/#$/, ''));
}

function render(key: string) {
  if (!build) return;
  const keys = available();
  const c = build(key);
  currentKey = key;
  q('[data-panel-title]').textContent = c.title;
  q('[data-panel-count]').textContent = keys.includes(key) ? `${keys.indexOf(key) + 1} of ${keys.length}` : '';
  const body = q('[data-panel-body]');
  body.innerHTML = c.html;
  body.scrollTop = 0;
  q('[data-panel-copy]').dataset.summary = c.summary;
  setHash(key);
}

export function openPanel(key: string): void {
  if (!build) return;
  const d = dialog();
  if (!d.open) {
    opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    render(key);
    d.showModal();
    q<HTMLButtonElement>('[data-panel-close]').focus();
  } else {
    render(key);
  }
}

export function closePanel(): void {
  const d = dialog();
  if (!d.open) return;
  document.dispatchEvent(new CustomEvent('aqf:panel-close', { detail: { el: d } }));
  currentKey = null;
  setHash(null);
  d.close();
}

/** Re-draw the open panel (e.g. when detail data arrives). */
export function refreshPanel(): void {
  if (dialog().open && currentKey) {
    const top = q('[data-panel-body]').scrollTop;
    render(currentKey);
    q('[data-panel-body]').scrollTop = top;
  }
}

function step(dir: 1 | -1) {
  const keys = available();
  if (!currentKey || !keys.length) return;
  const i = keys.indexOf(currentKey);
  const next = keys[(i + dir + keys.length) % keys.length];
  render(next);
  q('[data-panel-live]').textContent = `${q('[data-panel-title]').textContent}, ${q('[data-panel-count]').textContent}`;
}

function isInteractive(t: Element, box: Element) {
  const hit = t.closest('a, button, input, select, textarea, label, [role=listbox]');
  return hit !== null && hit !== box && box.contains(hit);
}

export function registerPanels(keys: string[], fn: Build): void {
  order = keys;
  build = fn;
  const d = dialog();
  document.addEventListener('click', (e) => {
    const t = e.target as Element;
    const box = t.closest<HTMLElement>('[data-detail]');
    if (!box || d.contains(box) || isInteractive(t, box)) return;
    opener = box;
    openPanel(box.dataset.detail!);
  });
  document.addEventListener('keydown', (e) => {
    const box = (e.target as Element).closest?.<HTMLElement>('[data-detail]');
    if (box && e.target === box && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      opener = box;
      openPanel(box.dataset.detail!);
    }
  });
  d.addEventListener('keydown', (e) => {
    if ((e.target as Element).closest('input, select, textarea')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });
  d.addEventListener('cancel', (e) => { e.preventDefault(); closePanel(); });
  d.addEventListener('close', () => {
    currentKey = null;
    setHash(null);
    const back = opener && document.contains(opener) ? opener : null;
    opener = null;
    back?.focus();
  });
  d.addEventListener('click', (e) => { if (e.target === d) closePanel(); });   // backdrop click
  q('[data-panel-close]').addEventListener('click', closePanel);
  q('[data-panel-prev]').addEventListener('click', () => step(-1));
  q('[data-panel-next]').addEventListener('click', () => step(1));
  q('[data-panel-copy]').addEventListener('click', async (e) => {
    const btn = e.currentTarget as HTMLElement;
    const label = btn.querySelector('span')!;
    try {
      await navigator.clipboard.writeText(btn.dataset.summary ?? '');
      label.textContent = 'Copied ✓';
    } catch {
      label.textContent = 'Copy failed';
    }
    setTimeout(() => { label.textContent = 'Copy'; }, 1600);
  });
}

/** The key in #detail=<key>, if any. */
export function hashKey(): string | null {
  const m = location.hash.match(/^#detail=([\w-]+)$/);
  return m ? m[1] : null;
}
