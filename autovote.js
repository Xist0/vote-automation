const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

// === НАСТРОЙКИ ===
const TARGET_URLS = [
  'https://wargm.ru/server/62508/votes',
  'https://wargm.ru/server/63833/votes',
  'https://wargm.ru/server/73895/votes',
  'https://wargm.ru/server/51958/votes',
  'https://wargm.ru/server/52385/votes',
  'https://wargm.ru/server/52837/votes',
  'https://wargm.ru/server/52838/votes',
  'https://wargm.ru/server/53403/votes',
  'https://wargm.ru/server/53823/votes',
  'https://wargm.ru/server/54346/votes',
  'https://wargm.ru/server/54416/votes',
  'https://wargm.ru/server/54696/votes',
  'https://wargm.ru/server/54938/votes',
  'https://wargm.ru/server/58077/votes',
  'https://wargm.ru/server/58167/votes',
  'https://wargm.ru/server/61077/votes',
].map(url => url.trim()); // Убираем все пробелы

const LAST_VOTE_FILE = path.join(__dirname, 'last-vote-timestamp.json');
const INTERVAL = 16 * 60 * 60 * 1000; // 16 часов
const DELAY_BETWEEN_SITES = 2500;
const SELECTOR_VOTE_BUTTON = 'div.voting.btn.btn-blue.wp-100[data-send]:not([disabled])';

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
// =================

// Проверка: запущен ли в ручном режиме
const isManual = process.argv.includes('--manual');
console.log(`[⚙️] Режим: ${isManual ? 'ручной (--manual)' : 'автоматический (16 часов)'}`);

function readLastVoteTime() {
  if (fs.existsSync(LAST_VOTE_FILE)) {
    try {
      const data = fs.readFileSync(LAST_VOTE_FILE, 'utf8');
      return JSON.parse(data).timestamp || 0;
    } catch (err) {
      console.error('[⚠️] Ошибка чтения last-vote-timestamp.json:', err.message);
      return 0;
    }
  }
  return 0;
}

function saveLastVoteTime(time) {
  try {
    fs.writeFileSync(LAST_VOTE_FILE, JSON.stringify({ timestamp: time }));
  } catch (err) {
    console.error('[⚠️] Ошибка записи времени:', err.message);
  }
}

