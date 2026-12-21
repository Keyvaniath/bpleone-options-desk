const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [name, w, h] of [['a', 1280, 900], ['b', 1280, 900], ['a', 390, 844], ['b', 390, 844]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`http://localhost:8080/design-${name}.html`); await p.waitForTimeout(2000);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await p.screenshot({ path: `/tmp/shots/${name}-${w}.jpg`, fullPage: true, type: 'jpeg', quality: 72 });
    console.log('PAGE', name, w, 'errors', errs.length, errs[0] || '', 'sideways', sx);
  }
  await b.close();
})();
