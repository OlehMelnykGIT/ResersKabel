/**
 * «Ресурс Кабель» — бекенд сайту на Google Apps Script.
 * Скрипт прив'язаний до Google Таблиці «Ресурс Кабель — CRM» (Розширення → Apps Script).
 *
 *   doGet  ?action=prices  — прайс з аркуша «Прайс» (JSON, кеш 5 хв)
 *   doPost                  — заявка з сайту: аркуш «Заявки» / «Обладнання», фото в Google Drive, Telegram
 *   pollTelegram            — (тригер щохвилини, якщо TG_BUTTONS=true) кнопки «Беру» / «Спам»
 *   onPriceEdit             — (тригер «При редагуванні») дата оновлення прайсу + позначка для перезбірки
 *   deployIfDirty           — (тригер раз на 5 хв) виклик Vercel Deploy Hook, якщо прайс змінювали
 *                             і після останньої правки минуло ≥ 15 хв (debounce)
 *
 * Секрети — ЛИШЕ в Script Properties (Налаштування проєкту → Властивості скрипту):
 *   TG_TOKEN            токен бота для заявок (обов'язково для Telegram)
 *   TG_CHAT_ID          чат/група, куди падають заявки
 *   TG_BUTTONS          true — кнопки «Беру»/«Спам» (за замовчуванням вимкнено; потрібен бот БЕЗ вебхука)
 *   DRIVE_FOLDER_ID     папка для фото заявок (необов'язково; інакше — «Заявки» в корені Диска власника)
 *   TURNSTILE_SECRET    секретний ключ Cloudflare Turnstile (необов'язково)
 *   VERCEL_DEPLOY_HOOK  URL Deploy Hook Vercel (необов'язково — автоперезбірка після зміни цін)
 *   SITE_URL            адреса сайту для сторінки «Дякуємо» без JS (за замовчуванням https://resurskabel.com.ua)
 *
 * Перше налаштування: запустіть функцію setup() з редактора (створить аркуші, заголовки, тригери).
 */

const SHEET = { LEADS: 'Заявки', EQUIPMENT: 'Обладнання', PRICES: 'Прайс', LOG: 'Журнал' };
const TZ = 'Europe/Kyiv';

// Колонки «Заявки» — саме в такому порядку (збігаються з полями KeyCRM на майбутнє).
// Після «Коментар» — службові колонки (вивіз, сторінка, мова).
const LEAD_HEADERS = [
  '№',
  'Дата і час',
  'Джерело',
  'UTM',
  'Тип',
  "Ім'я",
  'Телефон',
  'Компанія',
  'Місто',
  'Що здає',
  'Вага, кг',
  'Фото',
  'Статус',
  'Відповідальний',
  'Час першої відповіді',
  'Запропонована ціна, грн/кг',
  'Фактична вага',
  'Сума угоди',
  'Причина відмови',
  'Дата наступного контакту',
  'Коментар',
  'Вивіз',
  'Сторінка',
  'Мова',
];
const EQUIPMENT_HEADERS = [
  '№',
  'Дата і час',
  'Джерело',
  'UTM',
  'Тип',
  "Ім'я",
  'Телефон',
  'Компанія',
  'Місто',
  'Обладнання',
  'Статус',
  'Відповідальний',
  'Час першої відповіді',
  'Дата наступного контакту',
  'Коментар',
  'Сторінка',
  'Мова',
];
const LEAD_STATUSES = ['Нова', 'В роботі', 'Угода', 'Відмова', 'Спам'];
const EQUIPMENT_STATUSES = ['Нова', 'Консультація', 'КП', 'Переговори', 'Продано', 'Відмова', 'Спам'];
const LOG_HEADERS = ['Дата і час', 'Де', 'Помилка', 'Деталі'];

// Аркуш «Прайс»: колонки A–M, дата оновлення — у клітинці O1 (підпис у N1).
// Обов'язкові — PRICE_HEADERS; «на_картці» (M) необов'язкова: якщо колонки немає, усі «ні».
const PRICE_HEADERS = [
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
];
const PRICE_OPTIONAL = ['на_картці'];
const PRICE_ALL = PRICE_HEADERS.concat(PRICE_OPTIONAL);
const PRICE_DATE_LABEL = 'N1';
const PRICE_DATE_CELL = 'O1';

const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const RATE_LIMIT = 3; // заявок з одного телефону
const RATE_WINDOW_SEC = 600; // за 10 хвилин

