/* Phone alerts for the Daily Chart Pick (12/22). OFF until the owner adds the PICK_ALERT_TOPIC secret.
   Each minute while the market is open, the Worker reads the owner's real-time SPY and QQQ prices (Alpaca, IEX feed,
   the same keys as /brain/live-private), works out the open paper pick's HOLD / SELL NOW / SELL TODAY with the Pick
   page's own code (pickshared.js, built from js/pick-plan.js), and sends a push to his phone through ntfy.sh when the
   signal changes. One alert per change, never a repeat each minute.
   - The alert text holds the signal, the paper pick and its stop and target, never Alpaca's live price, because that
     data is licensed to the owner alone (see liveprivate.js).
   - A stale or missing price never produces a sell: the page's own rule turns it into CAN'T TELL, and that is sent once
     a day per pick.
   - The last state is kept in KV and written only when an alert is sent (a few writes a day, well inside the free plan).
   - The ntfy topic name is the only thing that lets someone read the alerts, so it lives in a secret, never in code.
   Paper practice only: nothing here places a trade. */
import { PickPlan } from './pickshared.js';
import { fromSnapshots, LIVE_SYMS } from './liveprivate.js';

export const ALERT_KEY = 'pick_alert_state_v1';
export const SITE = 'https://options.bpleone.com';
const PICK_URL = SITE + '/ta-pick.html';

