/**
 * Налаштування сайту, яких немає в content/site.json.
 */

/**
 * Дні роботи — ОДНЕ значення для обох мов.
 * У старому site.json була суперечність: UK «ПН – НД», RU «Понедельник – Пятница».
 * TODO: уточнити графік у власника (див. TODO.md). Поки що — значення з основної (UK) версії.
 * Можливі значення: 'mo-su' | 'mo-fr' | 'mo-sa'
 */
export type ScheduleDays = 'mo-su' | 'mo-fr' | 'mo-sa';
export const SCHEDULE_DAYS = 'mo-su' as ScheduleDays;

/** Дні для Schema.org openingHoursSpecification. */
export const SCHEDULE_SCHEMA_DAYS: Record<ScheduleDays, string[]> = {
  'mo-su': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  'mo-fr': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  'mo-sa': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

/**
 * Бекенд — Google Apps Script web app (заявки, ціни). URL не секретний.
 * Порожньо — тестовий режим: форма нічого не надсилає, ціни — з content/prices.json.
 */
export const GAS_URL = (import.meta.env.PUBLIC_GAS_URL ?? '').trim();
export const TURNSTILE_SITEKEY = (import.meta.env.PUBLIC_TURNSTILE_SITEKEY ?? '').trim();

/** Позиції для міні-прайсу на головній: [slug послуги, індекс позиції в prices[]]. */
export const POPULAR_PRICES: [string, number][] = [
  ['pryiom-kabeliu', 0], // Мідний кабель в ізоляції
  ['pryiom-kabeliu', 1], // Автомобільна проводка
  ['pryiom-kabeliu', 8], // Одножильний алюмінієвий кабель
  ['pryiom-kolorovykh-metaliv', 1], // Мідь
  ['pryiom-kolorovykh-metaliv', 4], // Латунь
  ['pryiom-transformatoriv', 0], // Трансформатор мідний сухий
  ['pryiom-elektrodvyhuniv', 0], // Електродвигун з мідною обмоткою
  ['pryiom-elektrotekhnichnoho-brukhtu', 0], // Мідь електротехнічна
];

/** Машини, що показуються на головній (slug). */
export const HOME_PRODUCTS = [
  'vc-100-hranulyator-dlya-midnoho-drotu-100-180-khhod',
  'mashina-dlya-pererabotki-avtomobilnyh-provodov-v-x20-200-300-kgch',
  'mashyna-dlya-zachystky-kabeliv-stryper-en21',
  'mokryy-separator-mm-s3000-1000xlr',
];