/* =========================================================== утиліти */
const props_ = () => PropertiesService.getScriptProperties();
const prop_ = (k, def) => props_().getProperty(k) || def || '';
const ss_ = () => SpreadsheetApp.getActiveSpreadsheet();
const now_ = (fmt) => Utilities.formatDate(new Date(), TZ, fmt || 'dd.MM.yyyy HH:mm');
const str_ = (v, max) =>
  String(v == null ? '' : v)
    .trim()
    .slice(0, max || 500);
const esc_ = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const yes_ = (v) => /^(так|да|yes|true|1|\+|✓|✅)$/i.test(String(v).trim());

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function log_(where, err, details) {
  try {
    const sh = sheet_(SHEET.LOG, LOG_HEADERS);
    sh.appendRow([
      now_('dd.MM.yyyy HH:mm:ss'),
      where,
      String(err && err.message ? err.message : err),
      str_(details, 2000),
    ]);
  } catch (e) {
    console.error(where, err, e);
  }
}

function sheet_(name, headers) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (headers) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  }
  return sh;
}

/* ============================================================== GET */
function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || '';
  if (action === 'prices') return json_(getPricesCached_());
  return json_({ ok: true, service: 'resurskabel', time: new Date().toISOString() });
}

/* ============================================================= POST */
function doPost(e) {
  const raw = (e && e.postData && e.postData.contents) || '';
  const isJson = /^\s*\{/.test(raw);
  let data = {};
  try {
    data = isJson ? JSON.parse(raw) : Object.assign({}, (e && e.parameter) || {});
  } catch (err) {
    return respond_(false, 'bad_request', isJson, 'uk');
  }
  try {
    const res = handleLead_(data);
    return respond_(res.ok, res.error, isJson, data.lang);
  } catch (err) {
    log_('doPost', err, JSON.stringify(Object.assign({}, data, { photos: undefined })));
    return respond_(false, 'server_error', isJson, data.lang);
  }
}

/** JSON для fetch; без JS (звичайна форма) — проста сторінка з посиланням назад. */
function respond_(ok, error, isJson, lang) {
  if (isJson) return json_(ok ? { ok: true } : { ok: false, error: error || 'error' });
  const ru = lang === 'ru';
  const site = prop_('SITE_URL', 'https://resurskabel.com.ua');
  const title = ok
    ? ru
      ? 'Заявка отправлена'
      : 'Заявку надіслано'
    : ru
      ? 'Не удалось отправить заявку'
      : 'Не вдалося надіслати заявку';
  const text = ok
    ? ru
      ? 'Спасибо! Мы свяжемся с вами в ближайшее время.'
      : "Дякуємо! Ми зв'яжемося з вами найближчим часом."
    : ru
      ? 'Проверьте номер телефона или позвоните нам.'
      : 'Перевірте номер телефону або зателефонуйте нам.';
  const back = ru ? 'Вернуться на сайт' : 'Повернутися на сайт';
  const home = site + (ru ? '/ru/' : '/');
  return HtmlService.createHtmlOutput(
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<div style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:1rem;text-align:center">' +
      '<h1 style="font-size:1.5rem">' +
      esc_(title) +
      '</h1><p>' +
      esc_(text) +
      '</p>' +
      '<p><a href="' +
      esc_(home) +
      '" target="_top">' +
      esc_(back) +
      '</a></p></div>',
  ).setTitle(title);
}

/** Основна обробка заявки. Повертає {ok, error?}. */
function handleLead_(d) {
  // 1. Honeypot: бот заповнив приховане поле — удаємо успіх, нічого не пишемо
  if (str_(d.website)) return { ok: true };

  // 2. Телефон
  const digits = String(d.phone || '').replace(/\D/g, '');
  const norm = digits.startsWith('380') ? digits : digits.startsWith('0') ? '38' + digits : digits;
  if (!/^380\d{9}$/.test(norm)) return { ok: false, error: 'phone' };
  const phone =
    '+38 (' + norm.slice(2, 5) + ') ' + norm.slice(5, 8) + ' ' + norm.slice(8, 10) + ' ' + norm.slice(10, 12);

  // 3. Cloudflare Turnstile (якщо налаштовано)
  const tsSecret = prop_('TURNSTILE_SECRET');
  if (tsSecret) {
    const r = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'post',
      payload: { secret: tsSecret, response: str_(d['cf-turnstile-response'], 4000) },
      muteHttpExceptions: true,
    });
    if (!JSON.parse(r.getContentText() || '{}').success) return { ok: false, error: 'captcha' };
  }

  // 4. Антиспам: той самий телефон — не частіше 3 заявок за 10 хв
  const cache = CacheService.getScriptCache();
  const rlKey = 'rl:' + norm;
  const hits = Number(cache.get(rlKey) || 0);
  if (hits >= RATE_LIMIT) return { ok: false, error: 'rate_limited' };
  cache.put(rlKey, String(hits + 1), RATE_WINDOW_SEC);

  // 5. Запис у таблицю (під блокуванням — щоб № не дублювались)
  const isEquipment = Boolean(str_(d.product)) || d.group === 'equipment';
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let row;
  let num;
  let sheetKey;
  let folderUrl = '';
  let blobs = [];
  try {
    const sh = isEquipment ? sheet_(SHEET.EQUIPMENT, EQUIPMENT_HEADERS) : sheet_(SHEET.LEADS, LEAD_HEADERS);
    sheetKey = isEquipment ? 'E' : 'L';
    row = sh.getLastRow() + 1;
    num = row - 1;

    // Фото → Google Drive (лише для заявок на оцінку)
    blobs = photosToBlobs_(d.photos);
    if (blobs.length) folderUrl = savePhotos_(blobs, num, phone);

    const utm = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']
      .map((k) => str_(d[k], 120))
      .filter(Boolean)
      .join(' / ');
    const source = str_(d.utm_source, 120) || hostOf_(d.referrer) || 'сайт (прямий захід)';
    const type = d.clientType === 'company' ? 'Компанія' : 'Приватна особа';
    const lang = d.lang === 'ru' ? 'RU' : 'UK';
    const page = str_(d.page, 300);

    if (isEquipment) {
      sh.appendRow([
        num,
        now_(),
        source,
        utm,
        type,
        str_(d.name, 100),
        phone,
        str_(d.company, 150),
        str_(d.city, 120),
        str_(d.product, 200) || 'Обладнання (не вказано)',
        'Нова',
        '',
        '',
        '',
        str_(d.comment, 2000),
        page,
        lang,
      ]);
    } else {
      sh.appendRow([
        num,
        now_(),
        source,
        utm,
        type,
        str_(d.name, 100),
        phone,
        str_(d.company, 150),
        str_(d.city, 120),
        str_(d.groupName || d.group, 150),
        str_(d.weight, 60),
        blobs.length ? 'так, ' + blobs.length : 'ні',
        'Нова',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        str_(d.comment, 2000),
        d.pickup === 'yes' ? 'так' : d.pickup === 'no' ? 'ні' : '',
        page,
        lang,
      ]);
      if (folderUrl) {
        sh.getRange(row, LEAD_HEADERS.indexOf('Фото') + 1).setFormula(
          '=HYPERLINK("' + folderUrl + '","так, ' + blobs.length + '")',
        );
      }
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  // 6. Telegram. Збій тут не скасовує заявку: рядок уже в таблиці
  try {
    notifyTelegram_(d, { num, row, sheetKey, phone, isEquipment, folderUrl, blobs });
  } catch (err) {
    log_('Telegram', err, 'Заявка №' + num);
  }
  return { ok: true };
}

function hostOf_(url) {
  const m = String(url || '').match(/^https?:\/\/([^/]+)/i);
  return m ? m[1].replace(/^www\./, '') : '';
}

function photosToBlobs_(photos) {
  if (!Array.isArray(photos)) return [];
  let total = 0;
  const out = [];
  photos.slice(0, MAX_PHOTOS).forEach((p, i) => {
    if (!p || !p.data) return;
    const bytes = Utilities.base64Decode(String(p.data));
    total += bytes.length;
    if (total > MAX_PHOTO_BYTES) return;
    const type = /^image\/[\w.+-]+$/.test(p.type) ? p.type : 'application/octet-stream';
    const name = str_(p.name, 80).replace(/[^\w.\-а-яіїєґ ]/gi, '_') || 'photo-' + (i + 1) + '.jpg';
    out.push(Utilities.newBlob(bytes, type, name));
  });
  return out;
}

/** Фото в «Заявки/2026-12/№12 16.12 +38 (067)…» (доступ — лише власнику Диска). */
function savePhotos_(blobs, num, phone) {
  const rootId = prop_('DRIVE_FOLDER_ID');
  let root;
  if (rootId) root = DriveApp.getFolderById(rootId);
  else {
    const it = DriveApp.getRootFolder().getFoldersByName('Заявки');
    root = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder('Заявки');
  }
  const month = now_('yyyy-MM');
  const mIt = root.getFoldersByName(month);
  const monthFolder = mIt.hasNext() ? mIt.next() : root.createFolder(month);
  const folder = monthFolder.createFolder('№' + num + ' ' + now_('dd.MM HH-mm') + ' ' + phone);
  blobs.forEach((b) => folder.createFile(b));
  return folder.getUrl();
}

/* ========================================================= Telegram */
function tg_(method, payload) {
  const token = prop_('TG_TOKEN');
  if (!token) throw new Error('TG_TOKEN не задано в Script Properties');
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'post',
    payload: payload,
    muteHttpExceptions: true,
  });
  const body = JSON.parse(res.getContentText() || '{}');
  if (!body.ok) throw new Error(method + ': ' + res.getResponseCode() + ' ' + (body.description || ''));
  return body.result;
}

