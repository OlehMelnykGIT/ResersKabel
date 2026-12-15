<?php
/**
 * Приклад налаштувань форми заявок (public/api/lead.php).
 *
 * 1. Скопіюйте цей файл як lead-config.php.
 * 2. Покладіть його на хостингу РІВНЕМ ВИЩЕ за www — поруч із папкою www, а не всередині:
 *      ~/resurskabel.com.ua/lead-config.php
 *      ~/resurskabel.com.ua/www/            ← сюди вміст dist/
 * 3. Впишіть токен бота (від @BotFather) і chat_id чату/групи, куди падатимуть заявки.
 *
 * НЕ комітьте заповнений lead-config.php у git (він уже в .gitignore).
 * Альтернатива файлу — змінні середовища RK_TG_TOKEN і RK_TG_CHAT_ID.
 */
return [
    'telegram_token' => '',
    'telegram_chat_id' => '',
];
