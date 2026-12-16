/**
 * Витягування змісту зі старого Bootstrap-HTML (body_html) у структуровані секції.
 *
 * Старий HTML не вставляється як є: документ обходиться в порядку читання і
 * перетворюється на потік токенів (мітка, заголовок, абзац, картка, список, FAQ,
 * таблиця, фото…), які потім групуються в секції. Сторінки нового сайту беруть
 * із секцій лише зміст і верстають його новими компонентами.
 */
import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import { sanitizeInline } from './sanitize';
import type { Lang } from '~/i18n/utils';

export interface ExImage {
  src: string;
  alt: string;
}
export interface ExItem {
  num?: string;
  title: string;
  text: string[];
  list: string[];
  img?: ExImage;
}
export interface ExFaq {
  q: string;
  a: string;
}
export interface ExSection {
  /** Класи найближчої <section> / верхнього контейнера — для вибору секцій на сторінках. */
  classes: string[];
  label?: string;
  title?: string;
  /** Абзаци: безпечний inline-HTML (strong, em, a, br). */
  paragraphs: string[];
  items: ExItem[];
  lists: string[][];
  /** Короткі «вільні» тексти: бейджі, назви товарів, цифри-факти. */
  chips: string[];
  images: ExImage[];
  faq: ExFaq[];
  specs: [string, string][];
  placeholders: string[];
  videos: string[];
}

type Token =
  | { t: 'label'; v: string }
  | { t: 'title'; v: string }
  | { t: 'heading'; v: string }
  | { t: 'p'; v: string }
  | { t: 'list'; v: string[] }
  | { t: 'card'; v: ExItem }
  | { t: 'chip'; v: string }
  | { t: 'num'; v: string }
  | { t: 'img'; v: ExImage }
  | { t: 'q'; v: string }
  | { t: 'a'; v: string }
  | { t: 'specs'; v: [string, string][] }
  | { t: 'placeholder'; v: string }
  | { t: 'video'; v: string };

type Tok = Token & { scope: Element | null };

const SKIP_TAGS = new Set(['style', 'script', 'svg', 'noscript', 'button', 'form', 'iframe', 'input', 'i']);
const BLOCK_TAGS = new Set([
  'div',
  'section',
  'article',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'table',
  'img',
  'blockquote',
  'figure',
]);
const HEADING_TAGS = new Set(['h3', 'h4', 'h5', 'h6']);

const LABEL_RE = /(^|-)label$/;
const LABEL_EXCLUDE_RE = /spec/;
const HEADING_CLASS_RE = /(^|-)(step-title|info-title)$/;
const DESC_CLASS_RE = /(^|-)(desc|subtitle|subhead-text)$/;
const NUM_CLASS_RE = /(^|-)(num|number)$/;
const BUTTON_CLASS_RE = /(^|-)(btn|btns|button)(-|$)|^btn/;

export const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

function classesOf(el: Element): string[] {
  return (el.attribs?.class ?? '').split(/\s+/).filter(Boolean);
}
const hasClass = (el: Element, re: RegExp) => classesOf(el).some((c) => re.test(c));

function isElement(n: AnyNode): n is Element {
  return n.type === 'tag' || n.type === 'script' || n.type === 'style';
}

export interface ExtractOptions {
  lang: Lang;
}

