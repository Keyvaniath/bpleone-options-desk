// How options work (12/27): seven lessons, fixed past examples, checked arithmetic, sources, quick checks, browser-only progress.
const assert = require('assert'); const fs = require('fs');
const O = require('./js/options-basics.js'); const W = require('./js/what-if.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const L = O.lessons(), N = O.numbers(), E = O.EX;
ok(L.length === 7 && L.every((l, i) => l.id === i + 1 && l.title && l.sub && l.body && l.quiz), 'seven lessons, each with a title, body and quick check');
ok(L.every(l => /<svg class="ob-pic"/.test(l.body)), 'every lesson has a small picture');
ok(L.slice(0, 6).every(l => /Past example \(Dec 25, 2026 snapshot, prices from the Dec 24, 2026 close\)/.test(l.body)), 'lessons 1-6 label their numbers as past examples with the date');
ok(L.every(l => l.quiz.a >= 0 && l.quiz.a < l.quiz.opts.length && l.quiz.why), 'every quick check has a valid answer and a reason');
// arithmetic matches the OIC rules
ok(N.callCost === 913 && N.putCost === 775, 'premium x 100 = cost of one contract');
ok(N.callBE === 749.13 && N.putBE === 732.25, 'breakeven: strike + premium for a call, strike - premium for a put');
ok(N.i735 === 5.23 && Math.abs(N.i735 + N.t735 - N.m735) < 0.005 && N.m745 > 0, 'intrinsic + time value = price; out of the money is all time value');
ok(N.decay[0].pct > N.decay[1].pct && N.decay[1].pct > N.decay[2].pct && N.decay[0].mid < N.decay[2].mid, 'shorter expiry is cheaper but decays faster as a share of its price');
ok(N.decay[0].pct / N.decay[2].pct > 3, 'claim: more than three times as fast');
ok(N.daily16 === 0.74 && N.tDaily16 === 2.2, 'rule of 16: IV / 16');
ok(N.tslaPremPct > N.spyPremPct, 'higher IV, higher premium as a share of the price');
ok(N.gapCusd === 23 && N.gapPusd === 146 && N.gapPpct > N.gapCpct, 'bid-ask gap per contract and in percent');
ok(N.putSellerMax === 73234, 'put seller worst case: strike x 100 less the premium collected');
// the CVX play numbers match the paper record rules and the What if? estimate
const cv = E.cvx;
ok(N.cvxStop1 === cv.stop && N.cvxTarget15 === cv.target, 'stop = entry - 1 ATR, target = entry + 1.5 ATR');
const PP = { nextSession: d => { let t = new Date(Date.parse(d + 'T12:00:00Z') + 864e5); while ([0, 6].includes(t.getUTCDay()) || ['2026-12-25', '2027-01-01'].includes(t.toISOString().slice(0, 10))) t = new Date(t.getTime() + 864e5); return t.toISOString().slice(0, 10); } };
const play = { side: 'call', entry: cv.entry, entryDay: '2026-12-23', stop: cv.stop, target: cv.target, strike: cv.strike, iv: cv.iv, atr: cv.atr };
const c0 = W.calc(play, { px: cv.entry, day: '2026-12-23' }, PP), cT = W.calc(play, { px: cv.target, day: '2026-12-29' }, PP), cS = W.calc(play, { px: cv.stop, day: '2026-12-24' }, PP);
ok(c0.v0 === cv.est && c0.paid === cv.paid && cT.usd === cv.ifTarget && cS.usd === cv.ifStop, 'CVX option estimates match What if?');
ok(W.sessions(play, PP)[4] === '2026-12-30' && W.expiry(play) === '2027-01-06', 'CVX last day and estimated expiry');
// selling risk is stated, not taught
const L3 = L[2].body;
ok(/does not teach it/.test(L3) && /maximum loss is unlimited/.test(L3) && /\$73,234/.test(L3), 'selling risk stated plainly, with a real worst case');
ok(!/how to sell|sell to open|credit spread|covered call/i.test(O.html()), 'no lesson on how to sell options');
// sources
const H = O.html();
ok(O.SRC.length >= 10 && O.SRC.every(s => /^https:\/\/(www\.|prd-web\.)?(optionseducation\.org|theocc\.com)\//.test(s[1])), 'sources are OIC and OCC pages');
ok(/id="sources"/.test(H) && O.SRC.every(s => H.includes(s[1])), 'every source is listed on the page');
ok(/paper practice only/.test(H) && /no proven edge/.test(H), 'paper practice and no proven edge');
// quick checks with a fake DOM: right answers stored, wrong ones not
function fakeRoot() {
  const boxes = {};
  return { boxes, querySelector(sel) { const m = /data-oquiz="(\d)"/.exec(sel); if (!m) return null; return boxes[m[1]] || (boxes[m[1]] = mkBox()); } };
  function mkBox() {
    const box = { _h: '', btns: [], ans: { innerHTML: '' } };
    Object.defineProperty(box, 'innerHTML', { get() { return box._h; }, set(v) { box._h = v; box.btns = [...v.matchAll(/data-i="(\d)"/g)].map(x => ({ dataset: { i: x[1] }, classList: { add() {} } })); } });
    box.querySelectorAll = () => box.btns; box.querySelector = () => box.ans; return box;
  }
}
let saved = null; const store = { get: () => ({}), set: o => { saved = JSON.parse(JSON.stringify(o)); } };
const R = fakeRoot(); O.wire(R, store);
R.boxes[1].btns[0].onclick(); ok(saved === null && /Not quite/.test(R.boxes[1].ans.innerHTML), 'wrong answer is not saved');
R.boxes[1].btns[1].onclick(); ok(saved && saved[1] === 1 && /Right/.test(R.boxes[1].ans.innerHTML), 'right answer is saved');
ok(O.KEY === 'ob_done', 'progress key');
// pages and nav
const page = fs.readFileSync('options-basics.html', 'utf8');
ok(/buildNav\('learn'\)/.test(page) && /js\/options-basics\.js/.test(page) && /css\/options-basics\.css/.test(page), 'page wiring');
ok(/'options-basics\.html', 'Options basics'/.test(fs.readFileSync('js/app.js', 'utf8')), 'Options basics tab under Learn');
ok(/href="options-basics\.html"/.test(fs.readFileSync('learn.html', 'utf8')), 'Learn page links to the options lessons');
const hrefs = [...H.matchAll(/href="([a-z-]+\.html)/g)].map(m => m[1]); ok(hrefs.every(f => fs.existsSync(f)), 'every page link exists');
ok(/opt_seen/.test(fs.readFileSync('js/what-if.js', 'utf8')) && /opt_seen/.test(fs.readFileSync('play-lessons.html', 'utf8')), 'What if? and Play lessons record use for Your path');
console.log('options basics: ' + n + ' checks passed');
