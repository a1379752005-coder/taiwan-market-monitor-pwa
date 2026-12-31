import { readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { number, dateISO, mergeRows } from '../public/core.mjs';
import { taipeiToday } from '../public/quality.mjs';

export function parsePcTable(html, today) {
  if (!html.includes('買權未平倉量') || !html.includes('賣權未平倉量')) throw Error('Put/Call 欄位缺漏');
  const rows = [];
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>m[1].replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').trim());
    if (cells.length !== 7 || !/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(cells[0])) continue;
    const [y,m,d] = cells[0].split('/');
    const date = dateISO(y + m.padStart(2,'0') + d.padStart(2,'0'));
    const putOI = number(cells[4]), callOI = number(cells[5]);
    if (!date || date > today || putOI === null || putOI < 0 || !(callOI > 0)) continue;
    rows.push({date, putOI, callOI, pcRatio:100*putOI/callOI});
  }
  if (!rows.length) throw Error('Put/Call 資料尚未公布');
  return rows.sort((a,b)=>a.date.localeCompare(b.date));
}
export async function refreshPc() {
  const file = new URL('../public/data/market.json', import.meta.url);
  const data = JSON.parse(await readFile(file,'utf8'));
  data.errors = (data.errors || []).filter(e=>e.section !== 'putCall');
  try {
    const response = await fetch('https://www.taifex.com.tw/cht/3/pcRatioExcel',{signal:AbortSignal.timeout(25000),cache:'no-store'});
    if (!response.ok) throw Error('HTTP ' + response.status);
    const rows = parsePcTable(await response.text(),taipeiToday()), last = rows.at(-1);
    data.sections ||= {};
    if (!data.sections.putCall || data.sections.putCall.date <= last.date) {
      data.sections.putCall = {date:last.date, data:{putOI:last.putOI,callOI:last.callOI,ratio:last.pcRatio},source:'TAIFEX 臺指選擇權 Put/Call',status:'ok',fetchedAt:new Date().toISOString()};
    }
    data.history = mergeRows(data.history || [], rows);
    console.log('Put/Call refreshed:',last.date);
  } catch (error) {
    data.errors.push({section:'putCall',message:String(error.message || error).slice(0,120)});
    console.warn('Put/Call unavailable; keeping existing data:',error.message);
  }
  const tmp = new URL('../public/data/market.json.tmp', import.meta.url);
  await writeFile(tmp,JSON.stringify(data,null,2));
  await rename(tmp,file);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await refreshPc();
