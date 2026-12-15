/** Іконка lucide за ключовими словами заголовка (uk/ru). */
const RULES: [RegExp, string][] = [
  [/зваж|взвеш|ваг|вес/i, 'lucide:scale'],
  [/транспорт|вивіз|вивез|вывоз|самовив|доставк|логіст/i, 'lucide:truck'],
  [/оплат|розрах|расч|ціна|цена|цін|вигідн|выгодн|вартіст|стоимост/i, 'lucide:banknote'],
  [/обладнан|оборудован|технолог|машин|лінії|линии/i, 'lucide:cog'],
  [/україн|украин|регіон|регион/i, 'lucide:map-pin'],
  [/обсяг|объём|объем|партії|партии|закупів|закуп/i, 'lucide:package'],
  [/екол|экол|повторн|вторичн|ресурс/i, 'lucide:recycle'],
  [/якіст|качеств|контрол|чист/i, 'lucide:badge-check'],
  [/підприєм|предприят|бізнес|бизнес|компан/i, 'lucide:building-2'],
  [/приват|частн|клієнт|клиент/i, 'lucide:users'],
  [/швидк|быстр|оператив/i, 'lucide:timer'],
  [/чесн|честн|прозор|відповідальн|ответствен/i, 'lucide:shield-check'],
  [/демонтаж|розбир|разбор/i, 'lucide:wrench'],
  [/мідь|медь|мідн|медн|латун|бронз|алюмін|алюмин|свин|метал/i, 'lucide:layers'],
  [/кабел|провод|провід|дріт/i, 'lucide:cable'],
  [/трансформ/i, 'lucide:zap'],
  [/двигун|двигател|мотор|генерат/i, 'lucide:cpu'],
  [/грануля|сепара|подрібн|измельч|дробл/i, 'lucide:factory'],
  [/заявк|консульт|фото/i, 'lucide:camera'],
];

export function iconFor(text: string, fallback = 'lucide:circle-check'): string {
  for (const [re, icon] of RULES) if (re.test(text)) return icon;
  return fallback;
}

export const SERVICE_ICONS: Record<string, string> = {
  'pryiom-kabeliu': 'lucide:cable',
  'pryiom-transformatoriv': 'lucide:zap',
  'pryiom-elektrodvyhuniv': 'lucide:cpu',
  'pryiom-kolorovykh-metaliv': 'lucide:layers',
  'pryiom-elektrotekhnichnoho-brukhtu': 'lucide:plug-zap',
};