export function extractSections(html: string, opts: ExtractOptions): ExSection[] {
  const $ = cheerio.load(html, null, false);
  const tokens: Tok[] = [];

  const textOf = (el: Element) => {
    const c = $(el).clone();
    c.find('br').replaceWith(' ');
    c.find('style,script,svg,i').remove();
    return norm(c.text());
  };

  /** Найближча <section> (або верхній контейнер) — межа секції. */
  const scopeOf = (el: Element): Element | null => {
    let cur: Element | null = el;
    let top: Element | null = null;
    while (cur && cur.type === 'tag') {
      if (cur.name === 'section') return cur;
      top = cur;
      cur = cur.parent && isElement(cur.parent as AnyNode) ? (cur.parent as Element) : null;
    }
    return top;
  };

  const push = (el: Element, tok: Token) => tokens.push({ ...tok, scope: scopeOf(el) } as Tok);

  const isLeafish = (el: Element) =>
    !$(el)
      .find('*')
      .toArray()
      .some((e) => BLOCK_TAGS.has((e as Element).name));

  const headingsIn = (el: Element) =>
    $(el)
      .find('h3,h4,h5,h6')
      .add(
        $(el)
          .find('[class]')
          .filter((_, e) => hasClass(e as Element, HEADING_CLASS_RE)),
      );

  const isCard = (el: Element) => {
    if (el.name === 'section' || el.name === 'p' || HEADING_TAGS.has(el.name)) return false;
    if (hasClass(el, HEADING_CLASS_RE)) return false;
    const $el = $(el);
    if ($el.find('h1,h2,table,blockquote').length) return false;
    if ($el.find('[class]').filter((_, e) => hasClass(e as Element, LABEL_RE)).length) return false;
    if ($el.find('[class*="faq"]').length) return false;
    const hs = headingsIn(el);
    if (hs.length !== 1) return false;
    // Картка починається із заголовка (або фото/номера): абзаци перед ним — це текст секції
    const all = $el.find('*').toArray();
    const hIdx = all.indexOf(hs.get(0) as Element);
    const firstP = all.findIndex((e) => (e as Element).name === 'p' || (e as Element).name === 'ul');
    return firstP === -1 || firstP > hIdx;
  };

  const readCard = (el: Element): ExItem => {
    const $el = $(el);
    const h = headingsIn(el).first();
    const item: ExItem = { title: textOf(h.get(0) as Element), text: [], list: [] };
    const numEl = $el
      .find('[class]')
      .filter((_, e) => hasClass(e as Element, NUM_CLASS_RE))
      .first();
    if (numEl.length) item.num = textOf(numEl.get(0) as Element);
    const img = $el.find('img').first();
    if (img.length && img.attr('src')) item.img = { src: img.attr('src')!, alt: norm(img.attr('alt') ?? '') };
    $el.find('p').each((_, p) => {
      const v = sanitizeInline($(p).html() ?? '', opts.lang);
      if (v) item.text.push(v);
    });
    $el
      .find('[class]')
      .filter((_, e) => hasClass(e as Element, DESC_CLASS_RE) && (e as Element).name !== 'p')
      .each((_, d) => {
        const v = textOf(d as Element);
        if (v) item.text.push(v);
      });
    $el.find('li').each((_, li) => {
      const v = textOf(li as Element);
      if (v) item.list.push(v);
    });
    if (!item.text.length && !item.list.length) {
      // Пункти-div без <li>: кожен «листовий» блок — окремий пункт списку
      const leaves = $el
        .find('div,span')
        .toArray()
        .filter(
          (e) =>
            isLeafish(e as Element) &&
            !hasClass(e as Element, HEADING_CLASS_RE) &&
            !hasClass(e as Element, NUM_CLASS_RE) &&
            !$(e)
              .parents()
              .toArray()
              .some((p) => p !== el && $el.find(p).length && isLeafish(p as Element)),
        )
        .map((e) => textOf(e as Element))
        .filter((v) => v && v !== item.title);
      if (leaves.length > 1) item.list.push(...leaves);
    }
    if (!item.text.length && !item.list.length) {
      // Текст без <p>: усе, крім заголовка та номера
      const c = $el.clone();
      c.find('h3,h4,h5,h6,img,style,script,svg,i').remove();
      c.find('[class]')
        .filter((_, e) => hasClass(e as Element, HEADING_CLASS_RE) || hasClass(e as Element, NUM_CLASS_RE))
        .remove();
      c.find('br').replaceWith(' ');
      const rest = norm(c.text());
      if (rest) item.text.push(rest);
    }
    return item;
  };

  const visit = (node: AnyNode) => {
    if (node.type === 'text') {
      const v = norm((node as unknown as { data: string }).data);
      if (!v) return;
      const parent = node.parent as Element | null;
      if (!parent) return;
      if (/^\{[a-z-]+\}$/.test(v)) push(parent, { t: 'placeholder', v });
      else if (/^\d{1,3}\+?$/.test(v)) push(parent, { t: 'num', v });
      else push(parent, { t: 'chip', v });
      return;
    }
    if (!isElement(node)) return;
    const el = node;
    const tag = el.name;
    if (SKIP_TAGS.has(tag)) return;
    if (hasClass(el, BUTTON_CLASS_RE)) return;

    if (tag === 'blockquote' && hasClass(el, /tiktok-embed/)) {
      const cite = el.attribs.cite;
      if (cite) push(el, { t: 'video', v: cite });
      return;
    }
    if (tag === 'a') {
      const href = el.attribs.href ?? '';
      if (/tiktok\.com|youtube\.com|youtu\.be/.test(href)) {
        push(el, { t: 'video', v: href });
        return;
      }
      // Посилання-обгортки карток і CTA-кнопки — не контент
      if (!norm($(el).text())) {
        $(el)
          .children()
          .each((_, c) => visit(c));
        return;
      }
      return;
    }
    if (hasClass(el, LABEL_RE) && !hasClass(el, LABEL_EXCLUDE_RE)) {
      const v = textOf(el);
      if (v) push(el, { t: 'label', v });
      return;
    }
    if (hasClass(el, /faq-question$/)) {
      push(el, { t: 'q', v: textOf(el) });
      return;
    }
    if (hasClass(el, /faq-answer$/)) {
      push(el, { t: 'a', v: textOf(el) });
      return;
    }
    if (tag === 'h1' || tag === 'h2') {
      push(el, { t: 'title', v: textOf(el) });
      return;
    }
    if (isCard(el)) {
      push(el, { t: 'card', v: readCard(el) });
      return;
    }
    if (HEADING_TAGS.has(tag) || hasClass(el, HEADING_CLASS_RE)) {
      push(el, { t: 'heading', v: textOf(el) });
      return;
    }
    if (tag === 'p') {
      const raw = $(el).html() ?? '';
      const v = sanitizeInline(raw, opts.lang);
      if (/^\{[a-z-]+\}$/.test(norm($(el).text()))) push(el, { t: 'placeholder', v: norm($(el).text()) });
      else if (v) push(el, { t: 'p', v });
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = $(el)
        .children('li')
        .toArray()
        .map((li) => textOf(li as Element))
        .filter(Boolean);
      if (items.length) push(el, { t: 'list', v: items });
      return;
    }
    if (tag === 'table') {
      const rows: [string, string][] = [];
      $(el)
        .find('tr')
        .each((_, tr) => {
          const cells = $(tr)
            .children('td,th')
            .toArray()
            .map((c) => textOf(c as Element));
          if (cells.length >= 2 && cells[0]) rows.push([cells[0], cells.slice(1).join(' ')]);
        });
      if (rows.length) push(el, { t: 'specs', v: rows });
      return;
    }
    if (tag === 'img') {
      const src = el.attribs.src;
      if (src) push(el, { t: 'img', v: { src, alt: norm(el.attribs.alt ?? '') } });
      return;
    }
    if (hasClass(el, NUM_CLASS_RE)) {
      const v = textOf(el);
      if (v) push(el, { t: 'num', v });
      return;
    }
    if (hasClass(el, DESC_CLASS_RE) && isLeafish(el)) {
      const v = textOf(el);
      if (v) push(el, { t: 'p', v });
      return;
    }
    if (tag !== 'section' && tag !== 'article' && isLeafish(el)) {
      // Обгортки посилань-кнопок («Дізнатись ціну», «Зв'язатись») — не контент
      if ($(el).find('a').length) return;
      // Бейдж «<strong>значення</strong>підпис» → «значення|підпис» (див. splitChip)
      const strong = $(el).children('strong,b').first();
      const v =
        strong.length && norm($(el).text()) !== norm(strong.text())
          ? `${norm(strong.text())}|${norm($(el).clone().children('strong,b').first().remove().end().text())}`
          : textOf(el);
      if (!v) return;
      if (/^\{[a-z-]+\}$/.test(v)) push(el, { t: 'placeholder', v });
      else if (/^\d{1,2}$/.test(v)) push(el, { t: 'num', v });
      else push(el, { t: 'chip', v });
      return;
    }
    $(el)
      .contents()
      .each((_, c) => visit(c));
  };

  $.root()
    .contents()
    .each((_, c) => visit(c));

  return group(tokens);
}

