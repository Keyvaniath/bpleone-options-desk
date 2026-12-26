// Tap-to-explain (js/explain.js): the worked numbers must come from the same inputs as the tile and land on the
// same number. Runs the real options summary on the saved SPY chain, then checks every working line against the tile.
const fs = require('fs');
const E = require('./js/explain.js');
const S = require('./_options_snapshot.js');
let pass = 0, fail = 0;
function t(msg, cond) { if (cond) pass++; else { fail++; console.log('FAIL: ' + msg); } }
const near = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= tol;
const lastNum = s => { const m = String(s).replace(/,/g, '').match(/(-?[\d.]+)\D*$/); return m ? Number(m[1]) : null; };

// ---------- options: real SPY chain from the Dec 21 snapshot ----------
const raw = JSON.parse(fs.readFileSync(__dirname + '/data/test/chain-spy-1221.json', 'utf8'));
const ix = {}; raw.cols.forEach((c, i) => ix[c] = i);
const contracts = raw.rows.map(r => ({ type: r[ix.t], strike: r[ix.k], exp: r[ix.exp], bid: r[ix.bid], ask: r[ix.ask], last: r[ix.last], iv: r[ix.iv], oi: r[ix.oi], volume: r[ix.vol] }));
const nowMs = Date.UTC(2026, 11, 21, 18, 0, 0);   // Mon Dec 21, 1 PM ET (market hours)
const s = S.summarize('SPY', raw.spot, contracts, nowMs);
const det = s.detail, fl = s.flow, w = det.work;
const flow = { updatedAt: nowMs, detail: { SPY: det }, flows: [fl], unusualContracts: s.unusualRows };
const D = E.proData('SPY', flow, { ranks: { SPY: { iv: 0.137, lo: 0.12, hi: 0.21, days: 25, ready: true, rank: 19, pct: 10 } } }, 0.12);
t('summary stores the working inputs', w && w.expMove && w.frontIV && w.maxPain && w.pcOI && w.rule);

// Expected move: call mid + put mid = the tile's dollars; ÷ spot = the tile's percent.
const em = E.W.expMove(w.expMove, det.spot);
t('expected move: mids add up to the tile ($' + det.expMove + ')', em.dollars === det.expMove);
t('expected move: percent matches the tile (' + det.expMovePct + '%)', em.pct === det.expMovePct);
t('expected move: mids are (bid + ask) ÷ 2', near(w.expMove.callMid, (w.expMove.callBid + w.expMove.callAsk) / 2, 1e-9) && near(w.expMove.putMid, (w.expMove.putBid + w.expMove.putAsk) / 2, 1e-9));
let x = E.build('pxMove', D);
const mvLine = x.match(/call mid ([\d.]+).*?put mid ([\d.]+).*?= \$([\d.]+)/);
t('expected move: the numbers shown in the working add up exactly and end on the tile', mvLine && near(Number(mvLine[1]) + Number(mvLine[2]), Number(mvLine[3]), 1e-9) && lastNum(E.DEF.pxMove(D).work[0]) === det.expMove);
t('expected move: panel value is the tile value', x.indexOf('±' + det.expMovePct.toFixed(2) + '%') >= 0);

t('front IV: average of the ATM call and put IV = tile', E.W.frontIV(w.frontIV) === det.frontIV);
t('IV 30: average of the stored IVs = tile (' + det.iv30 + ')', near(E.W.iv30(w.iv30), det.iv30, 0.0005));
t('put/call OI: puts ÷ calls = tile (' + det.pcOI + ')', E.W.pcOI(w.pcOI) === det.pcOI);
t('put/call OI: same totals as the flow row', w.pcOI.callOI === fl.callOI && w.pcOI.putOI === fl.putOI);
t('put/call volume = flow row', E.W.pcVol(fl) === fl.pcVol);
t('net premium = flow row', E.W.net(fl) === fl.netDollarPct);
t('max pain: the working names the tile strike', w.maxPain.strike === det.maxPain);
t('max pain: owed at max pain is the smallest', w.maxPain.owedAtMaxPain <= w.maxPain.owedAtAtm);
const g = det.gex;
t('gamma flip: straight line between the two grid steps = tile ($' + g.flip + ')', near(E.W.flip(g.flipWork), g.flip, 0.011));
t('gamma flip: the two steps straddle zero', g.flipWork.below[1] * g.flipWork.above[1] <= 0);
const wl = E.W.walls(g.byStrike);
if (g.byStrike.some(r => r[0] === g.callWall)) t('call wall is the largest gamma among the strikes shown', wl.callWall === g.callWall);
if (g.byStrike.some(r => r[0] === g.putWall)) t('put wall is the most negative gamma among the strikes shown', wl.putWall === g.putWall);

