// node _test_congress_alerts.js — parser checks for the congress filing alerts (synthetic text in the
// House PTR -layout shape: owner, asset, type, two dates, amount range split over two lines).
const { parseIndex, parseTrades, fmtMessage } = require('./_congress_alerts.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };

const idx = 'Prefix\tLast\tFirst\tSuffix\tFilingType\tStateDst\tYear\tFilingDate\tDocID\n'
  + 'Hon.\tDoe\tJane\t\tP\tCA45\t2026\t12/14/2026\t20040001\n'
  + '\tRoe\tSam\t\tC\tTX01\t2026\t12/14/2026\t10080000\n'
  + '\tPoe\tAl\tJr.\tP\tNY10\t2026\t12/13/2026\t8221199\n';
const rows = parseIndex(idx);
ok(rows.length === 2, 'only PTR rows (FilingType P) are kept');
ok(rows[0].name === 'Hon. Jane Doe' && rows[0].state === 'CA45' && rows[0].docId === '20040001', 'index row fields');

const text = [
  'ID         Owner Asset                                   Transaction Date          Notification Amount',
  '                                                         Type                      Date',
  '',
  '           SP     Widget Corp. Common Stock (WDGT)       P           12/01/2026 12/10/2026       $15,001 -',
  '                  [ST]                                                                           $50,000',
  '                  F      S      : New',
  '',
  '                  Gadget Inc. - Class A (gdgT)           S (partial) 12/02/2026 12/10/2026       $1,001 - $15,000',
  '                  [ST]',
  '                  F      S      : New',
  '',
  '           JT     Fund Trust NYSEARCA:                   S           12/03/2026 12/10/2026       $100,001 - $250,000',
  '                  FND [OT]',
  '                  F      S      : New',
].join('\n');
const t = parseTrades(text);
ok(t.length === 3, 'three trades read (got ' + t.length + ')');
ok(t[0] && t[0].ticker === 'WDGT' && t[0].type === 'buy' && t[0].owner === 'SP' && t[0].amount === '$15,001 - $50,000', 'buy row with amount split over two lines');
ok(t[1] && t[1].ticker === 'GDGT' && t[1].type === 'partial sell' && t[1].owner === 'self', 'mixed-case ticker and partial sale');
ok(t[2] && t[2].ticker === 'FND' && t[2].owner === 'JT' && t[2].assetType === 'OT', 'exchange-style ticker');
ok(t[0] && t[0].tradeDate === '12/01/2026' && t[0].notified === '12/10/2026', 'trade and notification dates');
ok(parseTrades('').length === 0, 'empty text reads no trades');

const md = fmtMessage([{ name: 'Hon. Jane Doe', state: 'CA45', filed: '12/14/2026', pdf: 'https://example.invalid/x.pdf', trades: t, note: null }]);
ok(/1 new House trade filing\*\*/.test(md) && /buy WDGT \$15,001 - \$50,000 on 12\/01\/2026 \(SP\)/.test(md) && /Check the PDF/.test(md), 'alert message');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