const emptySection = (scope: Element | null): ExSection => ({
  classes: scope ? classesOf(scope) : [],
  paragraphs: [],
  items: [],
  lists: [],
  chips: [],
  images: [],
  faq: [],
  specs: [],
  placeholders: [],
  videos: [],
});

const isEmpty = (s: ExSection) =>
  !s.label &&
  !s.title &&
  !s.paragraphs.length &&
  !s.items.length &&
  !s.lists.length &&
  !s.chips.length &&
  !s.images.length &&
  !s.faq.length &&
  !s.specs.length &&
  !s.placeholders.length &&
  !s.videos.length;

function group(tokens: Tok[]): ExSection[] {
  const out: ExSection[] = [];
  let cur = emptySection(null);
  let scope: Element | null = null;
  let openItem: ExItem | null = null; // елемент, розпочатий «голим» заголовком
  let pendingNum: string | undefined;
  let pendingQ: string | null = null;

  const flush = (nextScope: Element | null) => {
    if (!isEmpty(cur)) out.push(cur);
    cur = emptySection(nextScope);
    openItem = null;
    pendingNum = undefined;
  };

  for (const tok of tokens) {
    if (tok.scope !== scope) {
      flush(tok.scope);
      scope = tok.scope;
    }
    switch (tok.t) {
      case 'label': {
        const hasBody =
          cur.title ||
          cur.paragraphs.length ||
          cur.items.length ||
          cur.lists.length ||
          cur.faq.length ||
          cur.specs.length ||
          cur.placeholders.length;
        if (cur.label || hasBody) flush(scope);
        cur.label = tok.v;
        break;
      }
      case 'title':
        if (cur.title || cur.items.length || cur.faq.length || cur.specs.length) {
          const keepLabel = !cur.title && !cur.items.length ? cur.label : undefined;
          flush(scope);
          if (keepLabel) cur.label = keepLabel;
        }
        cur.title = tok.v;
        openItem = null;
        break;
      case 'heading':
        openItem = { title: tok.v, text: [], list: [], num: pendingNum };
        pendingNum = undefined;
        cur.items.push(openItem);
        break;
      case 'card':
        if (pendingNum && !tok.v.num) tok.v.num = pendingNum;
        pendingNum = undefined;
        cur.items.push(tok.v);
        openItem = null;
        break;
      case 'num':
        pendingNum = tok.v;
        break;
      case 'p':
        if (openItem && !openItem.text.length && !openItem.list.length) openItem.text.push(tok.v);
        else {
          cur.paragraphs.push(tok.v);
          openItem = null;
        }
        break;
      case 'list':
        if (openItem && !openItem.list.length) openItem.list.push(...tok.v);
        else cur.lists.push(tok.v);
        break;
      case 'chip':
        // Цифра-факт: «5+» окремим елементом + підпис
        cur.chips.push(pendingNum ? `${pendingNum} ${tok.v}` : tok.v);
        pendingNum = undefined;
        break;
      case 'img':
        if (openItem && !openItem.img) openItem.img = tok.v;
        else cur.images.push(tok.v);
        break;
      case 'q':
        pendingQ = tok.v;
        break;
      case 'a':
        if (pendingQ) cur.faq.push({ q: pendingQ, a: tok.v });
        pendingQ = null;
        break;
      case 'specs':
        cur.specs.push(...tok.v);
        break;
      case 'placeholder':
        cur.placeholders.push(tok.v);
        break;
      case 'video':
        if (!cur.videos.includes(tok.v)) cur.videos.push(tok.v);
        break;
    }
  }
  flush(null);
  return out;
}

