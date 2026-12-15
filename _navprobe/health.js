(() => {
  const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const leaves = [...document.body.querySelectorAll('*')].filter(e => !e.children.length && vis(e) && !e.closest('nav,.navbar,.ticker-tape,#site-footer,footer,script,style'));
  const txt = leaves.map(e => (e.innerText || '').trim()).filter(Boolean);
  const ph = txt.filter(t => /^(--|—|-|…|\.\.\.|loading…?|loading\.\.\.|n\/a|\$?--|—%|--%)$/i.test(t)).length;
  const nums = txt.filter(t => /\d/.test(t)).length;
  const body = document.body.innerText.replace(/\s+/g, ' ');
  const grab = (re, n) => { const out = []; let m; const g = new RegExp('.{0,50}(' + re.source + ').{0,70}', 'gi'); while ((m = g.exec(body)) && out.length < n) out.push(m[0]); return out; };
  return {
    title: document.title.slice(0, 60),
    banner: grab(/SAMPLE|ILLUSTRATIVE|DEMO DATA|simulated|paid feed|not connected/, 2),
    trouble: grab(/unavailable|offline|failed|no data|not published|couldn.t load|stale|paused|retired/, 3),
    asof: grab(/as of|updated|snapshot|last run|last updated/, 2),
    ph, nums, leaves: txt.length
  };
})()
