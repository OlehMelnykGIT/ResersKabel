<?php
/**
 * «Оцінити за фото» — приймає заявку з форми і пересилає її в Telegram.
 *
 * PHP 8, без фреймворків. Токен бота і chat_id НЕ зберігаються в репозиторії:
 *   1) файл lead-config.php рівнем вище за www (поза публічною папкою), див. lead-config.example.php;
 *   2) або змінні середовища RK_TG_TOKEN / RK_TG_CHAT_ID.
 *
 * Відповідь: JSON ({ok:true} / {ok:false,error}) для fetch-запиту (_js=1 або Accept: application/json),
 * інакше — проста HTML-сторінка (запасний варіант, коли JavaScript вимкнено).
 */

declare(strict_types=1);

const MAX_FILES = 5;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const RATE_LIMIT = 5;          // заявок
const RATE_WINDOW = 600;       // за 10 хвилин з однієї IP
const PHOTO_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const DOC_MIME = ['image/heic', 'image/heif'];   // Telegram не показує HEIC як фото — шлемо документом

header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');

$wantsJson = ($_POST['_js'] ?? '') === '1'
    || str_contains((string)($_SERVER['HTTP_ACCEPT'] ?? ''), 'application/json');
$lang = ($_POST['lang'] ?? '') === 'ru' ? 'ru' : 'uk';

$T = [
    'uk' => [
        'ok_title' => 'Заявку надіслано',
        'ok_text' => 'Дякуємо! Ми зв’яжемося з вами найближчим часом.',
        'err_title' => 'Не вдалося надіслати заявку',
        'back' => 'Повернутися на сайт',
        'method' => 'Метод не підтримується',
        'phone' => 'Вкажіть коректний номер телефону',
        'files' => 'Забагато або завеликі файли (до 5 фото, разом до 10 МБ)',
        'type' => 'Підтримуються лише фото JPG, PNG, WebP, HEIC',
        'rate' => 'Забагато заявок. Спробуйте пізніше або зателефонуйте нам',
        'server' => 'Помилка сервера. Зателефонуйте нам, будь ласка',
    ],
    'ru' => [
        'ok_title' => 'Заявка отправлена',
        'ok_text' => 'Спасибо! Мы свяжемся с вами в ближайшее время.',
        'err_title' => 'Не удалось отправить заявку',
        'back' => 'Вернуться на сайт',
        'method' => 'Метод не поддерживается',
        'phone' => 'Укажите корректный номер телефона',
        'files' => 'Слишком много или слишком большие файлы (до 5 фото, всего до 10 МБ)',
        'type' => 'Поддерживаются только фото JPG, PNG, WebP, HEIC',
        'rate' => 'Слишком много заявок. Попробуйте позже или позвоните нам',
        'server' => 'Ошибка сервера. Пожалуйста, позвоните нам',
    ],
][$lang];

function respond(bool $ok, string $error = '', int $status = 200): never
{
    global $wantsJson, $T, $lang;
    http_response_code($status);
    if ($wantsJson) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($ok ? ['ok' => true] : ['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE);
        exit;
    }
    header('Content-Type: text/html; charset=utf-8');
    $home = $lang === 'ru' ? '/ru/' : '/';
    $title = htmlspecialchars($ok ? $T['ok_title'] : $T['err_title']);
    $text = htmlspecialchars($ok ? $T['ok_text'] : $error);
    $back = htmlspecialchars($T['back']);
    echo <<<HTML
    <!doctype html><html lang="{$lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex"><title>{$title}</title>
    <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#121417;color:#F6F4F0;font:16px/1.5 system-ui,sans-serif}
    main{max-width:32rem;padding:2rem;text-align:center}h1{font-size:1.5rem}a{color:#E9B48A}</style></head>
    <body><main><h1>{$title}</h1><p>{$text}</p><p><a href="{$home}">{$back}</a></p></main></body></html>
    HTML;
    exit;
}

function clean(string $key, int $max): string
{
    $v = trim((string)($_POST[$key] ?? ''));
    $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v) ?? '';
    return mb_substr($v, 0, $max);
}

function loadConfig(): array
{
    $file = dirname(__DIR__, 2) . '/lead-config.php';   // …/resurskabel.com.ua/lead-config.php
    $cfg = is_file($file) ? (array)(require $file) : [];
    return [
        'token' => (string)($cfg['telegram_token'] ?? getenv('RK_TG_TOKEN') ?: ''),
        'chat_id' => (string)($cfg['telegram_chat_id'] ?? getenv('RK_TG_CHAT_ID') ?: ''),
    ];
}

/** true, якщо ліміт не перевищено. Лічильник — файл у тимчасовій папці. */
function rateLimitOk(string $ip): bool
{
    $file = sys_get_temp_dir() . '/rk-lead-' . hash('sha256', $ip) . '.json';
    $now = time();
    $fh = @fopen($file, 'c+');
    if (!$fh) return true;   // не можемо рахувати — не блокуємо клієнта
    flock($fh, LOCK_EX);
    $hits = json_decode((string)stream_get_contents($fh), true);
    $hits = array_values(array_filter(is_array($hits) ? $hits : [], fn($t) => is_int($t) && $t > $now - RATE_WINDOW));
    $ok = count($hits) < RATE_LIMIT;
    if ($ok) $hits[] = $now;
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($hits));
    flock($fh, LOCK_UN);
    fclose($fh);
    return $ok;
}

