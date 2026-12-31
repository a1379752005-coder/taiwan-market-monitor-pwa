const API='https://openapi.taifex.com.tw/v1/MarketDataOfMajorInstitutionalTradersDetailsOfCallsAndPutsBytheDate';
const INSTITUTIONS='https://www.taifex.com.tw/cht/3/callsAndPutsDateExcel';
const STRIKES='https://www.taifex.com.tw/cht/3/optDailyMarketSummaryExcel';
const names=['自營商','投信','外資'];
const num=v=>v!=null && /^-?\d+$/.test(String(v).replaceAll(',','').trim()) ? Number(String(v).replaceAll(',','').trim()) : null;
const date=v=>{const s=String(v??'').replaceAll('/','').replaceAll('-','');if(!/^\d{8}$/.test(s))return null;const d=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6);return !Number.isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d?d:null};
const rows=t=>[...t.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)].map(r=>[...r[0].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(c=>c[1].replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').trim()));
const tables=h=>[...h.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].map(m=>m[0]);
function validate(d,items) {
  if(!d || items.length!==6 || names.some(n=>['買權','賣權'].some(t=>items.filter(r=>r.name===n&&r.type===t).length!==1)) ||
    items.some(r=>!Number.isSafeInteger(r.long)||!Number.isSafeInteger(r.short)||r.long<0||r.short<0)) throw Error('選擇權法人欄位缺漏');
  return {date:d,data:items};
}
export function parseOptionApi(raw) {
  const selected=raw.filter(r=>r.ContractCode==='臺指選擇權');
  const dates=[...new Set(selected.map(r=>date(r.Date)))];
  if(dates.length!==1) throw Error('選擇權法人日期不一致');
  return validate(dates[0],selected.map(r=>({name:r.Item==='外資及陸資'?'外資':r.Item,
    type:({CALL:'買權',PUT:'賣權'})[r.CallPut],long:num(r['OpenInterest(Long)']),short:num(r['OpenInterest(Short)'])})));
}
export function parseOptionReport(html) {
  const match=html.match(/日期\s*:?\s*(\d{4}\/\d{2}\/\d{2})/);
  const table=tables(html).find(t=>t.includes('臺指選擇權')&&t.includes('未平倉餘額')&&t.includes('交易口數與契約金額'));
  if(!match||!table)throw Error('選擇權法人報表缺漏');
  let type=null,items=[];
  for(const cells of rows(table)){
    if(cells.some(c=>c.endsWith('選擇權')&&c!=='臺指選擇權'))break;
    if(cells.includes('買權'))type='買權';if(cells.includes('賣權'))type='賣權';
    const i=cells.findIndex(c=>names.includes(c));
    if(i>=0&&cells.length-i===13)items.push({name:cells[i],type,long:num(cells[i+7]),short:num(cells[i+9])});
    if(items.length===6)break;
  }
  return validate(date(match[1]),items);
}
export function parseStrikeReport(html) {
  const match=html.match(/臺指選擇權\(TXO\)\(行情簡表\)[\s\S]{0,500}?日期\s*:\s*(\d{4}\/\d{2}\/\d{2})/);
  const d=date(match?.[1]);if(!d)throw Error('履約價報表日期缺漏');
  const ts=tables(html).filter(t=>t.includes('履約價')&&t.includes('未平倉'));
  if(ts.length!==2 || !ts[0].includes('買權') || !ts[1].includes('賣權'))throw Error('履約價報表欄位缺漏');
  const map=new Map();
  for(const [i,t] of ts.entries())for(const c of rows(t)){
    if(c.length!==10||!/^\d{6}(?:[WF]\d+)?$/.test(c[0]))continue;
    const expiry=date(c[1]),strike=num(c[2]),oi=num(c[9]);
    if(!expiry||strike===null||strike<=0||oi===null||oi<0)throw Error('履約價數值無效');
    const key=c[0]+':'+strike;
    const r=map.get(key)??{series:c[0],expiry,strike,call:null,put:null};
    const side=i===0?'call':'put';if(r[side]!==null)throw Error('履約價重複');
    r[side]=oi;map.set(key,r);
  }
  if(!map.size)throw Error('履約價資料暫無');
  return {date:d,rows:[...map.values()]};
}
async function page(url,fetcher=fetch){
  const r=await fetcher(url,{signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw Error('期交所 HTTP '+r.status);return r.text();
}
export async function collectOptions(get,fin,today) {
  const results=await Promise.allSettled([get(API),fin('TaiwanOptionInstitutionalInvestors','TXO')]);
  let official=null,baseline=null,all=[],source='TAIFEX OpenAPI';
  try{if(results[0].status==='fulfilled')official=parseOptionApi(results[0].value)}catch{}
  try{if(results[1].status==='fulfilled'){
    const [d,rs,h]=results[1].value;all=h;
    baseline=validate(d,rs.map(r=>({name:r.institutional_investors,type:r.call_put,long:num(r.long_open_interest_balance_volume),short:num(r.short_open_interest_balance_volume)})));
  }}catch{}
  if(official?.date>today)official=null;if(baseline?.date>today)baseline=null;
  if(baseline&&(!official||official.date<baseline.date)){
    try{const p=parseOptionReport(await page(INSTITUTIONS));if(p.date<=today){official=p;source='TAIFEX 公開報表'}}catch{}
  }
  const same=(a,b)=>a.data.every(r=>b.data.some(s=>s.name===r.name&&s.type===r.type&&s.long===r.long&&s.short===r.short));
  let chosen=official;
  if(!official || (baseline&&(baseline.date>official.date||(baseline.date===official.date&&!same(official,baseline))))){
    chosen=baseline;source='FinMind / TAIFEX';
  }
  if(!chosen)throw Error('選擇權法人資料暫無');
  const prevDate=[...new Set(all.map(r=>r.date).filter(d=>date(d)&&d<chosen.date))].sort().at(-1);
  let prev=null;
  try{if(prevDate)prev=validate(prevDate,all.filter(r=>r.date===prevDate).map(r=>({name:r.institutional_investors,type:r.call_put,long:num(r.long_open_interest_balance_volume),short:num(r.short_open_interest_balance_volume)})))}catch{}
  const data=chosen.data.map(r=>{const p=prev?.data.find(s=>s.name===r.name&&s.type===r.type);
    return {...r,longChange:p?r.long-p.long:null,shortChange:p?r.short-p.short:null,netChange:p?(r.long-r.short)-(p.long-p.short):null};});
  return {...chosen,data,source,previousDate:prev?.date??null,previousSource:prev?'FinMind / TAIFEX':null,
    comparison:official&&baseline?{sameDate:official.date===baseline.date,match:official.date===baseline.date?same(official,baseline):null}:null};
}
export async function collectStrikes(old,today) {
  const s=parseStrikeReport(await page(STRIKES));
  if(s.date>today||old?.date>s.date)throw Error('履約價資料日期落後');
  const previousDate=old?.date===s.date?old.data.previousDate:old?.date??null;
  const previousRows=old?.date===s.date?old.data.previousRows:old?.data.rows??[];
  const map=new Map((previousRows??[]).map(r=>[r.series+':'+r.strike,r]));
  const rows=s.rows.map(r=>{const p=map.get(r.series+':'+r.strike);
    return {...r,callChange:p?.call!=null&&r.call!=null?r.call-p.call:null,putChange:p?.put!=null&&r.put!=null?r.put-p.put:null};});
  return {date:s.date,data:{rows,previousDate,previousRows:(previousRows??[]).map(({series,expiry,strike,call,put})=>({series,expiry,strike,call,put}))}};
}
