/**
 * Свіжі ціни без перезбірки сайту.
 *
 * 1. Позначка «Уточнюйте актуальну ціну за телефоном» перераховується за поточною датою
 *    (сторінка могла бути зібрана давно).
 * 2. Якщо задано PUBLIC_GAS_URL — тягнемо прайс з Google Таблиці (`?action=prices`) і, якщо його
 *    дата новіша за дату збірки, оновлюємо числа й дату. Нові позиції не додаються (лише HTML після
 *    перезбірки). Будь-яка помилка — мовчки лишаємо ціни зі збірки.
 */
import { formatDate, formatPrice, type PriceLike } from '~/lib/price';
import { isStale } from '~/lib/prices-schema';

interface LiveItem extends PriceLike {
  id: string;
  visible: boolean;
}
interface LivePrices {
  updatedAt: string;
  items: LiveItem[];
}

// window.rkGasUrl — лише для e2e-тестів (tests/e2e/prices.spec.ts)
const GAS = ((window as { rkGasUrl?: string }).rkGasUrl ?? import.meta.env.PUBLIC_GAS_URL ?? '').trim();
const CACHE_KEY = 'rk-prices';
const CACHE_MS = 5 * 60 * 1000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const lang = document.documentElement.lang === 'ru' ? 'ru' : 'uk';
const roots = [...document.querySelectorAll<HTMLElement>('[data-prices-updated]')];

const isNum = (v: unknown) => v === null || (typeof v === 'number' && v > 0 && Number.isFinite(v));
function valid(d: unknown): d is LivePrices {
  if (!d || typeof d !== 'object') return false;
  const o = d as Record<string, unknown>;
  if (o.ok !== true || typeof o.updatedAt !== 'string' || !ISO.test(o.updatedAt) || !Array.isArray(o.items))
    return false;
  return o.items.every((it: Record<string, unknown>) => {
    const note = it?.note as Record<string, unknown> | undefined;
    return (
      typeof it?.id === 'string' &&
      isNum(it.price) &&
      isNum(it.price_from) &&
      isNum(it.price_to) &&
      typeof note?.uk === 'string' &&
      typeof note?.ru === 'string'
    );
  });
}

function markStale(date: string) {
  const stale = isStale(date);
  for (const root of roots) root.querySelector('[data-prices-stale]')?.classList.toggle('hidden', !stale);
}

function setDate(date: string) {
  for (const root of roots) {
    root.dataset.pricesUpdated = date;
    const el = root.querySelector<HTMLElement>('[data-prices-date]');
    if (el?.dataset.label) el.textContent = el.dataset.label.replace('{date}', formatDate(date));
  }
}

const span = (cls: string, text: string) => {
  const s = document.createElement('span');
  s.className = cls;
  s.textContent = text;
  return s;
};

/** Класи як у розмітці: PriceTable (таблиця / картка), головна (темне тло). */
const STYLES: Record<string, { num: string; unit: string; text: string }> = {
  '': {
    num: 'font-semibold text-graphite tabular',
    unit: 'text-sm text-steel-ink',
    text: 'font-semibold text-copper-ink',
  },
  card: {
    num: 'font-display text-xl font-semibold text-graphite tabular',
    unit: 'text-sm text-steel-ink',
    text: 'font-display text-lg font-semibold text-copper-ink',
  },
  // Картка послуги на головній (ServiceCard): усе одним стилем
  svc: {
    num: 'font-display text-lg font-semibold text-graphite tabular',
    unit: 'font-display text-lg font-semibold text-graphite',
    text: 'font-display text-lg font-semibold text-graphite',
  },
  dark: {
    num: 'font-display font-semibold text-copper-light tabular',
    unit: 'text-sm text-steel',
    text: 'font-display font-semibold text-copper-light',
  },
};

function renderCell(cell: HTMLElement, item: LiveItem) {
  const p = formatPrice(item, lang);
  const st = STYLES[cell.dataset.priceCell ?? ''] ?? STYLES['']!;
  if (p.isNumeric) {
    cell.replaceChildren(span(st.num, p.value), document.createTextNode(' '), span(st.unit, p.unit));
  } else {
    cell.replaceChildren(span(st.text, p.value));
  }
}

function apply(data: LivePrices) {
  const built = roots[0]?.dataset.pricesUpdated ?? '';
  if (data.updatedAt <= built) return;
  const byId = new Map(data.items.filter((i) => i.visible !== false).map((i) => [i.id, i]));
  for (const row of document.querySelectorAll<HTMLElement>('[data-price-id]')) {
    const item = byId.get(row.dataset.priceId!);
    const cell = row.querySelector<HTMLElement>('[data-price-cell]');
    if (item && cell) renderCell(cell, item);
  }
  setDate(data.updatedAt);
  markStale(data.updatedAt);
}

async function load(): Promise<LivePrices | null> {
  try {
    const hit = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? 'null');
    if (hit && Date.now() - hit.t < CACHE_MS && valid(hit.d)) return hit.d;
  } catch {
    /* немає sessionStorage */
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const url = `${GAS}${GAS.includes('?') ? '&' : '?'}action=prices`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const d: unknown = await res.json();
    if (!valid(d)) return null;
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), d }));
    } catch {
      /* переповнено */
    }
    return d;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

if (roots.length) {
  markStale(roots[0]!.dataset.pricesUpdated ?? '');
  if (GAS) {
    const run = () => load().then((d) => d && apply(d));
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 3000 });
    else setTimeout(run, 1500);
  }
}
