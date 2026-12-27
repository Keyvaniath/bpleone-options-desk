const { chromium } = require('playwright');
const U = 'http://localhost:8080/_sitesw/';
const C = {
  A: ['Daily pick', 'Open plays', 'Play lessons', 'Weekly recap', 'Working yet?'],
  B: ['Daily pick', 'Open plays', 'Lessons', 'Recap', 'Working yet?'],
  C: ['Pick', 'Open plays', 'Lessons', 'Weekly recap', 'Working yet?'],
  D: ['Daily pick', 'Open plays', 'Lessons', 'Recap', 'Scorecard'],
  E: ['Daily pick', 'Open plays', 'Play lessons', 'Weekly recap'],
  F: ['Today\u2019s pick', 'Open plays', 'Lessons', 'Recap', 'Working yet?'],
  G: ['Pick', 'Open', 'Lessons', 'Recap', 'Working yet?']
};
(async () => {
  const b = await chromium.launch();
  for (const w of [360, 375, 390, 414]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.addInitScript(() => localStorage.setItem('bpl_tour', 'skip'));
    const pg = await ctx.newPage(); await pg.goto(U + 'working.html', { waitUntil: 'networkidle' });
    const res = await pg.evaluate(C => { const row = document.querySelector('.coach-sub-in'); const out = {}; for (const [k, L] of Object.entries(C)) { row.innerHTML = L.map((t, i) => '<a href="#" class="' + (i === L.length - 1 ? 'on' : '') + '">' + t + '</a>').join(''); out[k] = row.scrollWidth - row.clientWidth; } return out; }, C);
    console.log('TABS ' + w + ' ' + JSON.stringify(res));
    await ctx.close();
  }
  await b.close();
})();