function notifyTelegram_(d, ctx) {
  const chat = prop_('TG_CHAT_ID');
  if (!prop_('TG_TOKEN') || !chat) {
    log_(
      'Telegram',
      'TG_TOKEN / TG_CHAT_ID не налаштовано — повідомлення не надіслано',
      'Заявка №' + ctx.num,
    );
    return;
  }
  const L = [];
  L.push(
    ctx.isEquipment
      ? '<b>⚙️ Заявка на обладнання №' + ctx.num + '</b>'
      : '<b>🟠 Нова заявка №' + ctx.num + '</b>',
  );
  L.push('');
  L.push('📞 <b>' + esc_(ctx.phone) + '</b>' + (str_(d.name) ? ' — ' + esc_(str_(d.name, 100)) : ''));
  L.push(
    '👤 ' +
      (d.clientType === 'company'
        ? 'Компанія' + (str_(d.company) ? ': ' + esc_(str_(d.company, 150)) : '')
        : 'Приватна особа'),
  );
  if (ctx.isEquipment) L.push('⚙️ ' + esc_(str_(d.product, 200) || 'Обладнання'));
  else if (str_(d.groupName || d.group)) L.push('♻️ ' + esc_(str_(d.groupName || d.group, 150)));
  if (str_(d.weight)) L.push('⚖️ ' + esc_(str_(d.weight, 60)));
  if (str_(d.city)) L.push('📍 ' + esc_(str_(d.city, 120)));
  if (d.pickup === 'yes') L.push('🚚 Потрібен вивіз');
  if (str_(d.comment)) L.push('💬 ' + esc_(str_(d.comment, 1500)));
  if (ctx.blobs.length)
    L.push(
      '🖼 Фото: ' + ctx.blobs.length + (ctx.folderUrl ? ' — <a href="' + ctx.folderUrl + '">папка</a>' : ''),
    );
  const utm = str_(d.utm_source)
    ? [d.utm_source, d.utm_medium, d.utm_campaign].filter(Boolean).join(' / ')
    : hostOf_(d.referrer);
  L.push('');
  L.push(
    '🔗 ' +
      esc_(utm || 'прямий захід') +
      ' · ' +
      (d.lang === 'ru' ? 'RU' : 'UK') +
      ' · ' +
      esc_(str_(d.page, 200)),
  );

  const payload = {
    chat_id: chat,
    text: L.join('\n').slice(0, 4000),
    parse_mode: 'HTML',
    disable_web_page_preview: 'true',
  };
  if (prop_('TG_BUTTONS') === 'true') {
    payload.reply_markup = JSON.stringify({
      inline_keyboard: [
        [
          { text: '✋ Беру', callback_data: 'take:' + ctx.sheetKey + ':' + ctx.row },
          { text: '🚫 Спам', callback_data: 'spam:' + ctx.sheetKey + ':' + ctx.row },
        ],
      ],
    });
  }
  tg_('sendMessage', payload);
  sendPhotos_(chat, ctx.blobs);
}