async function autoVote() {
  // Только в автозапуске проверяем 16 часов
  if (!isManual) {
    const lastVote = readLastVoteTime();
    const now = Date.now();

    if (now - lastVote < INTERVAL) {
      const minutesLeft = ((INTERVAL - (now - lastVote)) / 60000).toFixed(1);
      console.log(`[⏳] Рано голосовать. Осталось ~${minutesLeft} мин.`);
      return;
    }
  }

  let browser;
  try {
    browser = await puppeteer.connect({
      browserURL: 'http://localhost:9222',
      defaultViewport: null,
    });
    console.log('[🔗] Подключено к браузеру');

    for (let i = 0; i < TARGET_URLS.length; i++) {
      const url = TARGET_URLS[i];
      console.log(`\n[🌐][${i + 1}/${TARGET_URLS.length}] ${url}`);

      let page = (await browser.pages()).find(p => p.url().trim() === url);
      if (!page) {
        page = await browser.newPage();
        console.log(`[🆕] Открываю новую вкладку`);
      } else {
        await page.bringToFront();
        console.log(`[🔄] Использую существующую вкладку`);
      }

      try {
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
        console.log(`[⏳] Страница загружена. Проверяем кнопку...`);

        let voted = false;
        let attempts = 0;
        const maxAttempts = 20;         // до 140 сек (7с * 20)
        const checkInterval = 7000;     // каждые 7 сек

        while (!voted && attempts < maxAttempts) {
          attempts++;
          console.log(`[🔁][Попытка ${attempts}/${maxAttempts}] Проверка состояния кнопки...`);

          // === УЛУЧШЕННАЯ ДИАГНОСТИКА ===
          const state = await page.evaluate(() => {
            // 1. Ищем активную кнопку голосования
            const voteBtn = document.querySelector('div.voting.btn.btn-blue.wp-100[data-send]');
            if (voteBtn && !voteBtn.disabled && !voteBtn.hasAttribute('disabled') && voteBtn.innerText.trim() === 'ГОЛОСОВАТЬ') {
              return { status: 'ready', text: voteBtn.innerText.trim(), selector: 'vote-button' };
            }

            // 2. Ищем кнопку "АКТИВАЦИЯ"
            const loadingBtn = Array.from(document.querySelectorAll('div.voting[disabled]'))
            .find(el => el.innerText.includes('АКТИВАЦИЯ'));
                        if (loadingBtn) {
              return { status: 'loading', text: loadingBtn.innerText.trim(), selector: 'loading' };
            }
            

            // 3. Ищем таймер с иконкой часов
            const cooldownDiv = document.querySelector('.btn-blue.disabled .far.fa-clock');
            if (cooldownDiv) {
              const span = cooldownDiv.closest('.btn-blue.disabled')?.querySelector('span');
              return { 
                status: 'cooldown', 
                text: span ? span.innerText.trim() : 'unknown', 
                selector: 'cooldown-timer' 
              };
            }

            return { status: 'unknown', text: null };
          });

          console.log(`[🔍] Состояние кнопки: ${state.status} → "${state.text}"`);

          if (state.status === 'ready') {
            console.log(`[✅] Кнопка "ГОЛОСОВАТЬ" активна! Кликаем...`);
            await page.click('div.voting.btn.btn-blue.wp-100[data-send]');
            console.log(`[🎉] Голос засчитан на: ${url}`);
            voted = true;
            saveLastVoteTime(Date.now());
            await delay(3000);
          } else if (state.status === 'loading') {
            console.log(`[⏳] Идёт активация... ждём...`);
            if (attempts < maxAttempts) {
              await page.reload({ waitUntil: 'networkidle2' });
              await delay(checkInterval);
            }
          } else if (state.status === 'cooldown') {
            console.log(`[⏸️] КД: ${state.text} — нельзя голосовать`);
            break; // выходим — всё равно ждать бесполезно до 16 часов
          } else {
            console.log(`[❓] Состояние не определено — обновляем...`);
            if (attempts < maxAttempts) {
              await page.reload({ waitUntil: 'networkidle2' });
              await delay(checkInterval);
            }
          }
        }

        if (!voted) {
          if (attempts >= maxAttempts) {
            console.log(`[🔴] Не удалось дождаться кнопки за ${maxAttempts * 7} сек.`);
          } else {
            console.log(`[⏸️] Пропущено: КД или ошибка`);
          }
        }

        if (i < TARGET_URLS.length - 1) {
          console.log(`[⏳] Пауза ${DELAY_BETWEEN_SITES} мс перед следующим сайтом...`);
          await delay(DELAY_BETWEEN_SITES);
        }

      } catch (err) {
        console.error(`[❌] Ошибка на ${url}:`, err.message.split('\n')[0]);
        await delay(DELAY_BETWEEN_SITES);
      }
    }

    console.log('\n[✅] Проверка завершена.');

  } catch (err) {
    if (err.message.includes('Connection closed')) {
      console.error('[🔴] Ошибка: Chrome не запущен или порт 9222 недоступен');
      console.log('Запусти Chrome с: chrome --remote-debugging-port=9222 --user-data-dir="..."');
    } else {
      console.error('[💥] Ошибка:', err.message);
    }
  } finally {
    if (browser) {
      await browser.disconnect();
    }
  }
}

// === Запуск ===
if (isManual) {
  console.log('[>manual] Ручной запуск — игнорируем 16 часов, ждём активации');
  autoVote();
} else {
  console.log('[⏰] Автоматический режим: проверка каждые 16 часов');
  setInterval(autoVote, INTERVAL);
  autoVote();
}