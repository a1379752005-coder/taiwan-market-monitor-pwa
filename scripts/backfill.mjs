import {readFile,writeFile,rename} from 'node:fs/promises';
import {number,dateISO,mergeRows,medianPE} from '../public/core.mjs';
const file='public/data/market.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const base='https://www.twse.com.tw/rwd/zh/afterTrading/';
let snapshot=JSON.parse(await readFile(file,'utf8'));
let calls=0;
async function request(endpoint,params){
  if(calls++) await sleep(3500);
  const url=new URL(base+endpoint);url.search=new URLSearchParams({...params,response:'json'});
  const res=await fetch(url,{headers:{Accept:'application/json','User-Agent':'TaiwanMarketMonitor/1.0'},signal:AbortSignal.timeout(18000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  const j=await res.json();if(j.stat!=='OK'||!Array.isArray(j.data))throw Error('資料尚未公布');return j;
}
try{
  let prices=snapshot.history.filter(r=>number(r.taiex)>0);
  if(prices.length<60&&prices.length){
    const first=prices[0].date, [y,m]=first.split('-').map(Number);
    for(let i=1;i<=3;i++){
      let d=new Date(Date.UTC(y,m-i,0));while(d.getUTCDay()===0||d.getUTCDay()===6)d.setUTCDate(d.getUTCDate()-1);
      const day=d.toISOString().slice(0,10).replace(/-/g,'');
      const j=await request('FMTQIK',{date:day});
      const rows=j.data.map(r=>({date:dateISO(r[0]),taiex:number(r[4]),change:number(r[5])})).filter(r=>r.date&&r.taiex>0&&r.date<first);
      snapshot.history=mergeRows(snapshot.history,rows);
    }
  }
  prices=snapshot.history.filter(r=>number(r.taiex)>0);
  const missing=prices.filter(r=>!(number(r.pe)>0)).reverse();
  let count=snapshot.history.filter(r=>number(r.taiex)>0&&number(r.pe)>0).length;
  for(const row of missing){
    if(count>=25)break;
    const j=await request('BWIBBU_d',{date:row.date.replace(/-/g,''),selectType:'ALL'});
    if(j.date&&dateISO(j.date)!==row.date)continue;
    const fields=j.fields||[],ci=fields.findIndex(x=>String(x).includes('證券代號')),pi=fields.findIndex(x=>String(x).includes('本益比'));
    if(ci<0||pi<0)throw Error('估值欄位缺漏');
    const pe=medianPE(j.data.map(r=>({Code:r[ci],PEratio:r[pi]})));
    if(!pe)continue;
    snapshot.history=mergeRows(snapshot.history,[{date:row.date,pe}]);count++;
    if(!snapshot.sections.valuation||snapshot.sections.valuation.date<row.date){
      snapshot.sections.valuation={date:row.date,data:{pe},source:'TWSE BWIBBU_d 個股本益比中位數',status:'ok',fetchedAt:new Date().toISOString()};
    }
  }
  console.log('Historical valuation observations:',count);
}catch(e){console.warn('Historical backfill stopped:',e.message);}
await writeFile(file+'.tmp',JSON.stringify(snapshot,null,2));await rename(file+'.tmp',file);
