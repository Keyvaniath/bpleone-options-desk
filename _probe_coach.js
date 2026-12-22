const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  // Print every name's play from the freshly built files
  const ta = fs.readdirSync('data/snap/ta').map(f => JSON.parse(fs.readFileSync('data/snap/ta/' + f)));
  ta.forEach(j => { const p = j.read && j.read.play; console.log('PLAY', j.sym, p ? JSON.stringify({ side: p.side, rule: p.rule, day: p.day, close: p.close, atr: p.atr, up: p.checks && p.checks.up, down: p.checks && p.checks.down, rsi: p.checks && p.checks.rsi, e20: p.checks && p.checks.e20, s200: p.checks && p.checks.s200, next: p.next }) : 'none'); });
  try { const r = JSON.parse(fs.readFileSync('data/snap/play-record.json')); console.log('RECORD', JSON.stringify(r.summary.all), JSON.stringify(r.plays.slice(0, 8))); } catch (e) { console.log('RECORD none', e.message); }
  const lean = ta.filter(j => j.read && j.read.play && j.read.play.side && !['SPY', 'QQQ'].includes(j.sym)).map(j => j.sym);
  console.log('LEANING', lean.join(' '));
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 500, timezoneId: 'America/Los_Angeles' });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => { try { localStorage.setItem('tk_seen_intro', '1'); } catch (e) {} });
    for (const s of ['MSFT', lean[0] || 'NVDA', lean[1] || 'AAPL', 'SPY']) {
      await p.goto('http://localhost:8080/index.html?sym=' + s); await p.evaluate(() => localStorage.setItem('tk_mode', 'simple'));
      await p.goto('http://localhost:8080/index.html?sym=' + s); await p.waitForTimeout(3000);
      console.log('LINE', w, s, await p.evaluate(() => (document.querySelector('.cb-playline') || {}).innerText || 'none'));
      await p.click('#playLink').catch(e => console.log('nolink', e.message.slice(0, 80)));
      await p.waitForTimeout(5000);
      const card = await p.evaluate(() => { const c = document.getElementById('pvPlay'); return c ? { text: c.innerText.replace(/\s+/g, ' ').slice(0, 1400), top: Math.round(c.getBoundingClientRect().top) } : null; });
      console.log('CARD', w, s, JSON.stringify(card));
      await p.screenshot({ path: `/tmp/shots/${w}-${s}-card.jpg`, type: 'jpeg', quality: 55 });
      const btn = await p.$('#pcOpen');
      if (btn) { await btn.click(); await p.waitForTimeout(1500);
        console.log('PLANNER', w, s, await p.evaluate(() => { const x = document.querySelector('#pvPlanner'); return x ? x.innerText.replace(/\s+/g, ' ').slice(0, 500) : null; }));
        await p.screenshot({ path: `/tmp/shots/${w}-${s}-planner.jpg`, type: 'jpeg', quality: 55 }); }
      else console.log('PLANNER', w, s, 'no play button; planner text:', await p.evaluate(() => { const x = document.querySelector('#pvPlanner'); return x ? x.innerText.replace(/\s+/g, ' ').slice(0, 300) : null; }));
      console.log('OVERFLOW', w, s, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'exptab scroll', await p.evaluate(() => { const t = document.querySelector('.tp2-exptab'); return t ? t.parentElement.scrollWidth - t.parentElement.clientWidth : null; }));
    }
    console.log('ERRORS', w, errs.length, errs.slice(0, 3).join(' | '));
    await p.close();
  }
  await b.close();
})();
