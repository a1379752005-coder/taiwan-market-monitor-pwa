import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOptionApi,parseStrikeReport,collectStrikes} from '../scripts/taifex-options.mjs';
import {optionDetailPanel} from '../public/options-view.mjs';
const html='<p>臺指選擇權(TXO)(行情簡表) 日期: 2026/12/31</p>'+
  ['買權','賣權'].map((s,i)=>'<table>'+s+' 履約價 未平倉<tr>'+['202701F1','20270104','38600','1','1','1','1','1','1',i?'24':'13'].map(v=>'<td>'+v+'</td>').join('')+'</tr></table>').join('');
test('strike report requires dates, distinct rows and preserves both sides',()=>{
  const r=parseStrikeReport(html);
  assert.equal(r.date,'2026-12-31');assert.equal(r.rows[0].call,13);assert.equal(r.rows[0].put,24);
  assert.throws(()=>parseStrikeReport(html.replace('20270104','bad')));
  assert.throws(()=>parseStrikeReport(html.replace('日期:','日期失效')));
});
test('official option institutions require all six sides',()=>{
  const rows=['自營商','投信','外資及陸資'].flatMap(Item=>['CALL','PUT'].map(CallPut=>({
    Date:'20261231',ContractCode:'臺指選擇權',Item,CallPut,'OpenInterest(Long)':'15','OpenInterest(Short)':'10'})));
  assert.equal(parseOptionApi(rows).data.length,6);
  assert.throws(()=>parseOptionApi(rows.slice(1)));
});
test('display works with missing sources and only observed changes',()=>{
  assert.match(optionDetailPanel(null,null),/尚未取得/);
  const s=parseStrikeReport(html);
  const panel=optionDetailPanel(null,{date:s.date,data:{rows:s.rows,previousDate:null}});
  assert.match(panel,/38,600/);assert.match(panel,/無法確認支撐或壓力/);
});