/** Фото: JPEG/PNG/WebP — альбомом (sendMediaGroup), інше (HEIC) — документами. */
function sendPhotos_(chat, blobs) {
  const photos = blobs.filter((b) => /^image\/(jpeg|png|webp)$/.test(b.getContentType()));
  const docs = blobs.filter((b) => photos.indexOf(b) === -1);
  [
    [photos, 'photo'],
    [docs, 'document'],
  ].forEach(([list, type]) => {
    if (!list.length) return;
    if (list.length === 1) {
      const p = { chat_id: chat };
      p[type] = list[0];
      tg_(type === 'photo' ? 'sendPhoto' : 'sendDocument', p);
      return;
    }
    const p = { chat_id: chat };
    p.media = JSON.stringify(list.map((_, i) => ({ type: type, media: 'attach://f' + i })));
    list.forEach((b, i) => (p['f' + i] = b));
    tg_('sendMediaGroup', p);
  });
}

/**
 * Кнопки «Беру» / «Спам». Вебхук на Apps Script ненадійний (web app відповідає 302, Telegram повторює),
 * тож тригер щохвилини забирає оновлення через getUpdates. Працює лише якщо в бота НЕМАЄ вебхука.
 */
function pollTelegram() {
  if (prop_('TG_BUTTONS') !== 'true' || !prop_('TG_TOKEN')) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const offset = Number(prop_('TG_OFFSET', '0'));
    const updates = tg_('getUpdates', {
      offset: String(offset),
      timeout: '0',
      allowed_updates: JSON.stringify(['callback_query']),
    });
    const cache = CacheService.getScriptCache();
    let next = offset;
    updates.forEach((u) => {
      next = Math.max(next, u.update_id + 1);
      if (cache.get('upd:' + u.update_id)) return; // дедуплікація
      cache.put('upd:' + u.update_id, '1', 21600);
      if (u.callback_query) {
        try {
          handleCallback_(u.callback_query);
        } catch (err) {
          log_('pollTelegram', err, JSON.stringify(u).slice(0, 1500));
        }
      }
    });
    if (next !== offset) props_().setProperty('TG_OFFSET', String(next));
  } catch (err) {
    log_(
      'pollTelegram',
      err,
      'Якщо «409 Conflict» — у бота висить вебхук: використайте окремого бота для заявок.',
    );
  } finally {
    lock.releaseLock();
  }
}