// Every panel builds, ends its working on the shown number, and marks what kind of number it is.
const keys = ['pxMove', 'pxIv30', 'pxIvRv', 'pxIvRank', 'pxMaxPain', 'pxPcOI', 'pxPcVol', 'pxNet', 'pxGamma', 'pxCallWall', 'pxPutWall', 'pxFlip', 'pxUnusual'];
keys.forEach(k => {
  const d = E.DEF[k](D);
  t(k + ': has a title, value, formula and a source with a link', d.title && d.value && d.formula && d.sources.length && d.sources[0].url);
  t(k + ': is marked quoted, calculated or model', ['quote', 'calc', 'model'].indexOf(d.kind) >= 0);
  if (d.kind === 'model') t(k + ': a model estimate states its assumption', /assum|Assumption|VIX/.test(d.formula));
  const h = E.build(k, D);
  t(k + ': panel has Source and How it\u2019s worked out', /<b>Source<\/b>/.test(h) && /How it\u2019s worked out/.test(h));
});
const num = (k, v) => near(lastNum(E.DEF[k](D).work.slice(-1)[0]), v, 0.006);
t('IV 30 working ends on the tile', num('pxIv30', Number((det.iv30 * 100).toFixed(1))));
t('put/call OI working ends on the tile', num('pxPcOI', det.pcOI));
t('put/call volume working ends on the tile', num('pxPcVol', fl.pcVol));
t('net premium working ends on the tile', near(lastNum(E.DEF.pxNet(D).work[0]), Math.round(fl.netDollarPct * 100), 0));
t('flip working ends on the tile', num('pxFlip', g.flip));
t('IV vs real: same ratio as the tile (iv ÷ rv, both fractions)', E.W.ivRv(det.iv30, 0.12) === Math.round(det.iv30 / 0.12 * 100) / 100);
t('IV rank working uses the saved low and high', /12\.0%/.test(E.DEF.pxIvRank(D).work[0]) && /21\.0%/.test(E.DEF.pxIvRank(D).work[0]));
x = E.DEF.pxUnusual(D);
t('unusual: the list holds the contracts themselves', x.list.length === Math.min(s.unusualRows.length, 8) && (!x.list.length || /volume [\d,]+ vs open interest/.test(x.list[0])));
t('unusual: the rule says volume > open interest and the minimum', /volume > open interest/.test(x.formula) && /100/.test(x.formula));

// Option chain link points at the right expiry (Yahoo takes the expiry as Unix seconds at 00:00 UTC).
const src = E.SRC.chain('SPY', '2026-12-28');
t('chain link: Yahoo options page for that expiry', src.url === 'https://finance.yahoo.com/quote/SPY/options/?date=' + Date.UTC(2026, 11, 28) / 1000);
t('history link', E.SRC.bars('QQQ').url === 'https://finance.yahoo.com/quote/QQQ/history/');
t('desk file link', E.SRC.desk('data/snap/options-flow.json').url === 'https://github.com/Keyvaniath/bpleone-options-desk/blob/main/data/snap/options-flow.json');

// Live snapshot: every covered name builds every panel without an error.
const live = JSON.parse(fs.readFileSync(__dirname + '/data/snap/options-flow.json', 'utf8'));
let bad = [];
Object.keys(live.detail).forEach(sym => { const d = E.proData(sym, live, null, null); keys.forEach(k => { try { E.build(k, d); } catch (e) { bad.push(sym + ' ' + k + ': ' + e.message); } }); });
t('all ' + Object.keys(live.detail).length + ' covered names build all 13 panels' + (bad.length ? ' (' + bad.slice(0, 3).join('; ') + ')' : ''), !bad.length);

