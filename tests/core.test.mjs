import test from 'node:test';
import assert from 'node:assert/strict';
import { number,dateISO,mergeRows,quantile,metrics,medianPE } from '../public/core.mjs';
import {parseIndex,parseChips,breadthOf} from '../scripts/collect.mjs';
import {icon} from '../scripts/icons.mjs';
test('number and ROC dates',()=>{
  assert.equal(number('1,234.5'),1234.5);assert.equal(number(''),null);
  assert.equal(dateISO('115/12/30'),'2026-12-30');assert.equal(dateISO('2026-02-30'),null);
});
test('merge by date preserves other fields and sorts',()=>{
  assert.deepEqual(mergeRows([{date:'2026-01-02',taiex:20}], [{date:'2026-01-01',taiex:10},{date:'2026-01-02',pe:12}]),[{date:'2026-01-01',taiex:10},{date:'2026-01-02',taiex:20,pe:12}]);
});
test('risk rules require enough data',()=>{
  assert.ok(metrics([]).every(r=>r.active===null));
  let rows=Array.from({length:60},(_,i)=>({date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),taiex:i===59?80:100,margin:100+i,pe:10+i/10,breadth:20}));
  let m=metrics(rows);assert.equal(m[0].active,true);assert.equal(m[1].active,true);assert.equal(m[2].active,true);assert.equal(m[3].active,false);assert.equal(m[4].active,true);
});
test('index and chips parsing',()=>{
  assert.equal(parseIndex([{Date:'1150102',TAIEX:'20',Change:'-2'}])[0].taiex,20);
  let c=parseChips({stat:'OK',date:'20260102',data:[['自營商(自行買賣)','0','0','2'],['自營商(避險)','0','0','3'],['投信','0','0','-5'],['外資及陸資(不含外資自營商)','0','0','10']]});
  assert.deepEqual(c.data,{foreign:10,trust:-5,dealer:5});
});
test('breadth and PE filters',()=>{
  let a=Array.from({length:100},(_,i)=>({Code:String(1000+i),ClosingPrice:'10',Change:i<30?'1':'-1',PEratio:'12'}));
  assert.equal(breadthOf(a).percent,30);assert.equal(medianPE(a),12);assert.equal(quantile([1,2,3],.5),2);
});
test('PNG icons have correct signature and dimensions',()=>{
  let b=icon(192);assert.equal(b.subarray(1,4).toString(),'PNG');assert.equal(b.readUInt32BE(16),192);
});
