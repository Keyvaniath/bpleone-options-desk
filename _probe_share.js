const { chromium } = require('playwright'); const fs = require('fs');
const pages = [['read', 'index.html?sym=SPY', '#answer .sh-open'], ['play', 'open-plays.html', '.opb-card .sh-open'], ['vol', 'vol-sheet.html', '.vs-sh']];
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag, phone] of [[390, 844, 'p', true], [1280, 900, 'd', false]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone });
    if (phone) await ctx.addInitScript(() => { navigator.canShare = d => !!(d && d.files && d.files.length); navigator.share = async d => { window.__shared = { title: d.title, text: d.text, url: d.url, files: (d.files || []).map(f => ({ name: f.name, type: f.type, size: f.size })) }; }; });
    for (const [name, path, sel] of pages) {
      const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160))); pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
      await pg.goto('http://localhost:8080/' + path, { waitUntil: 'networkidle' });
      await pg.waitForSelector(sel, { timeout: 25000 }).catch(() => errs.push('no share button'));
      await pg.click(sel).catch(e => errs.push('click ' + e.message.slice(0, 80)));
      await pg.waitForTimeout(1500);
      let res = '';
      if (phone) { const s = await pg.evaluate(() => window.__shared || null); res = 'native=' + JSON.stringify(s); }
      else {
        const p = await pg.evaluate(() => { const d = document.getElementById('shPanel'); if (!d) return null; const im = d.querySelector('.sh-img'); return { w: im.naturalWidth, h: im.naturalHeight, link: d.querySelector('.sh-link').textContent, dl: d.querySelector('#shDl').getAttribute('href').slice(0, 5), src: im.src }; });
        if (p) { fs.writeFileSync('/tmp/shots/img-' + name + '.png', Buffer.from(p.src.split(',')[1], 'base64')); delete p.src; }
        res = 'panel=' + JSON.stringify(p);
        await pg.screenshot({ path: `/tmp/shots/${tag}-${name}-panel.jpg`, type: 'jpeg', quality: 50 });
        await pg.keyboard.press('Escape'); const gone = await pg.evaluate(() => !document.getElementById('shPanel')); res += ' escCloses=' + gone;
      }
      const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      console.log(`PAGE ${tag} ${name} over=${over} ${res} errs=${JSON.stringify(errs)}`);
      await pg.close();
    }
    for (const [name, path, hit] of [['deep-play', 'open-plays.html#play-DIA', '#play-DIA.sh-hit'], ['deep-vol', 'vol-sheet.html#MSTR', 'tr#MSTR.sh-hit'], ['deep-read', 'index.html?sym=NVDA', '#answer h2']]) {
      const pg = await ctx.newPage(); await pg.goto('http://localhost:8080/' + path, { waitUntil: 'networkidle' });
      const okv = await pg.waitForSelector(hit, { timeout: 25000 }).then(() => true).catch(() => false);
      const txt = name === 'deep-read' ? await pg.evaluate(() => document.getElementById('sym').value) : '';
      const vis = await pg.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 5; }, hit);
      console.log(`PAGE ${tag} ${name} landed=${okv} inView=${vis} ${txt}`);
      if (tag === 'p' && name === 'deep-play') await pg.screenshot({ path: '/tmp/shots/p-deep-play.jpg', type: 'jpeg', quality: 50 });
      await pg.close();
    }
    await ctx.close();
  }
  await b.close();
})();
