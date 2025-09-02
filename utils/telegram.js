const TelegramBot = require('node-telegram-bot-api');

// === Укажи только токен ===
const TOKEN = '7631879584:AAGRR_h8bAM17c_Gs-UjUjnux1dwJoCGHw4'; // Например: 1234567890:AAHfXyZabcDEFghIJKlmnOPQrsTUVwxyZAB
// ===========================

const bot = new TelegramBot(TOKEN, { polling: true });

// === Автоопределение chatId ===
let ADMIN_CHAT_ID = null;

// Клавиатура
const keyboard = {
  reply_markup: {
    keyboard: [
      [{ text: 'Запустить скрипт' }],
      [{ text: 'Проверить время до голосования' }]
    ],
    resize_keyboard: true
  }
};

// При первом сообщении запоминаем chat.id
bot.on('message', async (msg) => {
  const chatId = msg.from.id;
  const firstName = msg.from.first_name;
  const text = msg.text;

  // Если ещё не установлен админ — устанавливаем
  if (!ADMIN_CHAT_ID) {
    ADMIN_CHAT_ID = chatId;
    console.log(`[🔐] Администратор подключён: ${firstName} (ID: ${chatId})`);
    bot.sendMessage(chatId, `👋 Привет, ${firstName}! Ты — администратор этого бота.`, keyboard);
    return;
  }

  // Если сообщение не от админа — игнорируем
  if (chatId !== ADMIN_CHAT_ID) {
    console.log(`[🚫] Доступ запрещён: ${chatId}`);
    return;
  }

  // Обработка команд
  if (text === 'Запустить скрипт') {
    bot.sendMessage(chatId, '🔄 Скрипт запущен...', keyboard);
    if (global.onManualStart) global.onManualStart(chatId);
  }

  if (text === 'Проверить время до голосования') {
    if (global.onCheckTime) global.onCheckTime(chatId);
  }
});

// Отправка сообщения админу
function send(message) {
  if (ADMIN_CHAT_ID) {
    bot.sendMessage(ADMIN_CHAT_ID, message, keyboard);
  } else {
    console.log('[⚠️] Сообщение не отправлено: админ ещё не определился');
  }
}

// Отправка результатов
function sendResults(chatId, results) {
  const lines = ['Скрипт завершён. Результаты:'];
  results.forEach(r => {
    lines.push(`${r.name} - ${r.success ? '✅' : '❌'} ${r.error ? `(${r.error})` : ''}`);
  });
  bot.sendMessage(chatId, lines.join('\n'), keyboard);
}

module.exports = { send, sendResults, bot, sendResultsTo: sendResults };