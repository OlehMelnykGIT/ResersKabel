/**
 * Аналітика й атрибуція (підключається в Base.astro).
 *
 * - track(): події GA4 — ЛИШЕ за згоди на аналітику (window.rkConsent, див. CookieBanner).
 * - Кліки по контактах: click_phone / click_viber / click_telegram / click_whatsapp
 *   з параметром location (header | sticky | hero | form | footer | product | content) —
 *   береться з найближчого предка з атрибутом data-loc.
 * - UTM і referrer першого входу зберігаються в sessionStorage на 30 хвилин (для форми заявки).
 */

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    rkConsent?: { analytics: boolean; maps: boolean };
    rkTrack?: typeof track;
  }
}

export function track(name: string, params: Record<string, string | number | undefined> = {}): void {
  if (!window.rkConsent?.analytics || typeof window.gtag !== 'function') return;
  window.gtag('event', name, params);
}

export const locationOf = (el: Element | null): string =>
  el?.closest<HTMLElement>('[data-loc]')?.dataset.loc ?? 'content';

/* ------------------------------------------------------------- атрибуція */
export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
export type Attribution = Partial<Record<(typeof UTM_KEYS)[number] | 'referrer' | 'landing', string>> & {
  ts: number;
};
const ATTR_KEY = 'rk-attr';
const TTL = 30 * 60 * 1000;

export function readAttribution(): Attribution | null {
  try {
    const a = JSON.parse(sessionStorage.getItem(ATTR_KEY) ?? 'null') as Attribution | null;
    return a && Date.now() - a.ts < TTL ? a : null;
  } catch {
    return null;
  }
}

function captureAttribution(): void {
  try {
    const params = new URLSearchParams(location.search);
    const hasUtm = UTM_KEYS.some((k) => params.get(k));
    // Перший вхід у сесії (або нова UTM-мітка) — запам'ятовуємо; інакше лишаємо як є
    if (readAttribution() && !hasUtm) return;
    const ref =
      document.referrer && new URL(document.referrer).host !== location.host ? document.referrer : '';
    const a: Attribution = { ts: Date.now(), landing: location.pathname };
    for (const k of UTM_KEYS) {
      const v = params.get(k);
      if (v) a[k] = v.slice(0, 120);
    }
    if (ref) a.referrer = ref.slice(0, 300);
    sessionStorage.setItem(ATTR_KEY, JSON.stringify(a));
  } catch {
    /* sessionStorage недоступний (приватний режим) — без атрибуції */
  }
}

/* ------------------------------------------------------- кліки контактів */
const CONTACT_EVENTS: [RegExp, string][] = [
  [/^tel:/i, 'click_phone'],
  [/^viber:/i, 'click_viber'],
  [/^https?:\/\/(t\.me|telegram\.me)\//i, 'click_telegram'],
  [/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i, 'click_whatsapp'],
];

function onClick(e: MouseEvent): void {
  const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
  if (!a) return;
  const href = a.getAttribute('href') ?? '';
  const ev = CONTACT_EVENTS.find(([re]) => re.test(href));
  if (ev) track(ev[1], { location: locationOf(a), page: location.pathname });
}

captureAttribution();
document.addEventListener('click', onClick, { capture: true });
window.rkTrack = track;
