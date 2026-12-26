const { chromium } = require('playwright');
const fs = require('fs'), zlib = require('zlib');
const emit = f => { console.log('=====FILE ' + f); console.log(zlib.gzipSync(fs.readFileSync(f)).toString('base64')); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const pages = [['today-new', 'index.html'], ['today-aapl', 'index.html?sym=AAPL'], ['pro-aapl', 'index.html?sym=AAPL&view=pro'], ['pro-spy', 'index.html?sym=SPY&view=pro'], ['screener', 'chart-screener.html'], ['pick', 'ta-pick.html'], ['learn', 'learn.html'], ['practice', 'practice.html'], ['about', 'about.html']];
  for (const [tag, url] of pages) {
    const t0 = Date.now();
    await p.goto('http://localhost:8080/' + url, { waitUntil: 'load' });
    const tLoad = Date.now() - t0;
    await p.waitForTimeout(6000);
    const info = await p.evaluate(() => {
      const lum = c => { const m = c.match(/[\d.]+/g); if (!m) return null; const [r, g, b, a] = m.map(Number); if (a === 0) return null; const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const m = c.match(/[\d.]+/g); if (m && (m.length < 4 || Number(m[3]) > 0.5)) return c; } return 'rgb(255,255,255)'; };
      const seen = new Set(), bad = []; let small = 0, total = 0;
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode, el = n.parentElement; if (!el || seen.has(el) || !n.textContent.trim()) continue; seen.add(el);
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || el.offsetParent === null && cs.position !== 'fixed') continue;
        total++; const fs = parseFloat(cs.fontSize); if (fs < 12) small++;
        const L1 = lum(cs.color), L2 = lum(bgOf(el)); if (L1 == null || L2 == null) continue;
        const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        const need = fs >= 18.66 || (fs >= 14 && Number(cs.fontWeight) >= 700) ? 3 : 4.5;
        if (cr < need) bad.push({ t: n.textContent.trim().slice(0, 50), cr: Math.round(cr * 100) / 100, fs, color: cs.color });
      }
      bad.sort((a, b) => a.cr - b.cr);
      return { text: document.body.innerText.replace(/\n{2,}/g, '\n').slice(0, 5000), small, total, lowContrast: bad.length, worst: bad.slice(0, 8), h: document.documentElement.scrollHeight };
    });
    const res = performance && await p.evaluate(() => performance.getEntriesByType('resource').reduce((a, r) => a + (r.transferSize || 0), 0));
    console.log('PAGE ' + tag + ' load ' + tLoad + 'ms height ' + info.h + 'px bytes ' + res + ' textNodes ' + info.total + ' under12px ' + info.small + ' lowContrast ' + info.lowContrast + ' worst ' + JSON.stringify(info.worst));
    const f = '/tmp/shots/w-' + tag + '.jpg'; await p.screenshot({ path: f, type: 'jpeg', quality: 45, fullPage: true }); emit(f);
    const tf = '/tmp/shots/w-' + tag + '.txt'; fs.writeFileSync(tf, info.text); emit(tf);
  }
  console.log('ERRORS ' + errs.length + ' ' + errs.slice(0, 5).join(' | '));
  await b.close();
})();
