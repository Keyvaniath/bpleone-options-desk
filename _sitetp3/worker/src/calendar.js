// calendar.js — NYSE full-day closures (worker pass-335, 11/29/26). Pure; tested by _test_calendar.js.
//
// Why: the minute tick's market gate was "weekday, 8 AM-5 PM ET". It did not know exchange holidays, so on a closed
// day it kept going on the last session's quotes: it pushed a day-bar for the closed day (a copy of the prior
// session's OHLC: Thu 11/26/2026 = Wed 11/25 for every name), logged a full day of calls at the prior close (75 on
// 6/19, 75 on 7/3, 75 on 9/7, 82 on 11/26/2026) and graded week-old calls on the stale quote. Found 11/29/2026.
//
// The rules are NYSE Rule 7.2 as published for 2025-2028: New Year's Day (Sunday -> Monday; Saturday -> not made up),
// Martin Luther King Jr. Day (3rd Monday of January), Washington's Birthday (3rd Monday of February), Good Friday,
// Memorial Day (last Monday of May), Juneteenth (from 2022), Independence Day, Labor Day (1st Monday of September),
// Thanksgiving (4th Thursday of November), Christmas. A fixed-date holiday on a Saturday closes the Friday before and
// one on a Sunday closes the Monday after. One-off closures (national days of mourning, weather) are listed by date.
// Checked against NYSE's published 2026 and 2027 calendars (ICE press release, 2025).

// Unscheduled full-day closures, YYYYMMDD -> reason. Add a date here the day one is announced.
export const NYSE_SPECIAL_CLOSURES = {
  20181205: 'National Day of Mourning (President George H. W. Bush)',
  20250109: 'National Day of Mourning (President Jimmy Carter)'
};

const key = (y, m, d) => y * 10000 + m * 100 + d;
const dowOf = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();   // 0 Sun .. 6 Sat

// The n-th given weekday of a month (n = -1: the last one).
function nthWeekday(y, m, weekday, n) {
  if (n > 0) {
    const first = dowOf(y, m, 1);
    return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return last - ((dowOf(y, m, last) - weekday + 7) % 7);
}

// Easter Sunday (Gregorian; anonymous / Meeus-Jones-Butcher algorithm) -> [month, day].
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

// Observed date of a fixed-date holiday: Saturday -> Friday before, Sunday -> Monday after.
function observed(y, m, d) {
  const w = dowOf(y, m, d);
  const t = Date.UTC(y, m - 1, d) + (w === 6 ? -1 : w === 0 ? 1 : 0) * 86400000;
  const o = new Date(t);
  return key(o.getUTCFullYear(), o.getUTCMonth() + 1, o.getUTCDate());
}

const cache = new Map();
// { YYYYMMDD: name } of the scheduled full-day closures in calendar year y.
export function nyseHolidays(y) {
  if (cache.has(y)) return cache.get(y);
  const out = {};
  // New Year's Day: a Saturday New Year is not made up on the Friday before (NYSE Rule 7.2).
  if (dowOf(y, 1, 1) !== 6) out[observed(y, 1, 1)] = "New Year's Day";
  out[key(y, 1, nthWeekday(y, 1, 1, 3))] = 'Martin Luther King Jr. Day';
  out[key(y, 2, nthWeekday(y, 2, 1, 3))] = "Washington's Birthday";
  const [em, ed] = easter(y);
  const gf = new Date(Date.UTC(y, em - 1, ed) - 2 * 86400000);
  out[key(y, gf.getUTCMonth() + 1, gf.getUTCDate())] = 'Good Friday';
  out[key(y, 5, nthWeekday(y, 5, 1, -1))] = 'Memorial Day';
  if (y >= 2022) out[observed(y, 6, 19)] = 'Juneteenth';
  out[observed(y, 7, 4)] = 'Independence Day';
  out[key(y, 9, nthWeekday(y, 9, 1, 1))] = 'Labor Day';
  out[key(y, 11, nthWeekday(y, 11, 4, 4))] = 'Thanksgiving Day';
  out[observed(y, 12, 25)] = 'Christmas Day';
  cache.set(y, out);
  return out;
}

// The reason the NYSE is closed on a weekday dayKey (YYYYMMDD), or null if it trades. Weekends return 'Weekend'.
export function nyseClosedReason(dayKey) {
  const k = Number(dayKey);
  if (!(k > 19000101)) return null;
  const y = Math.floor(k / 10000), m = Math.floor(k / 100) % 100, d = k % 100;
  const w = dowOf(y, m, d);
  if (w === 0 || w === 6) return 'Weekend';
  if (NYSE_SPECIAL_CLOSURES[k]) return NYSE_SPECIAL_CLOSURES[k];
  return nyseHolidays(y)[k] || null;
}

export function isNyseTradingDay(dayKey) {
  const k = Number(dayKey);
  return k > 19000101 && nyseClosedReason(k) === null;
}

// A weekday on which the exchange was closed (a holiday or a one-off closure), for flagging calls made on one.
export function isNyseHolidayWeekday(dayKey) {
  const r = nyseClosedReason(dayKey);
  return r !== null && r !== 'Weekend';
}
