import { readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dateISO, number, mergeRows } from '../public/core.mjs';
import { taipeiToday } from '../public/quality.mjs';
import { breadthOf } from './collect.mjs';

// The dated daily report supplies the index and all listed quotes together.
export function parseDaily(j, today) {
  const date = dateISO(j?.date);
  if (j?.stat !== 'OK' || !date || date > today || !Array.isArray(j.tables)) throw Error('每日收盤資料尚未公布');
  const indexTable = j.tables.find(t => t.fields?.[0] === '指數' && t.data?.some(r => r[0] === '發行量加權股價指數'));
  const quoteTable = j.tables.find(t => t.fields?.[0] === '證券代號' && t.fields?.includes('收盤價'));
  if (!indexTable || !quoteTable) throw Error('每日收盤欄位缺漏');
  const idx = indexTable.data.find(r => r[0] === '發行量加權股價指數');
  const fields = quoteTable.fields;
  const col = name => fields.indexOf(name);
  const ci = col('收盤價'), si = col('漲跌(+/-)'), di = col('漲跌價差');
  if (ci < 0 || si < 0 || di < 0) throw Error('行情欄位缺漏');
  const signed = (sign, value) => {
    const n = number(value);
    if (n === null) return null;
    const s = String(sign);
    return s.includes('-') ? -Math.abs(n) : s.includes('+') ? Math.abs(n) : n === 0 ? 0 : null;
  };
  const quotes = quoteTable.data.map(r => ({Code:r[0], ClosingPrice:number(r[ci]), Change:signed(r[si], r[di])}));
  const tsmcRow = quotes.find(r => r.Code === '2330');
  const taiex = number(idx[1]), change = signed(idx[2], idx[3]);
  if (!(taiex > 0) || !(tsmcRow?.ClosingPrice > 0)) throw Error('指數或台積電收盤價缺漏');
  return {date, taiex:{close:taiex, change}, tsmc:{close:tsmcRow.ClosingPrice, change:tsmcRow.Change}, breadth:breadthOf(quotes)};
}

export async function refreshDaily() {
  const file = new URL('../public/data/market.json', import.meta.url);
  const data = JSON.parse(await readFile(file, 'utf8'));
  const today = taipeiToday();
  const url = 'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=' + today.replaceAll('-', '') + '&type=ALLBUT0999&response=json';
  data.errors = (data.errors || []).filter(e => e.section !== 'daily_close');
  try {
    const response = await fetch(url, {signal:AbortSignal.timeout(25000), cache:'no-store'});
    if (!response.ok) throw Error('HTTP ' + response.status);
    const daily = parseDaily(await response.json(), today);
    const now = new Date().toISOString();
    data.sections ||= {};
    for (const key of ['taiex', 'tsmc', 'breadth']) {
      if (data.sections[key]?.date > daily.date) continue;
      data.sections[key] = {date:daily.date, data:daily[key], source:'TWSE MI_INDEX 每日收盤', status:'ok', fetchedAt:now};
    }
    const row = {date:daily.date, taiex:daily.taiex.close, change:daily.taiex.change, breadth:daily.breadth.percent};
    data.history = mergeRows(data.history || [], [row]);
    data.errors = data.errors.filter(e => !(daily.date === today && ['taiex','quotes'].includes(e.section)));
    console.log('Daily close refreshed:', daily.date);
  } catch (error) {
    data.errors.push({section:'daily_close', message:String(error.message || error).slice(0,120)});
    console.warn('Daily close unavailable; keeping existing data:', error.message);
  }
  const tmp = new URL('../public/data/market.json.tmp', import.meta.url);
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await refreshDaily();
