const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitevc/';
const now = Date.now(), day = k => new Date(now - k * 864e5).toISOString().slice(0, 10);
const SAMPLE = { ok: true, total: 140, pageviews: 120, unique: 9, new_users: 9, pages: { '/': 45, '/ta-pick.html': 30, '/open-plays.html': 20, '/a-very-long-page-name-to-check-wrapping-on-phones.html': 5 }, events: { pageview: 120, 'out:x.com': 5 }, days: { [day(0)]: 25, [day(1)]: 40, [day(3)]: 10 }, refs: { 'google.com': 15, '<img src=x>': 5 }, since: now - 40 * 864e5, updatedAt: now - 3 * 36e5 };
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, tag] of [[360, 's'], [390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    const beacons = [];
    await ctx.route('**/*', r => { const u = r.request().url();
      if (u.startsWith('http://localhost')) return r.continue();
      if (/\/track\/stats$/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SAMPLE) });
      if (/\/track$/.test(u)) { beacons.push((r.request().postData() || '').slice(0, 100)); return r.fulfill({ status: 200, body: '{}' }); }
      return r.abort(); });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
    await pg.addInitScript(() => { try { delete Navigator.prototype.sendBeacon; } catch (e) {} });
    for (const p of ['visitors.html', 'about.html', 'open-plays.html', 'drill.html']) {
      beacons.length = 0;
      await pg.goto(U + p, { waitUntil: 'networkidle' }); await pg.waitForTimeout(800);
      const o = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, status: (document.getElementById('vzStatus') || {}).textContent, img: document.querySelectorAll('#vzRefs img').length }));
      console.log('PAGE ' + tag + ' ' + p + ' ' + JSON.stringify(o) + ' beacons=' + beacons.length + ' ' + (beacons[0] || ''));
      if (tag !== 's' && p === 'visitors.html') await pg.screenshot({ path: `/tmp/shots/vc-${tag}.png`, fullPage: true });
    }
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs)); await ctx.close();
  }
  await b.close();
})();
