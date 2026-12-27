#!/usr/bin/env node
// Share cards, step 1 of 2: works out the text for each page's link-preview image from the site's own record files
// (the same model the "Is it working yet?" page uses) and writes a small spec. _share_cards.py draws the images.
// Usage: node _share_cards.js data/snap /tmp/share-spec.json
const fs = require('fs'), path = require('path');
const WY = require('./js/working-yet.js');
const snap = process.argv[2] || 'data/snap', out = process.argv[3] || '/tmp/share-spec.json';
const rd = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const pick = rd(path.join(snap, 'ta-pick.json')), rec = rd(path.join(snap, 'play-record.json')), share = rd(path.join(snap, 'share-pick.json'));
const bars = {}, syms = new Set(['SPY', 'QQQ']);
((pick && pick.picks) || []).forEach(p => syms.add(p.sym)); ((rec && rec.plays) || []).forEach(p => syms.add(p.sym));
syms.forEach(s => { const j = rd(path.join(snap, 'ta', s + '.json')); if (j && j.bars) bars[s] = j.bars; });
const M = WY.model({ pick, rec, share, bars, bt: {} });
const spy = bars.SPY || [], last = spy.length ? spy[spy.length - 1].d : null;
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const money = (r, x) => r.unit === 'pct' ? (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(2) + '%' : (x >= 0 ? '+$' : '\u2212$') + Math.abs(Math.round(x)).toLocaleString('en-US');
const rules = M.rules.map(r => ({ key: r.key, name: { pick: 'Daily SPY/QQQ pick', plays: 'Paper plays', share: 'Share rule' }[r.key] || r.name,
  graded: r.n, need: M.need, wins: r.wins, losses: r.losses, result: r.n ? money(r, r.total) + (r.unit === 'usd' ? (r.key === 'pick' ? ' a contract' : ' on paper') : '') : 'none graded yet',
  sign: r.n ? (r.total >= 0 ? 1 : -1) : 0, verdict: r.verdict.label }));
fs.writeFileSync(out, JSON.stringify({ asOf: last ? 'as of the ' + day(last) + ' close' : '', rules, allEarly: M.allEarly }, null, 1));
console.log('share spec: ' + rules.map(r => r.key + ' ' + r.graded + '/' + r.need + ' ' + r.result).join('; ') + ' (' + (last || 'no date') + ')');
