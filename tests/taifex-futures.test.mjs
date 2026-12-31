import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOfficial,parseFinMind,parseDatedReport,compareFutures,collectFutures,parseNight,parseNightReport,smallTraderProxy} from '../scripts/taifex-futures.mjs';
const names=['自營商','投信','外資'];
const date='2026-12-30';
const official=names.map((name,i)=>({Date:'20261230',ContractCode:'臺股期貨',Item:name==='外資'?'外資及陸資':name,
  'TradingVolume(Long)':String(10+i),'TradingVolume(Short)':'8','OpenInterest(Long)':String(20+i),
  'OpenInterest(Short)':'10','OpenInterest(Net)':String(10+i),
  'ContractValueofOpenInterest(Long)(Thousands)':String(20+i),
  'ContractValueofOpenInterest(Short)(Thousands)':'10','ContractValueofOpenInterest(Net)(Thousands)':String(10+i)}));
const fin=names.map((name,i)=>({date,futures_id:'TX',institutional_investors:name,long_deal_volume:10+i,
  short_deal_volume:8,long_open_interest_balance_volume:20+i,short_open_interest_balance_volume:10,
  long_open_interest_balance_amount:20+i,short_open_interest_balance_amount:10}));
test('official and FinMind use the same dates, names and lots',()=>{
  assert.equal(compareFutures(parseOfficial(official),parseFinMind(fin,date)).same,true);
  assert.equal(compareFutures(parseOfficial(official),parseFinMind(fin.map(r=>({...r,date:'2026-12-29'})),'2026-12-29')).same,false);
  assert.throws(()=>parseOfficial(official.slice(1)));
  assert.throws(()=>parseOfficial(official.map(r=>({...r,'OpenInterest(Long)':'-'}))));
});
test('dated report rejects wrong dates and extracts long/short/net',()=>{
  const html='<span>日期2026/12/30</span><table>交易口數與契約金額 未平倉餘額 臺股期貨'+names.map((n,i)=>
    '<tr>'+[n,10+i,0,8,0,2+i,0,20+i,20+i,10,10,10+i,10+i].map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table>';
  assert.equal(compareFutures(parseDatedReport(html,date),parseFinMind(fin,date)).same,true);
  assert.throws(()=>parseDatedReport(html,'2026-12-29'));
});
test('mismatch and unavailable official source retain FinMind',async()=>{
  const changed=fin.map((r,i)=>i? r:{...r,long_open_interest_balance_volume:99});
  const f=await collectFutures(async()=>official,async()=>[date,changed,changed],date);
  assert.equal(f.source,'FinMind / TAIFEX');
  assert.equal(f.comparison.same,false);
  const g=await collectFutures(async()=>{throw Error('offline')},async()=>[date,fin,fin],date);
  assert.equal(g.source,'FinMind / TAIFEX');
});
test('night uses last trade and volume, not settlement or weekly contracts',()=>{
  const row={Date:'20261230',Contract:'TX','ContractMonth(Week)':'202701',TradingSession:'盤後',
    Open:'100',High:'110',Low:'90',Last:'105',Volume:'12',SettlementPrice:'NULL'};
  assert.equal(parseNight([row,{...row,'ContractMonth(Week)':'202701W1'}]).last,105);
  assert.throws(()=>parseNight([{...row,Volume:'0'}]));
});
test('dated night report rejects other dates and reads the single contract table',()=>{
  const html='<p>日期： 2026/12/30</p><table>未沖銷契約量 成交量 TX<tr>'+['TX','202701','100','110','90','105','▼-5','▼-1.2%','12'].map(v=>'<td>'+v+'</td>').join('')+'</tr></table>';
  assert.equal(parseNightReport(html,'2026-12-30').changePct,-1.2);
  assert.throws(()=>parseNightReport(html,'2026-12-31'));
});
test('small contract residual is a proxy and requires matching dates',()=>{
  const inst=official.map(r=>({...r,ContractCode:'小型臺指期貨'}));
  const day=[{Date:'20261230',Contract:'MTX',TradingSession:'一般','ContractMonth(Week)':'202701',OpenInterest:'100'}];
  const p=smallTraderProxy(inst,day);
  assert.equal(p.residualLong,37); assert.equal(p.residualShort,70);
  assert.throws(()=>smallTraderProxy(inst,[{...day[0],Date:'20261229'}]));
});
