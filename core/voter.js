const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const LAST_VOTE_FILE = path.join(__dirname, '../storage/last-vote.json');
const INTERVAL = 16 * 60 * 60 * 1000; // 16 часов

function readLastVoteTime() {
  if (fs.existsSync(LAST_VOTE_FILE)) {
    try {
      const data = fs.readFileSync(LAST_VOTE_FILE, 'utf8');
      return JSON.parse(data).timestamp || 0;
    } catch (err) {
      console.error('[⚠️] Ошибка чтения:', err.message);
      return 0;
    }
  }
  return 0;
}

function saveLastVoteTime(time) {
  try {
    fs.writeFileSync(LAST_VOTE_FILE, JSON.stringify({ timestamp: time }));
  } catch (err) {
    console.error('[⚠️] Ошибка записи:', err.message);
  }
}

async function waitForChrome() {
  let browser;
  while (!browser) {
    try {
      browser = await puppeteer.connect({
        browserURL: 'http://localhost:9222',
        defaultViewport: null,
      });
      console.log('[🔗] Подключено к Chrome');
    } catch {
      console.log('[⏳] Ожидание Chrome (запусти с --remote-debugging-port=9222)...');
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return browser;
}

async function voteOnServer(page, server) {
  try {
    await page.goto(server.url, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise(r => setTimeout(r, 2000));

    const state = await page.evaluate(() => {
      const voteBtn = document.querySelector('div.voting.btn.btn-blue.wp-100[data-send]');
      if (voteBtn && !voteBtn.disabled && voteBtn.hasAttribute('data-send') && voteBtn.innerText.trim() === 'ГОЛОСОВАТЬ') {
        return { status: 'ready' };
      }

      const loadingBtn = Array.from(document.querySelectorAll('div.voting[disabled]')).find(el => el.innerText.includes('АКТИВАЦИЯ'));
      if (loadingBtn) return { status: 'loading' };

      const cooldownIcon = document.querySelector('.btn-blue.disabled .far.fa-clock');
      if (cooldownIcon) return { status: 'cooldown' };

      return { status: 'unknown' };
    });

    if (state.status === 'ready') {
      await page.click('div.voting.btn.btn-blue.wp-100[data-send]');
      await new Promise(r => setTimeout(r, 2000));
      return { success: true, error: null };
    } else {
      return { success: false, error: `Кнопка в состоянии: ${state.status}` };
    }
  } catch (err) {
    return { success: false, error: err.message.split('\n')[0] };
  }
}

async function runVoting(servers, isManual = false) {
    const lastVote = readLastVoteTime();
    const now = Date.now();
  
    if (!isManual && now - lastVote < INTERVAL) {
      const minutesLeft = Math.floor((INTERVAL - (now - lastVote)) / 60000);
      return servers.map(server => ({
        name: server.name,
        success: false,
        error: `Ещё рано. Осталось: ${minutesLeft} мин.`
      }));
    }
  
    const browser = await waitForChrome();
    const results = [];
  
    for (const server of servers) {
      console.log(`[🌐] Обработка: ${server.name}`);
      let page;
  
      try {
        page = (await browser.pages()).find(p => p.url().trim() === server.url) || await browser.newPage();
        await page.bringToFront();
  
        const result = await voteOnServer(page, server);
        results.push({ name: server.name, ...result });
  
        if (result.success) {
          saveLastVoteTime(Date.now());
        }
  
        // ✅ Закрываем вкладку
        await page.close();
  
      } catch (err) {
        if (page) await page.close().catch(() => {});
        results.push({
          name: server.name,
          success: false,
          error: err.message.split('\n')[0]
        });
      }
  
      await new Promise(r => setTimeout(r, 2500));
    }
  
    await browser.disconnect();
    return results;
  }

function getTimeRemaining() {
    const lastVote = readLastVoteTime();
    const now = Date.now();
    const diff = INTERVAL - (now - lastVote);
  
    if (diff <= 0) return 'Готово к голосованию!';
    
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    return `${hours}ч ${minutes}м`;
  }

module.exports = { runVoting, getTimeRemaining };