function handleCallback_(q) {
  const m = String(q.data || '').match(/^(take|spam):([LE]):(\d+)$/);
  if (!m) return tg_('answerCallbackQuery', { callback_query_id: q.id });
  const [, action, key, rowStr] = m;
  const row = Number(rowStr);
  const headers = key === 'E' ? EQUIPMENT_HEADERS : LEAD_HEADERS;
  const sh = sheet_(key === 'E' ? SHEET.EQUIPMENT : SHEET.LEADS, headers);
  const col = (name) => headers.indexOf(name) + 1;
  const who =
    [q.from.first_name, q.from.last_name].filter(Boolean).join(' ') || q.from.username || 'менеджер';
  const time = now_('HH:mm');

  let line;
  if (action === 'take') {
    const respCell = sh.getRange(row, col('Відповідальний'));
    if (!respCell.getValue()) respCell.setValue(who);
    const firstCell = sh.getRange(row, col('Час першої відповіді'));
    if (!firstCell.getValue()) firstCell.setValue(now_());
    const statusCell = sh.getRange(row, col('Статус'));
    if (statusCell.getValue() === 'Нова') statusCell.setValue(key === 'E' ? 'Консультація' : 'В роботі');
    line = '✅ Взяв: ' + who + ', ' + time;
  } else {
    sh.getRange(row, col('Статус')).setValue('Спам');
    line = '🚫 Спам (' + who + ', ' + time + ')';
  }

  const msg = q.message;
  if (msg) {
    const text = (msg.text || '') + '\n\n' + line;
    const p = { chat_id: String(msg.chat.id), message_id: String(msg.message_id), text: text.slice(0, 4096) };
    if (msg.entities) p.entities = JSON.stringify(msg.entities); // зберігаємо жирний шрифт і посилання
    tg_('editMessageText', p);
  }
  tg_('answerCallbackQuery', { callback_query_id: q.id, text: line });
}

/* ============================================================ Прайс */
/** Прайс із кешем на 5 хвилин. */
function getPricesCached_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('prices');
  if (hit) return JSON.parse(hit);
  const data = readPrices_();
  try {
    cache.put('prices', JSON.stringify(data), 300);
  } catch (e) {
    /* > 100 КБ — без кешу */
  }
  return data;
}

function num_(v) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return isFinite(n) && n > 0 ? n : null;
}