function telegram(string $token, string $method, array $fields): bool
{
    $ch = curl_init("https://api.telegram.org/bot{$token}/{$method}");
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $fields,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 60,
    ]);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $json = is_string($body) ? json_decode($body, true) : null;
    if ($code !== 200 || !($json['ok'] ?? false)) {
        error_log("lead.php: Telegram {$method} failed ({$code}): " . (is_string($body) ? substr($body, 0, 300) : 'no body'));
        return false;
    }
    return true;
}

/** Надсилає групу файлів (до 10). $type — photo | document. */
function sendGroup(string $token, string $chatId, array $files, string $type): bool
{
    if (!$files) return true;
    if (count($files) === 1) {
        $f = $files[0];
        $method = $type === 'photo' ? 'sendPhoto' : 'sendDocument';
        return telegram($token, $method, ['chat_id' => $chatId, $type => new CURLFile($f['tmp'], $f['mime'], $f['name'])]);
    }
    $media = [];
    $fields = ['chat_id' => $chatId];
    foreach ($files as $i => $f) {
        $media[] = ['type' => $type, 'media' => "attach://file{$i}"];
        $fields["file{$i}"] = new CURLFile($f['tmp'], $f['mime'], $f['name']);
    }
    $fields['media'] = json_encode($media);
    return telegram($token, 'sendMediaGroup', $fields);
}

// ---------------------------------------------------------------------------

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    respond(false, $T['method'], 405);
}

// Перевищено post_max_size — PHP віддає порожні $_POST/$_FILES
if (!$_POST && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    respond(false, $T['files'], 413);
}

// Honeypot: поле приховане від людей; бот заповнить — удаємо успіх
if (clean('website', 200) !== '') {
    respond(true);
}

$name = clean('name', 100);
$phone = clean('phone', 30);
$material = clean('material', 150);
$weight = clean('weight', 60);
$comment = clean('comment', 2000);
$product = clean('product', 200);
$page = clean('page', 300);

$digits = preg_replace('/\D+/', '', $phone) ?? '';
if (!preg_match('/^(?:380\d{9}|0\d{9})$/', $digits)) {
    respond(false, $T['phone'], 422);
}
$phoneE164 = '+' . (str_starts_with($digits, '380') ? $digits : '38' . $digits);

// Файли
$photos = [];
$docs = [];
$upload = $_FILES['photos'] ?? null;
if (is_array($upload) && is_array($upload['name'] ?? null)) {
    $total = 0;
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    foreach ($upload['name'] as $i => $origName) {
        $err = $upload['error'][$i] ?? UPLOAD_ERR_NO_FILE;
        if ($err === UPLOAD_ERR_NO_FILE) continue;
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) respond(false, $T['files'], 413);
        if ($err !== UPLOAD_ERR_OK) respond(false, $T['server'], 500);
        $tmp = (string)$upload['tmp_name'][$i];
        if (!is_uploaded_file($tmp)) continue;
        $size = (int)$upload['size'][$i];
        $total += $size;
        $mime = (string)$finfo->file($tmp);
        $entry = ['tmp' => $tmp, 'mime' => $mime, 'name' => mb_substr(basename((string)$origName), 0, 100)];
        if (in_array($mime, PHOTO_MIME, true)) $photos[] = $entry;
        elseif (in_array($mime, DOC_MIME, true)) $docs[] = $entry;
        else respond(false, $T['type'], 415);
    }
    if (count($photos) + count($docs) > MAX_FILES || $total > MAX_TOTAL_BYTES) {
        respond(false, $T['files'], 413);
    }
}

$ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
if (!rateLimitOk($ip)) {
    respond(false, $T['rate'], 429);
}

$cfg = loadConfig();
if ($cfg['token'] === '' || $cfg['chat_id'] === '') {
    error_log('lead.php: не налаштовано lead-config.php (telegram_token / telegram_chat_id)');
    respond(false, $T['server'], 500);
}

$h = fn(string $s) => htmlspecialchars($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
$lines = ['<b>🟠 Нова заявка — оцінка за фото</b>', ''];
$lines[] = '📞 <b>Телефон:</b> ' . $h($phoneE164);
if ($name !== '') $lines[] = '👤 <b>Ім’я:</b> ' . $h($name);
if ($material !== '') $lines[] = '♻️ <b>Матеріал:</b> ' . $h($material);
if ($weight !== '') $lines[] = '⚖️ <b>Вага/кількість:</b> ' . $h($weight);
if ($product !== '') $lines[] = '⚙️ <b>Обладнання:</b> ' . $h($product);
if ($comment !== '') $lines[] = "💬 <b>Коментар:</b>\n" . $h($comment);
$fileCount = count($photos) + count($docs);
if ($fileCount) $lines[] = "🖼 <b>Фото:</b> {$fileCount} (нижче)";
$lines[] = '';
$lines[] = '🌐 Мова: ' . strtoupper($lang) . ($page !== '' ? ' · ' . $h($page) : '');
$lines[] = '🕒 ' . (new DateTimeImmutable('now', new DateTimeZone('Europe/Kyiv')))->format('d.m.Y H:i');

$text = implode("\n", $lines);
if (!telegram($cfg['token'], 'sendMessage', [
    'chat_id' => $cfg['chat_id'],
    'text' => mb_substr($text, 0, 4000),
    'parse_mode' => 'HTML',
    'disable_web_page_preview' => 'true',
])) {
    respond(false, $T['server'], 502);
}

// Фото — окремими повідомленнями; збій тут не скасовує вже надіслану заявку
sendGroup($cfg['token'], $cfg['chat_id'], $photos, 'photo');
sendGroup($cfg['token'], $cfg['chat_id'], $docs, 'document');

respond(true);
