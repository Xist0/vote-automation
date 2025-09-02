const { runVoting, getTimeRemaining } = require('./core/voter');
const servers = require('./config/servers');
const { send, sendResultsTo } = require('./utils/telegram');

// === Глобальные функции для Telegram ===
global.onManualStart = async (chatId) => {
  const results = await runVoting(servers, true);
  sendResultsTo(chatId, results);
};

global.onCheckTime = (chatId) => {
  const time = getTimeRemaining();
  send(`Осталось до голосования: ${time}`);
};

console.log('✅ Бот запущен. Напиши ему в Telegram первое сообщение, чтобы активировать.');