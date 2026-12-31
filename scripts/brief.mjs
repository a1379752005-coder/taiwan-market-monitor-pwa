import { readFile, writeFile } from 'node:fs/promises';
import { assess, freshness, taipeiToday } from '../public/quality.mjs';

const root = new URL('../public/', import.meta.url);
const data = JSON.parse(await readFile(new URL('data/market.json', root), 'utf8'));
const today = taipeiToday();
const sources = Object.fromEntries(Object.entries(data.sections || {}).map(([key, s]) =>
  [key, {date: s.date, source: s.source, status: s.status, freshness: freshness(s.date, today), data: s.data}]));
const risks = assess(data.history || [], data.sections || {}, today);
const brief = {schemaVersion: 1, generatedFor: today, updatedAt: data.updatedAt,
  note: '公開盤後快照。估值為上市個股本益比中位數代理值。各來源日期可能不同。',
  sources, risks, errors: data.errors || []};
const lines = ['台股觀測站｜公開資料摘要', '資料收集時間：' + (data.updatedAt || '未知'), '摘要日期：' + today, brief.note, '', '各來源'];
for (const [key, s] of Object.entries(sources)) lines.push(key + '｜' + s.date + '｜' + s.freshness + '｜' + s.source + '｜' + JSON.stringify(s.data));
lines.push('', '風險觀察');
for (const r of risks) lines.push(r.name + '｜' + (r.active === null ? '資料不足或日期不符' : r.active ? '已觸發' : '未觸發') + '｜數值 ' + (r.value ?? '—') + ' ' + r.unit + '｜樣本 ' + r.samples + '/' + r.required + '｜' + (r.date || '無日期') + '｜' + r.reason);
lines.push('', '收集異常：' + JSON.stringify(brief.errors));
await writeFile(new URL('data/brief.json', root), JSON.stringify(brief, null, 2) + '\n');
await writeFile(new URL('brief.txt', root), lines.join('\n') + '\n');
