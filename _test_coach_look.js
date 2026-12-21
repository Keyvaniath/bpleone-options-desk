// 12/21 design B ("coach"): the five Chart Tracker pages use the light look with a simple header and no old desk clutter.
const fs = require('fs');
let pass = 0, fail = 0;
const t = (n, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', n); } };
const read = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const app = read('js/app.js'), css = read('css/coach.css');
const PAGES = { 'index.html': 'tracker', 'chart-screener.html': 'chart-screener', 'practice.html': 'practice', 'learn.html': 'learn', 'ta-pick.html': 'ta-pick' };
Object.entries(PAGES).forEach(([f, id]) => {
  const h = read(f);
  t(f + ' starts in the coach look', /<html lang="en" class="coach">/.test(h));
  t(f + ' loads css/coach.css', /href="css\/coach\.css/.test(h));
  t(f + " calls buildNav('" + id + "')", h.indexOf("buildNav('" + id + "')") >= 0);
  t(id + ' is a coach page in app.js', new RegExp("COACH_PAGES = \\[[^\\]]*'" + id + "'").test(app));
});
t('coach pages return early from buildNav', /if \(COACH_PAGES\.indexOf\(activePage\) >= 0\) return buildCoachNav\(activePage\);/.test(app));
const coachNav = app.slice(app.indexOf('function buildCoachNav'), app.indexOf('function buildMobileTabs'));
t('coach header has no ticker tape, badges, search or subscribe', !/ticker-tape|FREE BETA|Subscribe|navSearch|dataStatusPill|nav-live-pulse/.test(coachNav));
t('coach header links the five pages', ['index.html', 'chart-screener.html', 'practice.html', 'learn.html', 'ta-pick.html'].every(u => coachNav.indexOf("'" + u + "'") >= 0));
t('coach footer is short and keeps the disclosure', /if \(isCoachPage\(\)\)[\s\S]{0,400}Information only, not investment advice[\s\S]{0,200}about\.html#disclosure/.test(app));
t('old desk clutter is hidden on coach pages', ['.ticker-tape', '#brain-status-bar', '#bpleoneRecentBar', '#dataModeBanner', '#bp-auth-slot'].every(s => css.indexOf('html.coach ' + s) >= 0));
t('every coach rule is scoped to html.coach', css.split('\n').filter(l => /^[^\s\/@}][^{]*\{/.test(l)).every(l => l.startsWith('html.coach')));
t('monospace is swapped for the rounded sans', /--font-mono: var\(--font-sans\)/.test(css));
const idx = read('index.html');
t('home keeps the watchlist, live price, prices to watch, detailed chart, cards and pick', ['tk_watch', 'C.quote(', 'Prices to watch', 'TAChart.draw', 'Every number, explained', 'Daily practice pick'].every(s => idx.indexOf(s) >= 0));
t('home says the pick has no proven edge', /no proven edge after costs/.test(idx));
t('older pages keep the desk header', /const navHtml = ''/.test(app) && /ticker-tape/.test(app));
console.log(`coach look: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
