import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDaily } from '../scripts/tsmc.mjs';

const quotes = Array.from({length:100}, (_,i) => [String(1000+i), '股票', '10', i < 30 ? '+' : '-', '1']);
quotes.push(['2330', '台積電', '2,150.00', '<p style= color:green>-</p>', '25.00']);
const report = {stat:'OK', date:'20261231', tables:[
  {fields:['指數'], data:[['發行量加權股價指數','38,835.27','<p>-</p>','240.64']]},
  {fields:['證券代號','證券名稱','收盤價','漲跌(+/-)','漲跌價差'], data:quotes}
]};
test('dated report aligns index, TSMC and breadth', () => {
  const r = parseDaily(report, '2026-12-31');
  assert.equal(r.date, '2026-12-31');
  assert.equal(r.taiex.change, -240.64);
  assert.equal(r.tsmc.close, 2150);
  assert.equal(r.tsmc.change, -25);
  assert.equal(r.breadth.up, 30);
});
test('unpublished or future reports are rejected', () => {
  assert.throws(() => parseDaily({...report, stat:'no data'}, '2026-12-31'));
  assert.throws(() => parseDaily(report, '2026-12-30'));
});
