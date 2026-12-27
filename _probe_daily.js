const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_siterd/';
const D1 = new Date('2026-12-27T19:00:00Z'), D2 = new Date('2026-12-28T19:00:00Z');
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  const firstTok = {};
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd'], [360, 740, 's']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, timezoneId: tag === 'd' ? 'America/Los_Angeles' : 'Asia/Tokyo' }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = [], reqs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    pg.on('request', r => { const u = r.url(); if (/data\/replay\//.test(u)) reqs.push(u.split('data/replay/')[1].replace('.json', '')); });
    await pg.clock.install({ time: D1 });
    await pg.goto(U + 'month-replay.html?day', { waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-chart');
    firstTok[tag] = reqs.find(r => r !== 'index');
    const s0 = await pg.evaluate(() => ({ title: document.getElementById('rpTitle').textContent, sub: document.getElementById('rpSub').textContent, top: document.getElementById('rpTop').innerText.replace(/\n/g, ' | ').slice(0, 300), over: document.documentElement.scrollWidth - innerWidth, modes: [...document.querySelectorAll('.rp-modes a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join(',') }));
    console.log(`D0 ${tag} first=${firstTok[tag]} reqs=${reqs.length} ` + JSON.stringify(s0));
    if (tag === 'p') await pg.screenshot({ path: '/tmp/shots/dl-start.png' });
    await pg.click('#nx'); await pg.waitForTimeout(150); await pg.click('#bc'); await pg.waitForTimeout(150);
    for (let i = 0; i < 2; i++) { await pg.click('#nx'); await pg.waitForTimeout(150); }
    // reload mid-game: the same game comes back on the same day
    const dayBefore = await pg.$eval('#rp .rp-stats b', e => e.textContent);
    await pg.reload({ waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-chart');
    console.log(`RESUME ${tag} before=${dayBefore} after=${await pg.$eval('#rp .rp-stats b', e => e.textContent)} holding=${!!(await pg.$('#sell'))}`);
    if (await pg.$('#sell')) { await pg.click('#nx'); await pg.waitForTimeout(150); await pg.click('#sell'); await pg.waitForTimeout(150); }
    for (let i = 0; i < 25 && await pg.$('#nx'); i++) { await pg.click('#nx'); await pg.waitForTimeout(120); }
    await pg.waitForSelector('.rp-end');
    const nReq = reqs.length;
    const e = await pg.evaluate(() => ({ end: document.querySelector('.rp-end').innerText.slice(0, 260), share: !!document.querySelector('.rp-share .sh-open'), top: document.getElementById('rpTop').innerText.replace(/\n/g, ' | ').slice(0, 300), over: document.documentElement.scrollWidth - innerWidth, saved: (localStorage.getItem('replay_daily_v1') || '').slice(0, 200) }));
    console.log(`END ${tag} reqs=${reqs.length} distinct=${new Set(reqs).size} ` + JSON.stringify(e));
    if (tag === 'p') await pg.screenshot({ path: '/tmp/shots/dl-end.png', fullPage: true });
    await pg.$eval('#rp', x => x.scrollIntoView()); await pg.waitForTimeout(200); await pg.screenshot({ path: '/tmp/shots/dl-endtop-' + tag + '.png' });
    await pg.$eval('.rp-share', x => x.scrollIntoView({ block: 'center' })); await pg.waitForTimeout(200); await pg.screenshot({ path: '/tmp/shots/dl-share-' + tag + '.png' });
    console.log('FIXED ' + tag + ' ' + JSON.stringify(await pg.evaluate(() => [...document.querySelectorAll('body *')].filter(x => { const c = getComputedStyle(x); return (c.position === 'fixed' || c.position === 'sticky') && x.offsetWidth > 0; }).map(x => x.tagName + '.' + x.className + '#' + x.id + ' ' + x.offsetWidth + 'x' + x.offsetHeight))));
    await pg.click('.rp-share .sh-open'); await pg.waitForSelector('#shPanel', { timeout: 4000 }).catch(() => {});
    const sh = await pg.evaluate(() => { const p = document.getElementById('shPanel'); if (!p) return null; const im = p.querySelector('.sh-img'); return { alt: im.alt, link: p.querySelector('.sh-link').textContent, head: p.querySelector('.sh-head').innerText, src: im.src }; });
    if (sh) { if (tag === 'p') fs.writeFileSync('/tmp/shots/dl-card.png', Buffer.from(sh.src.split(',')[1], 'base64')); delete sh.src; }
    console.log(`SHARE ${tag} ` + JSON.stringify(sh));
    if (tag === 'p') await pg.screenshot({ path: '/tmp/shots/dl-panel.png' });
    await pg.keyboard.press('Escape');
    // same day again: the finished screen, no new day files
    await pg.reload({ waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-end');
    console.log(`AGAIN ${tag} newreqs=${reqs.slice(nReq).filter(r => r !== 'index').length} ` + (await pg.$eval('.rp-big', x => x.textContent)).slice(0, 120));
    // any-month play does not deal today's daily
    const before = reqs.length; await pg.goto(U + 'month-replay.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-chart');
    console.log(`FREE ${tag} start=${reqs.slice(before).find(r => r !== 'index')} dailyFirst=${firstTok[tag]}`);
    // next day: yesterday's answer opens, new month, streak
    await pg.clock.setSystemTime(D2);
    const b2 = reqs.length; await pg.goto(U + 'month-replay.html?day', { waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-chart'); await pg.waitForTimeout(300);
    const t2 = await pg.evaluate(() => ({ title: document.getElementById('rpTitle').textContent, top: document.getElementById('rpTop').innerText.replace(/\n/g, ' | ').slice(0, 400), over: document.documentElement.scrollWidth - innerWidth }));
    console.log(`DAY2 ${tag} reqs=${reqs.slice(b2).length} start=${reqs.slice(b2).filter(r => r !== 'index')[1] || reqs.slice(b2).filter(r => r !== 'index')[0]} ` + JSON.stringify(t2));
    if (tag === 'p') { await pg.click('#rpPast summary').catch(() => {}); await pg.waitForTimeout(300); await pg.screenshot({ path: '/tmp/shots/dl-day2.png', fullPage: true }); }
    // an older daily from a shared link: plays #1 and reveals at the end
    await pg.goto(U + 'month-replay.html?day=1', { waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-chart');
    for (let i = 0; i < 25 && await pg.$('#nx'); i++) { await pg.click('#nx'); await pg.waitForTimeout(100); }
    await pg.waitForSelector('.rp-end');
    console.log(`OLDER ${tag} ` + JSON.stringify(await pg.evaluate(() => ({ title: document.getElementById('rpTitle').textContent, big: document.querySelector('.rp-big').textContent.slice(0, 140), note: (document.querySelector('.rp-end + .rp-sub') || {}).textContent }))));
    await pg.goto(U + 'practice.html', { waitUntil: 'networkidle' }); console.log(`PR ${tag} links=` + await pg.$$eval('a[href^="month-replay.html"]', a => a.map(x => x.getAttribute('href')).join(',')));
    console.log(`ERRS ${tag} ` + JSON.stringify(errs));
    await ctx.close();
  }
  console.log('SAMEDAY ' + JSON.stringify(firstTok));
  await b.close();
})();
