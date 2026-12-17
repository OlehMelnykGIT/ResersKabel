/**
 * Тести apps-script/Code.gs у Node з моками API Google (SpreadsheetApp, DriveApp, CacheService…).
 * Запуск: `npm run test:gas`. Перевіряє логіку; справжній запуск у Google — testLead_()/testPrices_() з редактора.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8');

function a1(ref) {
  const m = ref.match(/^([A-Z]+)(\d+)$/);
  const col = [...m[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  return [Number(m[2]), col];
}

class Sheet {
  constructor(name) {
    this.name = name;
    this.rows = [];
    this.formats = {};
  }
  getName() {
    return this.name;
  }
  getLastRow() {
    return this.rows.length;
  }
  getMaxRows() {
    return 1000;
  }
  appendRow(r) {
    this.rows.push([...r]);
  }
  setFrozenRows() {}
  get(r, c) {
    return this.rows[r - 1]?.[c - 1] ?? '';
  }
  set(r, c, v) {
    while (this.rows.length < r) this.rows.push([]);
    this.rows[r - 1][c - 1] = v;
  }
  getRange(a, b, nr = 1, nc = 1) {
    const [row, col] = typeof a === 'string' ? a1(a) : [a, b];
    const range = {
      getValue: () => this.get(row, col),
      setValue: (v) => (this.set(row, col, v), range),
      setValues: (vals) => (
        vals.forEach((r, i) => r.forEach((v, j) => this.set(row + i, col + j, v))),
        range
      ),
      setFormula: (f) => (this.set(row, col, f), range),
      setFontWeight: () => range,
      setNumberFormat: () => range,
      setDataValidation: () => range,
      getRow: () => row,
      getColumn: () => col,
      getSheet: () => this,
    };
    void nr;
    void nc;
    return range;
  }
  getDataRange() {
    const width = Math.max(...this.rows.map((r) => r.length));
    return { getValues: () => this.rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '')) };
  }
}

function makeEnv({ props = {}, tgFail = false } = {}) {
  const sheets = new Map();
  const cache = new Map();
  const propStore = new Map(Object.entries(props));
  const fetches = [];
  const folders = [];
  const ss = {
    getSheetByName: (n) => sheets.get(n) ?? null,
    insertSheet: (n) => (sheets.set(n, new Sheet(n)), sheets.get(n)),
  };
  const folder = (name) => {
    const f = {
      name,
      files: [],
      children: [],
      getFoldersByName: (n) => {
        const list = f.children.filter((c) => c.name === n);
        return { hasNext: () => list.length > 0, next: () => list.shift() };
      },
      createFolder: (n) => {
        const c = folder(n);
        f.children.push(c);
        folders.push(c);
        return c;
      },
      createFile: (b) => f.files.push(b),
      getUrl: () => `https://drive.test/${encodeURIComponent(name)}`,
    };
    return f;
  };
  const root = folder('root');
  const ctx = {
    console: { log() {}, error() {} },
    JSON,
    Date,
    Math,
    Number,
    String,
    Object,
    Array,
    isFinite,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      flush() {},
      newDataValidation: () => {
        const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) };
        return b;
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => propStore.get(k) ?? null,
        setProperty: (k, v) => propStore.set(k, v),
        deleteProperty: (k) => propStore.delete(k),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cache.get(k) ?? null,
        put: (k, v) => cache.set(k, v),
        remove: (k) => cache.delete(k),
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    Utilities: {
      formatDate: (d, _tz, fmt) => (fmt === 'yyyy-MM-dd' ? d.toISOString().slice(0, 10) : `fmt(${fmt})`),
      base64Decode: (s) => [...Buffer.from(s, 'base64')],
      newBlob: (bytes, type, name) => ({ bytes, getContentType: () => type, getName: () => name }),
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        fetches.push({ url, opts });
        let body = { ok: true, result: {} };
        if (url.includes('api.telegram.org') && tgFail)
          body = { ok: false, description: 'Bad Request: chat not found' };
        if (url.includes('/getUpdates')) body = { ok: true, result: ctx.__updates ?? [] };
        return { getContentText: () => JSON.stringify(body), getResponseCode: () => (body.ok ? 200 : 400) };
      },
    },
    DriveApp: { getRootFolder: () => root, getFolderById: () => root },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({
        content: s,
        setMimeType() {
          return this;
        },
      }),
    },
    HtmlService: {
      createHtmlOutput: (h) => ({
        html: h,
        setTitle() {
          return this;
        },
      }),
    },
    ScriptApp: { getProjectTriggers: () => [] },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  return { ctx, sheets, cache, propStore, fetches, folders };
}

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const lead = (extra = {}) => ({
  lang: 'uk',
  page: '/price',
  group: 'pryiom-kabeliu',
  groupName: 'Прийом кабелю',
  weight: '300 кг',
  pickup: 'yes',
  city: 'Київ',
  phone: '+38 (067) 123 45 67',
  name: 'Олег',
  clientType: 'company',
  company: 'ТОВ Тест',
  comment: '<b>тест</b>',
  utm_source: 'google',
  utm_medium: 'cpc',
  ...extra,
});
const post = (env, data) =>
  JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(data) } }).content);

test('заявка: рядок у «Заявки» в потрібному порядку колонок, фото на Диску, Telegram', () => {
  const env = makeEnv({ props: { TG_TOKEN: 't', TG_CHAT_ID: '1' } });
  const res = post(
    env,
    lead({
      photos: [
        { name: 'a.png', type: 'image/png', data: PNG },
        { name: 'b.png', type: 'image/png', data: PNG },
      ],
    }),
  );
  assert.deepEqual(res, { ok: true });
  const sh = env.sheets.get('Заявки');
  assert.equal(sh.rows[0][0], '№');
  assert.equal(sh.rows[0][20], 'Коментар');
  const r = sh.rows[1];
  assert.equal(r[0], 1); // №
  assert.equal(r[2], 'google'); // джерело
  assert.equal(r[3], 'google / cpc'); // UTM
  assert.equal(r[4], 'Компанія');
  assert.equal(r[6], '+38 (067) 123 45 67');
  assert.equal(r[7], 'ТОВ Тест');
  assert.equal(r[8], 'Київ');
  assert.equal(r[9], 'Прийом кабелю');
  assert.match(r[11], /^=HYPERLINK\("https:\/\/drive\.test\/.+","так, 2"\)$/);
  assert.equal(r[12], 'Нова');
  assert.equal(r[21], 'так'); // вивіз
  // Фото — у «Заявки/рік-місяць/№1 …»
  const leadFolder = env.folders.find((f) => f.name.startsWith('№1 '));
  assert.equal(leadFolder.files.length, 2);
  // Telegram: повідомлення (HTML-екранування) + альбом
  const msg = env.fetches.find((f) => f.url.endsWith('/sendMessage'));
  assert.match(msg.opts.payload.text, /Нова заявка №1/);
  assert.match(msg.opts.payload.text, /&lt;b&gt;тест&lt;\/b&gt;/);
  assert.ok(!msg.opts.payload.reply_markup, 'кнопки вимкнені за замовчуванням');
  const album = env.fetches.find((f) => f.url.endsWith('/sendMediaGroup'));
  assert.equal(JSON.parse(album.opts.payload.media).length, 2);
});

test('обладнання — окремий аркуш, статус «Нова»', () => {
  const env = makeEnv({ props: { TG_TOKEN: 't', TG_CHAT_ID: '1' } });
  post(env, lead({ product: 'Гранулятор VC-100', group: '' }));
  const r = env.sheets.get('Обладнання').rows[1];
  assert.equal(r[9], 'Гранулятор VC-100');
  assert.equal(r[10], 'Нова');
  assert.equal(env.sheets.get('Заявки'), undefined);
});

test('honeypot і невалідний телефон', () => {
  const env = makeEnv();
  assert.deepEqual(post(env, lead({ website: 'spam' })), { ok: true });
  assert.equal(env.sheets.size, 0, 'бот нічого не записав');
  assert.deepEqual(post(env, lead({ phone: '12345' })), { ok: false, error: 'phone' });
});

test('антиспам: не більше 3 заявок з одного телефону за 10 хв', () => {
  const env = makeEnv();
  for (let i = 0; i < 3; i++) assert.equal(post(env, lead()).ok, true);
  assert.deepEqual(post(env, lead()), { ok: false, error: 'rate_limited' });
  assert.equal(post(env, lead({ phone: '+38 (067) 123 45 68' })).ok, true);
});

test('Telegram недоступний — для користувача успіх, помилка в «Журнал»', () => {
  const env = makeEnv({ props: { TG_TOKEN: 't', TG_CHAT_ID: '1' }, tgFail: true });
  assert.deepEqual(post(env, lead()), { ok: true });
  assert.equal(env.sheets.get('Заявки').rows.length, 2);
  const log = env.sheets.get('Журнал').rows[1];
  assert.equal(log[1], 'Telegram');
  assert.match(log[2], /chat not found/);
});

test('кнопки бота: «Беру» записує відповідального й час, редагує повідомлення; дедуплікація', () => {
  const env = makeEnv({ props: { TG_TOKEN: 't', TG_CHAT_ID: '1', TG_BUTTONS: 'true' } });
  post(env, lead());
  const msg = env.fetches.find((f) => f.url.endsWith('/sendMessage'));
  const kb = JSON.parse(msg.opts.payload.reply_markup).inline_keyboard[0];
  assert.equal(kb[0].callback_data, 'take:L:2');
  const update = {
    update_id: 100,
    callback_query: {
      id: 'q1',
      data: 'take:L:2',
      from: { first_name: 'Іван' },
      message: {
        chat: { id: 1 },
        message_id: 7,
        text: 'Нова заявка №1',
        entities: [{ type: 'bold', offset: 0, length: 14 }],
      },
    },
  };
  env.ctx.__updates = [update, update]; // Telegram повторив оновлення
  env.ctx.pollTelegram();
  const r = env.sheets.get('Заявки').rows[1];
  assert.equal(r[13], 'Іван'); // відповідальний
  assert.ok(r[14]); // час першої відповіді
  assert.equal(r[12], 'В роботі');
  const edits = env.fetches.filter((f) => f.url.endsWith('/editMessageText'));
  assert.equal(edits.length, 1, 'дубль оновлення не обробляється вдруге');
  assert.match(edits[0].opts.payload.text, /✅ Взяв: Іван/);
  assert.equal(env.propStore.get('TG_OFFSET'), '101');
});

test('прайс: читання аркуша, кеш, дата, позначка для перезбірки', () => {
  const env = makeEnv({ props: { VERCEL_DEPLOY_HOOK: 'https://hook.test/deploy' } });
  const sh = env.ctx.SpreadsheetApp.getActiveSpreadsheet().insertSheet('Прайс');
  sh.appendRow([
    'id',
    'група',
    'назва_uk',
    'назва_ru',
    'ціна',
    'ціна_від',
    'ціна_до',
    'примітка_uk',
    'примітка_ru',
    'порядок',
    'показувати',
    'на_головну',
  ]);
  sh.appendRow([
    'k1',
    'pryiom-kabeliu',
    'Мідний кабель',
    'Медный кабель',
    '',
    80,
    200,
    '',
    '',
    1,
    'так',
    'так',
  ]);
  sh.appendRow(['k2', 'pryiom-kabeliu', 'Посріблені проводи', '', '', '', '', '', '', 2, 'так', 'ні']);
  sh.set(1, 15, new Date('2026-12-10T10:00:00Z'));
  const p = JSON.parse(env.ctx.doGet({ parameter: { action: 'prices' } }).content);
  assert.equal(p.ok, true);
  assert.equal(p.updatedAt, '2026-12-10');
  assert.deepEqual(p.items[0].name, { uk: 'Мідний кабель', ru: 'Медный кабель' });
  assert.equal(p.items[0].price_from, 80);
  assert.equal(p.items[0].home, true);
  assert.equal(p.items[0].card, false, 'немає колонки «на_картці» → false');
  assert.equal(p.items[1].price, null);
  assert.equal(p.items[1].name.ru, 'Посріблені проводи', 'порожня RU-назва → UK');
  assert.ok(env.cache.get('prices'), 'відповідь закешована');

  // Редагування ціни → дата, скидання кешу, позначка
  env.ctx.onPriceEdit({ range: sh.getRange(2, 6) });
  assert.ok(sh.get(1, 15) instanceof Date);
  assert.equal(env.cache.get('prices'), undefined);
  assert.ok(env.propStore.get('PRICES_DIRTY'));
  // Дата текстом (після імпорту CSV) → ISO
  sh.set(1, 15, '23.11.2026');
  assert.equal(env.ctx.readPrices_().updatedAt, '2026-11-23');
  sh.set(1, 15, new Date());
  env.ctx.deployIfDirty();
  assert.ok(
    !env.fetches.some((f) => f.url === 'https://hook.test/deploy'),
    'debounce: щойно редагували — ще не збираємо',
  );
  env.propStore.set('PRICES_DIRTY', String(Date.now() - 16 * 60 * 1000));
  env.ctx.deployIfDirty();
  assert.ok(env.fetches.some((f) => f.url === 'https://hook.test/deploy'));
  assert.equal(env.propStore.get('PRICES_DIRTY'), undefined);
});

test("прайс: необов'язкова колонка «на_картці»", () => {
  const env = makeEnv();
  const sh = env.ctx.SpreadsheetApp.getActiveSpreadsheet().insertSheet('Прайс');
  const head = ['id', 'група', 'назва_uk', 'назва_ru', 'ціна', 'ціна_від', 'ціна_до'];
  sh.appendRow(
    head.concat(['примітка_uk', 'примітка_ru', 'порядок', 'показувати', 'на_головну', 'на_картці']),
  );
  sh.appendRow(['m1', 'pryiom-elektrodvyhuniv', 'Ротор', '', 10, '', '', '', '', 1, 'так', 'ні', '']);
  sh.appendRow(['m2', 'pryiom-elektrodvyhuniv', 'Двигун', '', 40, '', '', '', '', 2, 'так', 'ні', 'так']);
  const p = JSON.parse(env.ctx.doGet({ parameter: { action: 'prices' } }).content);
  assert.equal(p.ok, true);
  assert.deepEqual(
    p.items.map((i) => [i.id, i.card]),
    [
      ['m1', false],
      ['m2', true],
    ],
  );
});

test('без JS (звичайний POST форми) — HTML-сторінка «Дякуємо»', () => {
  const env = makeEnv();
  const out = env.ctx.doPost({ postData: { contents: 'phone=...' }, parameter: lead({ lang: 'ru' }) });
  assert.match(out.html, /Заявка отправлена/);
  assert.match(out.html, /resurskabel\.com\.ua\/ru\//);
});
