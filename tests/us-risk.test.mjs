import test from 'node:test';
import assert from 'node:assert/strict';
import {parseVix,parseTreasury,parseFredOil} from '../scripts/us-markets.mjs';
import {assessRisk} from '../public/risk-monitor.mjs';
test('US data parsers reject missing data and preserve dates',()=>{
  assert.equal(parseVix('DATE,OPEN,HIGH,LOW,CLOSE\n12/30/2026,1,2,1,16','2026-12-31').data.value,16);
  assert.equal(parseTreasury('<entry><d:NEW_DATE>2026-12-30T00:00:00</d:NEW_DATE><d:BC_10YEAR>4.25</d:BC_10YEAR></entry>','2026-12-31').data.value,4.25);
  assert.equal(parseFredOil('observation_date,DCOILWTICO\n2026-12-29,80.9\n2026-12-30,.','2026-12-31').date,'2026-12-29');
  assert.throws(()=>parseVix('bad','2026-12-31'));
});
test('risk rules require fresh dated observations and label proxy',()=>{
  const dates=Array.from({length:65},(_,i)=>new Date(Date.UTC(2026,9,28+i)).toISOString().slice(0,10));
  const date=dates.at(-1),history=dates.map((d,i)=>({date:d,taiex:100+i,pe:i===64?140:100,margin:i===64?110:100}));
  const macro=values=>({date,data:{history:dates.slice(-6).map((d,i)=>({date:d,value:values(i)}))}});
  const sections={taiex:{date},valuation:{date},margin:{date},vix:macro(i=>i===5?125:100),us10y:macro(i=>i===5?4.3:4)};
  const r=assessRisk(history,sections,date);
  assert.deepEqual(r.map(x=>x.level),['red','red','red','red','red']);
  assert.equal(assessRisk(history,sections,'2027-02-01')[3].level,'unknown');
  assert.equal(assessRisk(history,{...sections,vix:null},date)[3].active,null);
});