function n2(x) { return x == null || !isFinite(x) ? '-' : Number(x).toFixed(2); }
function eq(a, b) {
  a = String(a || ''); b = String(b || '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

// Alpaca quotes -> the "live" object the Pick page builds in PickPlan.fetchLive (private feed part), today's only.
export function liveFrom(q, nowMs) {
  const today = PickPlan.et(nowMs).date, L = {};
  if (q && q.last > 0 && q.ts && PickPlan.et(q.ts).date === today) {
    L.last = q.last; L.lastTs = q.ts; L.realtime = true;
    if (q.dayHigh > 0) L.high = q.dayHigh;
    if (q.dayLow > 0) L.low = q.dayLow;
    if (q.open > 0) L.open = q.open;
  }
  return L;
}

// What to send for one name, given the state last alerted and the page's status now. Returns null for no alert.
// A key identifies the pick (its signal day) and the state, so the same signal is never sent twice.
export function decide(sym, prev, plan, today) {
  const s = plan && plan.status, t = plan && plan.trade;
  if (!s || s.state === 'closed' || !t) return null;
  const key = t.signalDay + '|' + s.state + (s.state === 'unknown' ? '|' + today : '');
  if (prev && prev.key === key) return null;
  const pick = sym + ' paper ' + t.side;
  const lv = t.stop != null ? 'Stop ' + n2(t.stop) + ', target ' + n2(t.target) + '.' : '';
  const tail = ' Paper practice only; the site places no trades.';
  let msg = null;
  if (s.state === 'sell_stop') msg = { title: 'SELL NOW: ' + pick + ' hit its stop', body: sym + ' reached the stop, ' + n2(t.stop) + '. The rule sells at a loss here.' + tail, priority: 'urgent', tags: 'rotating_light' };
  else if (s.state === 'sell_target') msg = { title: 'SELL NOW: ' + pick + ' hit its target', body: sym + ' reached the target, ' + n2(t.target) + '. The rule takes the win here.' + tail, priority: 'urgent', tags: 'moneybag' };
  else if (s.state === 'sell_today') msg = { title: 'SELL TODAY: ' + pick + ', last day', body: 'Today is the last day for this pick. If neither level is hit, the rule sells before the close. ' + lv + tail, priority: 'high', tags: 'hourglass' };
  else if (s.state === 'hold') {
    // Only when the pick goes live (first alert for it) or, once a day, when the feed comes back after a can't-tell notice.
    const same = prev && prev.pick === t.signalDay;
    if (same && (!/\|unknown/.test(prev.key) || prev.back === today)) return { key, quiet: true };
    msg = { title: (prev && prev.pick === t.signalDay ? 'Live check back: ' : 'Paper pick in: ') + pick + ', HOLD', body: 'Neither level is hit. ' + lv + ' Last day to be out: ' + t.lastDay + '. You get an alert here if that changes.' + tail, priority: 'default', tags: 'eyes' };
  } else if (s.state === 'unknown') {
    if (prev && prev.pick === t.signalDay && prev.unk === today) return { key, quiet: true };   // one can't-tell a day
    msg = { title: "CAN'T TELL: " + pick + ', live feed not updating', body: 'Your real-time price is stale or missing, so no hold or sell is sent from it. Check ' + sym + ' on your broker against the levels. ' + lv + tail, priority: 'high', tags: 'warning' };
  }
  if (!msg) return null;
  msg.click = PICK_URL;
  const out = { key, msg };
  if (s.state === 'unknown') out.unk = today;
  if (s.state === 'hold' && prev && prev.pick === t.signalDay) out.back = today;
  return out;
}

export async function sendNtfy(topic, msg, fetcher) {
  // ntfy.sh: POST the body to https://ntfy.sh/<topic>; Title, Priority, Tags and Click as headers (ASCII only here).
  const r = await (fetcher || fetch)('https://ntfy.sh/' + encodeURIComponent(topic), {
    method: 'POST', body: msg.body,
    headers: { Title: msg.title.replace(/[^\x20-\x7e]/g, ''), Priority: msg.priority || 'default', Tags: msg.tags || '', Click: msg.click || PICK_URL }
  });
  return r.ok;
}

async function getJson(url, fetcher) {
  try { const r = await (fetcher || fetch)(url, { cf: { cacheTtl: 120 } }); return r.ok ? await r.json() : null; } catch (e) { return null; }
}
export async function alpacaQuotes(env, fetcher) {
  try {
    const r = await (fetcher || fetch)('https://data.alpaca.markets/v2/stocks/snapshots?symbols=' + LIVE_SYMS.join(',') + '&feed=iex', {
      headers: { 'APCA-API-KEY-ID': env.ALPACA_KEY_ID, 'APCA-API-SECRET-KEY': env.ALPACA_SECRET_KEY, Accept: 'application/json' }
    });
    return r.ok ? fromSnapshots(await r.json()) : null;
  } catch (e) { return null; }
}

// The minute check. deps lets tests pass a fake fetch and a fake KV.
export async function maybePickAlerts(env, nowMs, deps) {
  deps = deps || {};
  try {
    if (!env.PICK_ALERT_TOPIC || !env.ALPACA_KEY_ID || !env.ALPACA_SECRET_KEY) return { skipped: 'not set up' };
    const ph = PickPlan.phase(nowMs);
    if (ph.phase !== 'open') return { skipped: 'market not open' };
    const fetcher = deps.fetch || fetch, kv = deps.kv || env.BRAIN_KV;
    const [st, tr] = await Promise.all([getJson(SITE + '/data/snap/ta-pick.json', fetcher), getJson(SITE + '/data/snap/ta-tracker.json', fetcher)]);
    if (!st || !st.picks) return { skipped: 'no pick file' };
    const syms = LIVE_SYMS.filter(s => st.picks.some(p => p.sym === s && p.status === 'open'));
    if (!syms.length) return { skipped: 'no open pick' };
    const q = (await alpacaQuotes(env, fetcher)) || {};
    let state = {};
    try { state = JSON.parse((await kv.get(ALERT_KEY)) || '{}') || {}; } catch (e) { state = {}; }
    const sent = [];
    let dirty = false;
    for (const sym of syms) {
      const bars = tr && tr.names && tr.names[sym] ? tr.names[sym].bars : [];
      const plan = PickPlan.plan(st, sym, bars, liveFrom(q[sym], nowMs), nowMs);
      const d = decide(sym, state[sym], plan, ph.today);
      if (!d) continue;
      const keep = state[sym] && state[sym].pick === plan.trade.signalDay ? state[sym] : {};
      if (d.quiet) { state[sym] = Object.assign({}, keep, { key: d.key, pick: plan.trade.signalDay }); dirty = true; continue; }
      const ok = await sendNtfy(env.PICK_ALERT_TOPIC, d.msg, fetcher);
      if (!ok) { console.log('pick alert: ntfy did not accept the message for ' + sym + '; trying again next minute'); continue; }
      state[sym] = Object.assign({}, keep, { key: d.key, pick: plan.trade.signalDay, at: nowMs }, d.unk ? { unk: d.unk } : {}, d.back ? { back: d.back } : {});
      dirty = true; sent.push(d.msg.title);
    }
    if (dirty) await kv.put(ALERT_KEY, JSON.stringify(state));
    return { sent };
  } catch (e) {
    console.log('pick alert: error ' + (e && e.message));
    return { error: e && e.message };
  }
}

// POST /brain/pick-alert-test with the owner's access key: sends one test push so he can check his phone tonight.
export async function pickAlertTest(request, env, fetcher) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
  if (!env.PICK_LIVE_KEY) return { status: 503, headers, body: { ok: false, why: 'not set up: PICK_LIVE_KEY is missing' } };
  if (!eq(request.headers.get('Authorization') || '', 'Bearer ' + env.PICK_LIVE_KEY)) return { status: 401, headers, body: { ok: false, why: 'private: wrong or missing access key' } };
  if (request.method !== 'POST') return { status: 405, headers, body: { ok: false, why: 'send a POST' } };
  if (!env.PICK_ALERT_TOPIC) return { status: 503, headers, body: { ok: false, why: 'phone alerts are off: the PICK_ALERT_TOPIC secret is not set yet' } };
  const ok = await sendNtfy(env.PICK_ALERT_TOPIC, { title: 'Test alert from your options site', body: 'Phone alerts for the paper pick are set up. From 9:30 AM ET you get a push here when the signal changes. Paper practice only.', priority: 'default', tags: 'white_check_mark', click: PICK_URL }, fetcher);
  return ok ? { status: 200, headers, body: { ok: true, sent: true } } : { status: 502, headers, body: { ok: false, why: 'ntfy.sh did not accept the message' } };
}
