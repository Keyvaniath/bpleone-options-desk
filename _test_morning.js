// Morning card (12/26): four plain lines with the right links, and honest wording when a part is missing.
const assert = require('assert'); const Mo = require('./js/morning.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const screen = { day: '2026-12-24', rows: [{ sym: 'SPY', headline: 'Uptrend, pushing higher', tone: 'up' }, { sym: 'QQQ', headline: 'No clear trend', tone: 'flat' }, { sym: 'AAPL', headline: 'x', tone: 'up' }] };
const board = { counts: { open: 14, ahead: 8, behind: 6, waiting: ['AAPL'] }, plays: [{ sym: 'DIA', near: 0.14, nearWhat: 'stop' }] };
const vol = { weekExp: '2026-12-31', rows: [{ sym: 'MSTR', movePct: 8.66 }, { sym: 'BE', movePct: 6.8 }, { sym: 'COIN', movePct: 6.78 }], spy: { movePct: 1.04, lo: 732.51, hi: 747.95 } };
const M = Mo.model({ screen, board, vol, drill: { streak: 2, week: 0.7, today: { done: 0, score: 0 } } });
ok(M.lines.map(l => l.key).join() === 'market,plays,swings,drill', 'four lines in order');
ok(M.lines[0].text === 'SPY: uptrend, pushing higher. QQQ: no clear trend.' && /2 of 3 names lean up/.test(M.lines[0].sub) && /Thu, Dec 24 close/.test(M.lines[0].sub), 'market line in plain words, dated');
ok(/14 paper plays open: 8 ahead, 6 behind/.test(M.lines[1].text) && /DIA is closest/.test(M.lines[1].sub) && /next open: AAPL/.test(M.lines[1].sub) && M.lines[1].href === 'open-plays.html', 'plays line links the board');
ok(/by Thu, Dec 31: MSTR ±8.7%, BE ±6.8%, COIN ±6.8%/.test(M.lines[2].text) && /\$732.51 to \$747.95/.test(M.lines[2].sub), 'swings line');
ok(/five real past charts/.test(M.lines[3].text) && /2-day streak, 70% right/.test(M.lines[3].sub) && M.lines[3].cta === 'Start', 'drill line, not yet played');
const D = Mo.model({ screen, drill: { streak: 3, today: { done: 5, score: 4 } } });
ok(D.lines.length === 2 && /done: 4 of 5 right/.test(D.lines[1].text) && D.lines[1].cta === 'Five more', 'missing parts are left out; drill done');
const el = { innerHTML: '' }; Mo.render(el, M); ok(/Your morning in a minute/.test(el.innerHTML) && (el.innerHTML.match(/class="mm-row"/g) || []).length === 4, 'renders four rows');
ok(Mo.candidates({ names: { A: [['d', 0.2]], B: [['d', 0.9]], C: [['d', 0.5]] } }, 2).join() === 'B,C', 'chain candidates by IV');
console.log('morning: ' + n + ' checks passed');
