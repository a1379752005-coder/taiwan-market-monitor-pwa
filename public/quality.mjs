import { metrics, number } from './core.mjs';

export function taipeiToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const get = type => parts.find(p => p.type === type).value;
  return [get('year'), get('month'), get('day')].join('-');
}

export function ageDays(date, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{4}-\d{2}-\d{2}$/.test(today || '')) return null;
  const diff = (Date.parse(today + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 86400000;
  return Number.isFinite(diff) ? diff : null;
}

export function freshness(date, today = taipeiToday()) {
  const age = ageDays(date, today);
  return age === null || age < 0 ? 'unknown' : age > 7 ? 'stale' : 'recent';
}

export function assess(rows = [], sections = {}, today = taipeiToday()) {
  const anchor = sections.taiex?.date || null;
  const history = rows.filter(r => r.date && anchor && r.date <= anchor).sort((a,b) => a.date.localeCompare(b.date));
  if (anchor && history.at(-1)?.date !== anchor) history.push({date: anchor});
  const counts = [
    history.filter(r => number(r.taiex) > 0).length,
    history.filter(r => number(r.taiex) > 0).length,
    number(history.at(-1)?.breadth) !== null ? 1 : 0,
    history.filter(r => number(r.margin) > 0).length,
    history.filter(r => number(r.pe) > 0).length
  ];
  const required = [60, 20, 1, 6, 20];
  const sources = ['taiex', 'taiex', 'breadth', 'margin', 'valuation'];
  return metrics(history).map((metric, i) => {
    const date = sections[sources[i]]?.date || null;
    let reason = '';
    if (!anchor || freshness(anchor, today) !== 'recent') reason = '指數日期過舊或未取得';
    else if (!date || date !== anchor) reason = '來源日期與指數不同';
    else if (counts[i] < required[i]) reason = '歷史樣本不足';
    else if (metric.active === null) reason = '當日數值尚未取得';
    return { ...metric, ...(reason ? {value: null, active: null} : {}),
      date, samples: counts[i], required: required[i], reason };
  });
}
