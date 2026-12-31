import test from 'node:test';
import assert from 'node:assert/strict';
import { optionStats, optionPanel } from '../public/options-view.mjs';
import { parsePcTable } from '../scripts/put-call.mjs';

const rows = ['自營商','投信','外資'].flatMap(name=>[
  {name,type:'買權',long:30,short:10},{name,type:'賣權',long:20,short:5}
]);
test('directional positions and percentages use the four legs',()=>{
  const s = optionStats(rows);
  assert.equal(s.groups[0].bull,35);
  assert.equal(s.groups[0].bear,30);
  assert.equal(s.groups[0].net,5);
  assert.equal(s.net,15);
  assert.equal(s.bullPct,100*105/195);
  assert.equal(optionStats(rows.slice(1)),null);
  assert.match(optionPanel({date:'2026-12-31',data:rows},null),/法人多空百分比/);
});
test('parse official dated put call open interest',()=>{
  const html = '<table><tr><th>賣權未平倉量</th><th>買權未平倉量</th></tr><tr>'+['2026/12/31','94,208','93,048','101.25','47,788','88,293','54.12'].map(x=>'<td>'+x+'</td>').join('')+'</tr></table>';
  const [r] = parsePcTable(html,'2026-12-31');
  assert.equal(r.date,'2026-12-31');
  assert.equal(r.putOI,47788);
  assert.ok(Math.abs(r.pcRatio-54.12)<0.01);
  assert.throws(()=>parsePcTable(html,'2026-12-30'));
});
