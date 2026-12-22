const { chromium } = require('playwright');
const BASE = 'https://options.bpleone.com/';
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500, timezoneId: 'America/Los_Angeles' });
    const p = await ctx.newPage();
    let errs = [], cons = [], bad = [];
    p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
    p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') cons.push(m.type() + ': ' + m.text().slice(0, 200)); });
    p.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().slice(0, 140)); });
    await p.addInitScript(() => { try { localStorage.setItem('tk_seen_intro', '1'); } catch (e) {} });
    const pages = ['index.html?sym=SPY', 'index.html?sym=QQQ&view=pro', 'ta-pick.html', 'chart-screener.html', 'practice.html', 'learn.html', 'about.html'];
    for (const pg of pages) {
      errs = []; cons = []; bad = [];
      await p.goto(BASE + pg, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const loading = await p.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && /Loading/.test(e.textContent) && e.offsetParent).map(e => e.textContent.trim().slice(0, 80)).slice(0, 5));
      console.log('PAGE', w, pg, 'overflow', ov, 'stillLoading', JSON.stringify(loading));
      console.log('  pageerrors', JSON.stringify(errs)); console.log('  console', JSON.stringify([...new Set(cons)].slice(0, 8))); console.log('  bad', JSON.stringify([...new Set(bad)].slice(0, 8)));
      await p.screenshot({ path: `/tmp/shots/${w}-${pg.replace(/[^a-z]/gi, '_').slice(0, 30)}.jpg`, type: 'jpeg', quality: 50 });
    }
    if (w > 500) {
      const syms = ['SPY','QQQ','IWM','NVDA','TSLA','AAPL','META','AMZN','AMD','MSFT','GOOGL','PLTR','COIN','NFLX','AVGO','MU','VST','BE','ASML','SMCI','MSTR','HOOD','SOFI','ORCL','TSM','ARM','INTC','JPM','UBER','BABA','DIA','SMH','CRM','BAC','GS','XOM','CVX','UNH','LLY','COST','WMT','HD','DIS','BA'];
      for (const s of syms) {
        errs = [];
        await p.goto(BASE + 'index.html?sym=' + s + '&view=pro', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4500);
        const r = await p.evaluate(() => { const t = [...document.querySelectorAll('.pv-tile')].map(x => x.innerText.replace(/\s+/g, ' ')); const src = (document.querySelector('.pv-src') || {}).innerText; const hd = document.querySelector('h2, .tk-read h2'); const body = (document.getElementById('proHost') || document.querySelector('.pv-card') || {}).innerText; const ch = document.querySelectorAll('.pv-chain tbody tr, table tbody tr').length; return { tiles: t.length, dashes: t.filter(x => / — /.test(x + ' ') || /—$/.test(x)).map(x => x.slice(0, 40)), src: src && src.slice(0, 70), rows: ch, msg: t.length ? '' : (body || document.body.innerText).replace(/\s+/g, ' ').slice(0, 160), read: hd ? hd.innerText.slice(0, 60) : '' }; });
        console.log('PRO', s, JSON.stringify(r), errs.length ? 'ERR ' + errs.join('|') : '');
      }
    }
    await ctx.close();
  }
  await b.close();
})();