function readPrices_() {
  const sh = ss_().getSheetByName(SHEET.PRICES);
  if (!sh) return { ok: false, error: 'no_sheet' };
  const values = sh.getDataRange().getValues();
  const head = values[0].map((h) => String(h).trim());
  const idx = (name) => head.indexOf(name);
  const missing = PRICE_HEADERS.filter((h) => idx(h) === -1);
  if (missing.length) return { ok: false, error: 'bad_headers', missing: missing };
  const items = values
    .slice(1)
    .filter((r) => String(r[idx('id')]).trim() && String(r[idx('назва_uk')]).trim())
    .map((r) => ({
      id: String(r[idx('id')]).trim(),
      group: String(r[idx('група')]).trim(),
      name: {
        uk: String(r[idx('назва_uk')]).trim(),
        ru: String(r[idx('назва_ru')]).trim() || String(r[idx('назва_uk')]).trim(),
      },
      price: num_(r[idx('ціна')]),
      price_from: num_(r[idx('ціна_від')]),
      price_to: num_(r[idx('ціна_до')]),
      note: { uk: String(r[idx('примітка_uk')]).trim(), ru: String(r[idx('примітка_ru')]).trim() },
      sort: Number(r[idx('порядок')]) || 0,
      visible: yes_(r[idx('показувати')]),
      home: yes_(r[idx('на_головну')]),
      card: idx('на_картці') !== -1 && yes_(r[idx('на_картці')]),
    }));
  return { ok: true, updatedAt: priceDate_(sh.getRange(PRICE_DATE_CELL).getValue()), items: items };
}

/** Дата з клітинки O1: Date, «23.11.2026» або «2026-11-23» → «2026-11-23» (або '' якщо не дата). */
function priceDate_(d) {
  if (d instanceof Date) return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
  const s = String(d || '').trim();
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = s.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : '';
}

/**
 * Тригер «При редагуванні» (встановлює setup()). Зміни на аркуші «Прайс» →
 * дата оновлення = сьогодні, скидання кешу, позначка для перезбірки сайту.
 */
function onPriceEdit(e) {
  const sh = e && e.range && e.range.getSheet();
  if (!sh || sh.getName() !== SHEET.PRICES) return;
  if (e.range.getRow() < 2 || e.range.getColumn() > PRICE_ALL.length) return;
  sh.getRange(PRICE_DATE_CELL).setValue(new Date()).setNumberFormat('dd.MM.yyyy');
  CacheService.getScriptCache().remove('prices');
  props_().setProperty('PRICES_DIRTY', String(Date.now()));
}

const DEPLOY_DEBOUNCE_MS = 15 * 60 * 1000;

/**
 * Тригер раз на 5 хв: якщо прайс змінювали і після останньої правки минуло
 * ≥ 15 хв — перезбірка сайту (Vercel Deploy Hook). Поки менеджер редагує
 * кілька цін поспіль, сайт не перезбирається на кожну зміну.
 */
