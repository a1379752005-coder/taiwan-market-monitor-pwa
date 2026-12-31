import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { number, dateISO, mergeRows, medianPE } from '../public/core.mjs';

import { collectFutures, fetchNight } from './taifex-futures.mjs';
import { collectOptions, collectStrikes } from './taifex-options.mjs';
import { usMarket } from './us-markets.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const file=resolve(root,'public/data/market.json');
const tw='https://openapi.twse.com.tw/v1/exchangeReport/';
const tp='https://www.tpex.org.tw/openapi/v1/';
const urls={
  taiex:tw+'FMTQIK', quotes:tw+'STOCK_DAY_ALL', otc:tp+'tpex_index',
  chips:'https://www.twse.com.tw/rwd/zh/fund/BFI82U?response=json',
  valuation:tw+'BWIBBU_d', tpexQuotes:tp+'tpex_mainboard_daily_close_quotes',
  finmind:'https://api.finmindtrade.com/api/v4/data'
};
const taipeiDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dayAgo=n=>new Date(Date.parse(taipeiDate()+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(url) {
  let err;
  for(let i=0;i<3;i++) {
    try {
      const r=await fetch(url,{headers:{Accept:'application/json','User-Agent':'TaiwanMarketPWA/1.0'},signal:AbortSignal.timeout(25000)});
      if(!r.ok) throw Error('HTTP '+r.status);
      return await r.json();
    } catch(e) {err=e; if(i<2) await sleep(1000*(i+1));}
  }
  throw err;
}
function newest(rows,key='Date') {
  if(!Array.isArray(rows)) throw Error('格式錯誤');
  const dates=rows.map(r=>dateISO(r[key])).filter(d=>d&&d<=taipeiDate());
  if(!dates.length) throw Error('沒有有效日期');
  const date=dates.sort().at(-1);
  return [date,rows.filter(r=>dateISO(r[key])===date)];
}
function requireNumber(v) {const n=number(v);if(n===null) throw Error('缺少數值');return n;}
async function fin(dataset,id) {
  const u=new URL(urls.finmind);
  u.search=new URLSearchParams({dataset,start_date:dayAgo(20),end_date:taipeiDate(),...(id?{data_id:id}:{})});
  if(typeof process!=='undefined'&&process.env.FINMIND_TOKEN) u.searchParams.set('token',process.env.FINMIND_TOKEN);
  const j=await get(u);
  if(j.status!==200||!Array.isArray(j.data)||!j.data.length) throw Error('資料暫無或額度不足');
  return [...newest(j.data,'date'),j.data];
}
export function parseIndex(rows) {
  if(!Array.isArray(rows)) throw Error('指數格式錯誤');
  return mergeRows([],rows.map(r=>({date:dateISO(r.Date),taiex:number(r.TAIEX),change:number(r.Change)}))
    .filter(r=>r.date&&r.date<=taipeiDate()&&r.taiex>0));
}
export function parseChips(j) {
  if(j.stat!=='OK'||!Array.isArray(j.data)) throw Error('法人資料尚未公布');
  const data={foreign:null,trust:null,dealer:null};
  let dealer=0, count=0;
  for(const [name,,,diff] of j.data) {
    const n=number(diff);
    if(n===null) continue;
    if(name.includes('外資及陸資')) data.foreign=n;
    else if(name.includes('投信')) data.trust=n;
    else if(name.includes('自營商')&&!name.includes('外資')) {dealer+=n;count++;}
  }
  if(data.foreign===null||data.trust===null||!count) throw Error('法人欄位缺漏');
  data.dealer=dealer;
  return {date:dateISO(j.date),data};
}
export function breadthOf(rows) {
  let up=0,down=0,flat=0;
  for(const r of rows) {
    if(!/^[1-9]\d{3}$/.test(String(r.Code))||!(number(r.ClosingPrice)>0)) continue;
    const n=number(r.Change);
    if(n===null) continue;
    if(n>0) up++; else if(n<0) down++; else flat++;
  }
  if(up+down+flat<100) throw Error('漲跌家數不足');
  return {up,down,flat,percent:100*up/(up+down+flat)};
}
export async function collect() {
  let old={sections:{},history:[],errors:[]};
  try {old=JSON.parse(await readFile(file,'utf8'));} catch {}
  const sections={...old.sections}, errors=[], updates=[], now=new Date().toISOString();
  function save(key,date,data,source,history={}) {
    if(!date||date>taipeiDate()) throw Error('資料日期無效');
    if(sections[key]?.date>date) throw Error('來源日期落後，保留較新資料');
    sections[key]={date,data,source,status:'ok',fetchedAt:now};
    if(Object.keys(history).length) updates.push({date,...history});
  }
  const jobs=[
    ...['vix','us10y','wti'].map(key=>[key,async()=>{
      const s=await usMarket(key,taipeiDate(),old.sections?.[key]);
      save(key,s.date,s.data,s.source);
    }]),
    ['taiex',async()=>{
      const rows=parseIndex(await get(urls.taiex)); if(!rows.length) throw Error('無指數資料');
      updates.push(...rows);
      const l=rows.at(-1);
      save('taiex',l.date,{close:l.taiex,change:l.change},'TWSE FMTQIK');
      if(mergeRows(old.history??[],updates).filter(r=>r.taiex>0).length<60) {
        const [year,month]=taipeiDate().split('-').map(Number);
        for(let back=1;back<=3;back++){
          const d=new Date(Date.UTC(year,month-1-back,1)).toISOString().slice(0,10).replace(/-/g,'');
          await sleep(1500);
          try{
            const j=await get('https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?response=json&date='+d);
            if(j.stat==='OK'&&Array.isArray(j.data)) updates.push(...mergeRows([],j.data.map(r=>({date:dateISO(r[0]),taiex:number(r[4]),change:number(r[5])})).filter(r=>r.date&&r.taiex>0)));
          }catch{}
        }
      }
    }],
    ['quotes',async()=>{
      const [d,rows]=newest(await get(urls.quotes));
      const r=rows.find(x=>x.Code==='2330'); if(!r||!(number(r.ClosingPrice)>0)) throw Error('台積電收盤價缺漏');
      save('tsmc',d,{close:requireNumber(r.ClosingPrice),change:number(r.Change)},'TWSE STOCK_DAY_ALL');
      const b=breadthOf(rows);
      save('breadth',d,b,'TWSE STOCK_DAY_ALL',{breadth:b.percent});
    }],
    ['otc',async()=>{
      const rows=await get(urls.otc);
      const normalized=rows.map(r=>({date:dateISO(r.Date??r['日期']),close:number(r.Close??r.Index??r['收盤指數']??r['收市指數']),change:number(r.Change??r['漲跌'])})).filter(r=>r.date&&r.close>0&&r.date<=taipeiDate()).sort((a,b)=>a.date.localeCompare(b.date));
      if(!normalized.length) throw Error('櫃買指數欄位缺漏');
      const l=normalized.at(-1);save('otc',l.date,{close:l.close,change:l.change},'TPEx tpex_index',{otc:l.close});
      updates.push(...normalized.map(r=>({date:r.date,otc:r.close})));
    }],
    ['chips',async()=>{
      const {date,data}=parseChips(await get(urls.chips));
      save('chips',date,data,'TWSE BFI82U');
    }],
    ['valuation',async()=>{
      const [d,rows]=newest(await get(urls.valuation));
      const pe=medianPE(rows); if(!pe) throw Error('本益比資料不足');
      save('valuation',d,{pe},'TWSE BWIBBU_d 個股本益比中位數',{pe});
    }],
    ['margin',async()=>{
      const [d,rows,all]=await fin('TaiwanStockTotalMarginPurchaseShortSale');
      const r=rows.find(x=>x.name==='MarginPurchase');if(!r) throw Error('融資欄位缺漏');
      const margin=requireNumber(r.TodayBalance);
      save('margin',d,{balance:margin},'FinMind / TWSE',{margin});
      for(const r of all) if(r.name==='MarginPurchase'&&dateISO(r.date)&&number(r.TodayBalance)>0) updates.push({date:dateISO(r.date),margin:number(r.TodayBalance)});
    }],
    ['futures',async()=>{
      const f=await collectFutures(get,fin,taipeiDate());
      save('futures',f.date,f.data,f.source);
      sections.futures.comparison=f.comparison;
      sections.futures.previousDate=f.previousDate;
      sections.futures.previousSource=f.previousSource;
    }],
    ['nightFutures',async()=>{
      const n=await fetchNight(get,taipeiDate());
      save('nightFutures',n.date,n,n.source);
    }],
    ['options',async()=>{
      const o=await collectOptions(get,fin,taipeiDate());
      save('options',o.date,o.data,o.source);
      sections.options.previousDate=o.previousDate;
      sections.options.previousSource=o.previousSource;
      sections.options.comparison=o.comparison;
    }],
    ['optionStrikes',async()=>{
      const s=await collectStrikes(sections.optionStrikes,taipeiDate());
      save('optionStrikes',s.date,s.data,'TAIFEX 公開行情簡表');
    }]
  ];
  // Keep requests modest and isolate failures from other sections.
  for(const [key,job] of jobs) {
    try {await job();} catch(e) {errors.push({section:key,message:String(e.message||e).slice(0,120)});}
    await sleep(350);
  }
  // Merge history only after all sources have been normalized by their own date.
  const history=mergeRows(old.history??[],updates);
  const result={updatedAt:now,sections,history,errors};
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file+'.tmp',JSON.stringify(result,null,2));
  const {rename}=await import('node:fs/promises'); await rename(file+'.tmp',file);
  console.log('Collection completed. Sections:',Object.keys(sections).length,'Errors:',errors.map(e=>e.section).join(',')||'none');
  if(!updates.length&&!Object.values(sections).some(s=>s.fetchedAt===now)) throw Error('所有來源皆無法更新');
  return result;
}
if(typeof process!=='undefined'&&process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  collect().catch(e=>{console.error(e.message);process.exitCode=1;});
}
