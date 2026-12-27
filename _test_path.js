// Your path (12/27): stages tick off from real progress, one next step using the weakest drill skill.
const assert = require('assert'); const P = require('./js/path.js'); const D = require('./js/drill.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const fs = require('fs');
ok(P.STAGES.length === 6 && P.STAGES.every(s => s.can), 'six stages, each says what you can do after it');
const E = P.model({});
ok(E.current === 'chart' && E.doneCount === 0 && !E.started && /lesson 1, \u201cReading a price bar\u201d/.test(E.next.text) && E.next.href === 'learn.html#l1', 'fresh start: lesson 1 next');
// lessons 1-2 done, no drill yet
let M = P.model({ done: { 1: 1, 2: 1 } });
ok(M.current === 'chart' && /Do today\u2019s drill/.test(M.next.text) && /Trend needs more answers/.test(M.next.text), 'drill is next once the lessons are done');
// real drill progress through Drill.stats: trend strong, rsi weak
let p = D.emptyP(); for (let i = 0; i < 6; i++) D.record(p, '2026-12-24', 'trend', true, true); for (let i = 0; i < 5; i++) D.record(p, '2026-12-24', 'rsi', i === 0, true);
const st = D.stats(p, '2026-12-24');
M = P.model({ done: { 1: 1, 2: 1, 3: 1, 4: 1 }, skills: st.skills, weak: st.weak });
ok(M.stages[0].ok && M.current === 'momentum', 'stage 1 done from lessons and trend drill accuracy');
ok(/weakest drill skill is RSI \(1 of your last 5 right\)/.test(M.next.text) && M.next.href === 'learn.html#l3' && M.next.also.href === 'drill.html', 'next step names the weakest skill and its lesson');
ok(M.stages[1].items.find(x => x.type === 'rsi').how === '1 of your last 5 right; needs 5+ answers at 70%', 'skill shows real accuracy');
// everything through stage 4, practice next
const allSk = ['trend', 'rsi', 'macd', 'level', 'stop'].map(t => ({ type: t, n: 10, acc: 0.8 }));
M = P.model({ done: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1 }, skills: allSk, pr: { open: [{ kind: 'shares' }], closed: [] } });
ok(M.doneCount === 4 && M.current === 'practice' && /Practice page/.test(M.next.text) && /1 of 3/.test(M.next.text), 'practice stage counts real practice trades');
M = P.model({ done: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1 }, skills: allSk, pr: { open: [{ kind: 'shares' }, { kind: 'shares' }], closed: [{ kind: 'shares' }] } });
ok(M.current === 'options' && /paper call or put/.test(M.next.text), 'options stage wants one practice call or put');
M = P.model({ done: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1 }, skills: allSk, pr: { open: [{ kind: 'put' }, { kind: 'shares' }], closed: [{ kind: 'shares' }] } });
ok(M.current === null && M.doneCount === 6 && /finished the path/.test(M.next.text), 'all six done');
const el = { innerHTML: '' }; P.render(el, P.model({ done: { 1: 1 } })); const h = el.innerHTML;
ok(/Your next step/.test(h) && /You are here/.test(h) && /After this you can/.test(h) && /Play lessons/.test(h), 'page parts');
ok(/does not mean the rules make money/.test(h) && /no proven edge/.test(h) && /paper practice only/.test(h) && /nothing is sent anywhere/.test(h), 'plain warnings and privacy');
const hrefs = [...h.matchAll(/href="([a-z-]+\.html)/g)].map(m => m[1]); ok(hrefs.every(f => fs.existsSync(f)), 'every link points to a page in the repo');
ok(/'path\.html', 'Your path'/.test(fs.readFileSync('js/app.js', 'utf8')), 'Your path tab under Learn');
console.log('your path: ' + n + ' checks passed');
