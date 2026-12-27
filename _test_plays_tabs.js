// Plays tabs (12/27): four short tabs that fit a 360-px phone; Play lessons lights Recap and stays linked.
const assert = require('assert'); const fs = require('fs');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const app = fs.readFileSync('js/app.js', 'utf8');
const m = /'ta-pick': (\[\[.*?\]\])\n/.exec(app); ok(m, 'Plays tabs found');
const tabs = JSON.parse(m[1].replace(/'/g, '"'));
ok(tabs.length === 4 && tabs.map(t => t[1]).join('|') === 'Daily pick|Open plays|Recap|Working yet?', 'four tabs');
ok(tabs.every(t => fs.existsSync(t[0])), 'every tab page exists');
ok(/COACH_SUB_ALIAS = \{ 'play-lessons\.html': 'week\.html' \}/.test(app), 'Play lessons lights the Recap tab');
['week.html', 'open-plays.html', 'ta-pick.html', 'js/path.js', 'js/working-yet.js'].forEach(f => ok(/play-lessons\.html/.test(fs.readFileSync(f, 'utf8')), f + ' links to Play lessons'));
ok(/buildNav\('ta-pick'\)/.test(fs.readFileSync('play-lessons.html', 'utf8')), 'Play lessons keeps the Plays menu');
console.log('plays tabs: ' + n + ' checks passed');
