// Private live prices route (worker/src/live-private.js): off without secrets, owner-only, never cached publicly.
(async () => {
  const M = await import('./worker/src/live-private.js');
  let pass = 0, fail = 0;
  const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name); } };
  const req = auth => ({ headers: { get: k => (k === 'Authorization' ? auth : null) } });
  const env = { ALPACA_KEY_ID: 'id', ALPACA_SECRET_KEY: 'sec', PICK_LIVE_KEY: 'owner-key-123' };
  let r = await M.livePrivate(req('Bearer owner-key-123'), {});
  t('off until the secrets are set', r.status === 503 && r.headers['Cache-Control'] === 'private, no-store');
  r = await M.livePrivate(req('Bearer wrong'), env, () => { throw new Error('must not call Alpaca'); });
  t('wrong key: refused, Alpaca not called', r.status === 401);
  r = await M.livePrivate(req(''), env, () => { throw new Error('must not call Alpaca'); });
  t('no key: refused', r.status === 401);
  let seen = null;
  const fake = async (url, opt) => { seen = { url, opt }; return { ok: true, json: async () => ({
    SPY: { latestTrade: { p: 735.12, t: '2026-12-22T17:00:01Z' }, dailyBar: { o: 731, h: 737.5, l: 729.8 } },
    QQQ: { latestTrade: { p: 680.4, t: '2026-12-22T17:00:02Z' }, dailyBar: { o: 678, h: 682, l: 676 } } }) }; };
  r = await M.livePrivate(req('Bearer owner-key-123'), env, fake);
  t('owner gets SPY and QQQ from the IEX feed', r.status === 200 && r.body.quotes.SPY.last === 735.12 && r.body.quotes.SPY.dayHigh === 737.5 && r.body.quotes.QQQ.ts === Date.parse('2026-12-22T17:00:02Z'));
  t('keys go only in Alpaca headers, IEX feed asked', /feed=iex/.test(seen.url) && seen.opt.headers['APCA-API-KEY-ID'] === 'id' && !/sec|owner/.test(seen.url));
  t('response marked private', r.headers['Cache-Control'] === 'private, no-store');
  t('only SPY and QQQ', JSON.stringify(M.LIVE_SYMS) === '["SPY","QQQ"]');
  console.log('live private: ' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