// ---------- chart checks: the panel reads the same bar the checklist was read from ----------
const tr = JSON.parse(fs.readFileSync(__dirname + '/data/snap/ta-tracker.json', 'utf8'));
['SPY', 'QQQ'].forEach(sym => {
  const n = tr.names[sym], b = n.bars[n.bars.length - 1], X = E.taData(sym, n.bars, n.read), box = n.read.checklist.boxes;
  t(sym + ': checks are read from the last bar (' + b.d + ') = the read\u2019s day', b.d === n.read.day);
  t(sym + ' 200-day: panel yes/no = checklist = close vs average', X.chk200.yes === box[0].yes && box[0].yes === (b.c > b.s200));
  t(sym + ' 20-day: panel yes/no = checklist = close vs average', X.chk20.yes === box[1].yes && box[1].yes === (b.c > b.e20));
  t(sym + ' RSI: panel yes/no = checklist = 50 to 70', X.chkRsi.yes === box[2].yes && box[2].yes === (b.rsi >= 50 && b.rsi <= 70));
  t(sym + ' MACD: panel yes/no = checklist = MACD above signal', X.chkMacd.yes === box[3].yes && box[3].yes === (b.macd > b.sig));
  const r = E.DEF.chkRsi(X.chkRsi);
  t(sym + ' RSI panel shows the number against 50 and 70 with recent history', r.value.indexOf(b.rsi.toFixed(2)) >= 0 && /50 and 70/.test(r.compare) && /<svg/.test(r.chart));
  const m = E.DEF.chkMacd(X.chkMacd);
  t(sym + ' MACD panel shows both lines', m.value.indexOf(b.macd.toFixed(2)) >= 0 && m.value.indexOf(b.sig.toFixed(2)) >= 0 && /path/.test(m.chart));
  const a = E.DEF.chk200(X.chk200);
  t(sym + ' 200-day panel shows price, average and the gap', a.value.indexOf(b.c.toFixed(2)) >= 0 && a.value.indexOf(b.s200.toFixed(2)) >= 0 && /%/.test(a.compare));
  (n.read.watch || []).filter(w => w.price).forEach(w0 => {
    const d = E.DEF.watch({ sym, kind: w0.kind, price: w0.price, distPct: w0.distPct, text: w0.text, close: n.read.close, day: n.read.day });
    t(sym + ' watch ' + w0.kind + ': working distance agrees with the chip (' + w0.distPct + '%)', near(Math.abs(lastNum(d.work[0])), w0.distPct, 0.051));
  });
});

// ---------- daily pick: the stop and target working lands on the levels shown ----------
const PP = require('./js/pick-plan.js');
// Frozen Dec 22 files with the SPY paper put open (the live pick file has no open pick most days).
const pk = JSON.parse(fs.readFileSync(__dirname + '/data/test/ta-pick-1222.json', 'utf8'));
const tr22 = JSON.parse(fs.readFileSync(__dirname + '/data/test/ta-tracker-1222.json', 'utf8'));
const plan = PP.plan(pk, 'SPY', tr22.names.SPY.bars, {}, nowMs);
const L = E.pkData('SPY', plan.trade, null);
if (L) {
  ['stop', 'target'].forEach(k => {
    const d = E.DEF.pkLevel(L[k]);
    const m = d.work[0].match(/([\d.]+) ([+−]) ([\d.]+) × ([\d.]+) = ([\d.]+)/);
    t('pick ' + k + ': working ends on the level shown (' + plan.trade[k] + ')', m && Number(m[5]) === plan.trade[k]);
    t('pick ' + k + ': base ± mult × ATR = the level', near((m[2] === '+' ? 1 : -1) * L[k].mult * L[k].atr + L[k].base, plan.trade[k], 0.006));
  });
} else t('pick levels available for the open SPY pick', false);
t('pick: rule text for each live rule', Object.keys(pk.plan).every(s0 => E.RULE_TEXT[pk.plan[s0].rule]));

// ---------- panel registry: a stable id replaces the entry instead of adding one ----------
const before = Object.keys(E._reg).length;
for (let i = 0; i < 50; i++) E.attr('pick', { headline: 'x' + i }, 'today-pick');
t('repainting with the same id keeps one entry', Object.keys(E._reg).length === before + 1 && E._reg['k-today-pick'].data.headline === 'x49');
t('attr marks the element for keyboard and screen readers', /tabindex="0" role="button" aria-haspopup="dialog"/.test(E.attr('col', { title: 'a' })));
t('mid with three decimals is shown in full', E.fm(2.345) === '2.345' && E.fm(2.34) === '2.34');

// ---------- pages load the shared script and nothing uses hover alone ----------
['index.html', 'ta-pick.html', 'chart-screener.html', 'practice.html'].forEach(p => t(p + ' loads js/explain.js', /js\/explain\.js\?v=\d+/.test(fs.readFileSync(__dirname + '/' + p, 'utf8'))));
const css = fs.readFileSync(__dirname + '/css/coach.css', 'utf8');
t('tappable numbers have a visible mark and a focus ring', /\[data-xp\]::after/.test(css) && /\[data-xp\]:focus-visible/.test(css));

console.log('explain: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