function deployIfDirty() {
  const dirty = prop_('PRICES_DIRTY');
  const hook = prop_('VERCEL_DEPLOY_HOOK');
  if (!dirty || !hook) return;
  if (Date.now() - Number(dirty) < DEPLOY_DEBOUNCE_MS) return;
  const res = UrlFetchApp.fetch(hook, { method: 'post', muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) {
    log_('deployIfDirty', 'Deploy Hook: ' + res.getResponseCode(), res.getContentText().slice(0, 500));
    return;
  }
  props_().deleteProperty('PRICES_DIRTY');
}

/* ===================================================== налаштування */
/** Запустіть один раз з редактора: аркуші, заголовки, списки статусів, тригери. Повторний запуск безпечний. */
function setup() {
  const leads = sheet_(SHEET.LEADS, LEAD_HEADERS);
  const eq = sheet_(SHEET.EQUIPMENT, EQUIPMENT_HEADERS);
  sheet_(SHEET.LOG, LOG_HEADERS);
  const prices = sheet_(SHEET.PRICES, PRICE_ALL);
  // Аркуш створено до появи колонки «на_картці» — додаємо заголовок, якщо клітинка порожня
  const cardHead = prices.getRange(1, PRICE_ALL.length);
  if (cardHead.getValue() === '') cardHead.setValue('на_картці').setFontWeight('bold');
  prices.getRange(PRICE_DATE_LABEL).setValue('Дата оновлення').setFontWeight('bold');

  const statusRule = (list) =>
    SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build();
  leads
    .getRange(2, LEAD_HEADERS.indexOf('Статус') + 1, leads.getMaxRows() - 1)
    .setDataValidation(statusRule(LEAD_STATUSES));
  eq.getRange(2, EQUIPMENT_HEADERS.indexOf('Статус') + 1, eq.getMaxRows() - 1).setDataValidation(
    statusRule(EQUIPMENT_STATUSES),
  );
  // Телефон — текстом (інакше «+38 (0…» Таблиця сприйме як формулу/число)
  leads.getRange(2, LEAD_HEADERS.indexOf('Телефон') + 1, leads.getMaxRows() - 1).setNumberFormat('@');
  eq.getRange(2, EQUIPMENT_HEADERS.indexOf('Телефон') + 1, eq.getMaxRows() - 1).setNumberFormat('@');
  const yesNo = SpreadsheetApp.newDataValidation().requireValueInList(['так', 'ні'], true).build();
  prices
    .getRange(2, PRICE_HEADERS.indexOf('показувати') + 1, prices.getMaxRows() - 1, 3)
    .setDataValidation(yesNo);

  // Тригери (старі з тими самими функціями видаляємо, щоб не дублювались)
  const ss = ss_();
  ScriptApp.getProjectTriggers()
    .filter((t) => ['onPriceEdit', 'deployIfDirty', 'pollTelegram'].indexOf(t.getHandlerFunction()) !== -1)
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onPriceEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('deployIfDirty').timeBased().everyMinutes(5).create();
  if (prop_('TG_BUTTONS') === 'true')
    ScriptApp.newTrigger('pollTelegram').timeBased().everyMinutes(1).create();
  console.log('Готово: аркуші й тригери налаштовано. TG_BUTTONS=' + (prop_('TG_BUTTONS') || 'false'));
}

/* ============================================================ тести */
/**
 * Тест заявки — запускайте на ТЕСТОВІЙ КОПІЇ таблиці (з тестовим ботом/чатом).
 * Створює рядок у «Заявки», папку з фото на Диску і повідомлення в Telegram.
 */
function testLead_() {
  // 1×1 px PNG
  const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  CacheService.getScriptCache().remove('rl:380670000000');
  const res = handleLead_({
    lang: 'uk',
    page: '/test',
    group: 'pryiom-kabeliu',
    groupName: 'Прийом кабелю (ТЕСТ)',
    weight: '100 кг',
    pickup: 'yes',
    city: 'Київ',
    phone: '+38 (067) 000 00 00',
    name: 'Тест',
    clientType: 'company',
    company: 'ТОВ Тест',
    comment: 'Тестова заявка з testLead_()',
    utm_source: 'test',
    utm_medium: 'manual',
    photos: [{ name: 'test.png', type: 'image/png', data: png }],
  });
  console.log('testLead_:', JSON.stringify(res));
  if (!res.ok) throw new Error('testLead_ не пройшов: ' + res.error);

  const spam = handleLead_({ phone: '+38 (067) 000 00 01', website: 'bot' });
  if (!spam.ok) throw new Error('honeypot має «удавати успіх»');
  const bad = handleLead_({ phone: '123' });
  if (bad.ok || bad.error !== 'phone') throw new Error('невалідний телефон має відхилятись');
  console.log('testLead_: OK');
}

/** Тест прайсу: читає аркуш «Прайс» і перевіряє формат відповіді. */
function testPrices_() {
  CacheService.getScriptCache().remove('prices');
  const p = readPrices_();
  if (!p.ok) throw new Error('readPrices_: ' + p.error + (p.missing ? ' ' + p.missing.join(', ') : ''));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.updatedAt))
    throw new Error('Немає дати в ' + SHEET.PRICES + '!' + PRICE_DATE_CELL);
  const bad = p.items.filter(
    (i) =>
      !i.group ||
      (i.price === null && i.price_from === null && i.price_to === null && !i.note.uk && i.visible),
  );
  console.log(
    'testPrices_: позицій ' +
      p.items.length +
      ', видимих ' +
      p.items.filter((i) => i.visible).length +
      ', без ціни й примітки (буде «Договірна»): ' +
      bad.length +
      ', дата ' +
      p.updatedAt,
  );
  const ids = p.items.map((i) => i.id);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dup.length) throw new Error('Повторювані id: ' + dup.join(', '));
  console.log('testPrices_: OK');
}
