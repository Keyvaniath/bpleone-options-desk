const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitet/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const errs = [];
    // beginner path
    let ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    let pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
    await pg.goto(U + 'index.html', { waitUntil: 'networkidle' });
    const shown = await pg.waitForSelector('#ftWrap .ft-card', { timeout: 6000 }).then(() => true).catch(() => false);
    console.log(`TOUR ${tag} first visit shown=${shown} text=` + (shown ? JSON.stringify(await pg.$eval('.ft-card', e => e.innerText.replace(/\s+/g, ' ').slice(0, 260))) : ''));
    await pg.screenshot({ path: `/tmp/shots/${tag}-tour-1.jpg`, type: 'jpeg', quality: 50 });
    await pg.click('[data-pick="new"]');
    const seen = [];
    for (let i = 0; i < 5; i++) { seen.push(await pg.$eval('.ft-title', e => e.textContent) + ' -> ' + await pg.$eval('.ft-go', e => e.getAttribute('href'))); if (i === 2) await pg.screenshot({ path: `/tmp/shots/${tag}-tour-3.jpg`, type: 'jpeg', quality: 50 }); await pg.click(i < 4 ? '[data-act="next"]' : '[data-act="done"]'); }
    console.log('  NEW steps: ' + seen.join(' | '));
    console.log(`  closed=${!(await pg.$('#ftWrap'))} saved=${await pg.evaluate(() => JSON.stringify(Object.keys(localStorage).map(k => k + '=' + localStorage.getItem(k))))}`);
    await pg.goto(U + 'open-plays.html', { waitUntil: 'networkidle' }); await pg.waitForTimeout(1200); console.log(`  other page after answer: shown=${!!(await pg.$('#ftWrap'))}`);
    await pg.click('#ftAgain'); await pg.waitForSelector('#ftWrap .ft-card'); console.log('  footer reopens: ' + await pg.$eval('.ft-title', e => e.textContent));
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); console.log(`  escape closes=${!(await pg.$('#ftWrap'))} saved=${await pg.evaluate(() => localStorage.getItem('bpl_tour'))}`);
    console.log(`  over=${await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)}`);
    await ctx.close();
    // trader path, starting on a shared deep link
    ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
    await pg.goto(U + 'vol-sheet.html#NVDA', { waitUntil: 'networkidle' }); await pg.waitForSelector('#ftWrap .ft-card', { timeout: 6000 });
    await pg.click('[data-pick="trader"]'); const t = [];
    for (let i = 0; i < 5; i++) { t.push(await pg.$eval('.ft-title', e => e.textContent)); if (i < 4) await pg.click('[data-act="next"]'); }
    console.log('  TRADER steps: ' + t.join(' | '));
    await pg.screenshot({ path: `/tmp/shots/${tag}-tour-trader.jpg`, type: 'jpeg', quality: 50 });
    await pg.click('.ft-go'); await pg.waitForLoadState('networkidle'); console.log('  step link -> ' + pg.url().split('/').pop() + ' tourAgain=' + !!(await pg.$('#ftWrap')));
    await ctx.close();
    // skip at once
    ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    pg = await ctx.newPage(); await pg.goto(U + 'week.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('#ftWrap .ft-card', { timeout: 6000 });
    await pg.click('[data-act="skip"]'); await pg.goto(U + 'index.html', { waitUntil: 'networkidle' }); await pg.waitForTimeout(1200);
    console.log(`  SKIP saved=${await pg.evaluate(() => localStorage.getItem('bpl_tour'))} shownAfter=${!!(await pg.$('#ftWrap'))}`);
    await ctx.close();
    console.log(`  errs=${JSON.stringify(errs)}`);
  }
  await b.close();
})();