/** Усі пари питання/відповідь з документа. */
export const allFaq = (sections: ExSection[]) => sections.flatMap((s) => s.faq);

/** Секції-CTA старого шаблону (форма {callback}, кнопки месенджерів) — замінюються новими компонентами. */
export const isCtaSection = (s: ExSection) =>
  s.placeholders.includes('{callback}') ||
  s.classes.some((c) => /(^|-)(cta|bottom|form-section)(-|$)|banner-cta|cta-section/.test(c));

/** Бейдж/факт → { value, label }: «5+ років досвіду» → 5+ / років досвіду; «200 кг|Продуктивність». */
export function splitChip(chip: string): { value?: string; label: string } {
  if (chip.includes('|')) {
    const [value, label] = chip.split('|') as [string, string];
    return { value, label };
  }
  const m = chip.match(/^(\d[\d\s,.–-]*\+?)\s+(.+)$/);
  return m ? { value: m[1]!.trim(), label: m[2]! } : { label: chip };
}

/** «ТЕХНОЛОГІЇ, ДОСВІД ТА ВІДПОВІДАЛЬНІСТЬ» → «Технології, досвід та відповідальність» (лише для тексту капсом). */
export function sentenceCase(s: string): string {
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (!letters || letters !== letters.toUpperCase()) return s;
  const lower = s.toLocaleLowerCase('uk');
  const out = lower.charAt(0).toLocaleUpperCase('uk') + lower.slice(1);
  // Власні назви лишаються з великої: «по всій Україні», «Ресурс Кабель»
  return out
    .replace(
      /(^|[^\p{L}])(україн|украин|киї|киев|київ)/gu,
      (_, pre: string, w: string) => pre + w.charAt(0).toLocaleUpperCase('uk') + w.slice(1),
    )
    .replace(/ресурс кабель/gu, 'Ресурс Кабель');
}
