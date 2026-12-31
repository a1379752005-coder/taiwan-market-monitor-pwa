// TAIFEX public reports. Dates are exchange trading dates and quantities are lots.
const API = 'https://openapi.taifex.com.tw/v1/';
const REPORT = 'https://www.taifex.com.tw/cht/3/futContractsDate';
const NAMES = ['自營商', '投信', '外資'];
const OFFICIAL = 'MarketDataOfMajorInstitutionalTradersDetailsOfFuturesContractsBytheDate';
const canonical = n => n === '外資及陸資' ? '外資' : n;
const numeric = v => {
  if (v === null || v === undefined || !/^-?\d+(?:\.\d+)?$/.test(String(v).replaceAll(',', '').trim())) return null;
  return Number(String(v).replaceAll(',', '').trim());
};
const iso = v => {
  const s = String(v ?? '').replaceAll('-', '');
  if (!/^\d{8}$/.test(s)) return null;
  const d = s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8);
  return !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d ? d : null;
};
const fields = ['buy','sell','long','short','longAmount','shortAmount'];
function checked(rows, date) {
  if (!date || rows.length !== 3 || NAMES.some(n=>rows.filter(r=>r.name===n).length!==1)) throw Error('法人或日期缺漏');
  for (const r of rows) {
    if (fields.some(k=>!Number.isSafeInteger(r[k]) || r[k]<0)) throw Error('法人數量無效');
    if (r.net !== r.long-r.short || r.netAmount !== r.longAmount-r.shortAmount) throw Error('未平倉淨額不一致');
  }
  return {date, rows:NAMES.map(n=>rows.find(r=>r.name===n))};
}
export function parseOfficial(rows, contract='臺股期貨') {
  if (!Array.isArray(rows)) throw Error('期交所格式錯誤');
  const selected=rows.filter(r=>r.ContractCode===contract);
  const dates=[...new Set(selected.map(r=>iso(r.Date)))];
  if (dates.length!==1 || !dates[0]) throw Error('期交所日期不一致');
  return checked(selected.map(r=>({
    name:canonical(r.Item),buy:numeric(r['TradingVolume(Long)']),sell:numeric(r['TradingVolume(Short)']),
    long:numeric(r['OpenInterest(Long)']),short:numeric(r['OpenInterest(Short)']),net:numeric(r['OpenInterest(Net)']),
    longAmount:numeric(r['ContractValueofOpenInterest(Long)(Thousands)']),
    shortAmount:numeric(r['ContractValueofOpenInterest(Short)(Thousands)']),
    netAmount:numeric(r['ContractValueofOpenInterest(Net)(Thousands)'])
  })), dates[0]);
}
export function parseFinMind(rows, date) {
  return checked(rows.filter(r=>iso(r.date)===date && r.futures_id==='TX').map(r=>{
    const long=numeric(r.long_open_interest_balance_volume),short=numeric(r.short_open_interest_balance_volume);
    const longAmount=numeric(r.long_open_interest_balance_amount),shortAmount=numeric(r.short_open_interest_balance_amount);
    return {name:canonical(r.institutional_investors),buy:numeric(r.long_deal_volume),sell:numeric(r.short_deal_volume),long,short,
      net:long===null||short===null?null:long-short,longAmount,shortAmount,
      netAmount:longAmount===null||shortAmount===null?null:longAmount-shortAmount};
  }),date);
}
// Read the dated official report only when the OpenAPI snapshot is older.
export function parseDatedReport(html, date) {
  if (!html.includes('日期'+date.replaceAll('-','/'))) throw Error('期交所報表日期不符');
  const table=[...html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].map(m=>m[0])
    .find(t=>t.includes('交易口數與契約金額')&&t.includes('未平倉餘額')&&t.includes('臺股期貨'));
  if (!table) throw Error('期交所報表缺漏');
  const found=new Map();
  for (const tr of table.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)) {
    const cells=[...tr[0].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map(m=>m[1].replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').trim());
    const i=cells.findIndex(c=>NAMES.includes(c));
    if (i<0 || cells.length-i!==13 || found.has(cells[i])) continue;
    const v=cells.slice(i+1).map(numeric);
    found.set(cells[i],{name:cells[i],buy:v[0],sell:v[2],long:v[6],short:v[8],net:v[10],
      longAmount:v[7],shortAmount:v[9],netAmount:v[11]});
  }
  return checked([...found.values()],date);
}
export function compareFutures(a,b) {
  if (a.date!==b.date) return {same:false,reason:'日期不同',officialDate:a.date,finMindDate:b.date};
  const differences=[];
  for (const r of a.rows) {
    const other=b.rows.find(x=>x.name===r.name);
    for (const k of [...fields,'net','netAmount']) if (!other || r[k]!==other[k])
      differences.push({name:r.name,field:k,official:r[k],finMind:other?.[k]??null});
  }
  return {same:!differences.length,differences};
}
export async function fetchDatedReport(date, fetcher=fetch) {
  const body=new URLSearchParams({queryType:'1',goDay:'',doQuery:'1',dateaddcnt:'',queryDate:date.replaceAll('-','/'),commodityId:'TXF'});
  const r=await fetcher(REPORT,{method:'POST',body,signal:AbortSignal.timeout(25000)});
  if (!r.ok) throw Error('期交所報表 HTTP '+r.status);
  return parseDatedReport(await r.text(),date);
}
export async function collectFutures(get, fin, today) {
  const results=await Promise.allSettled([get(API+OFFICIAL),fin('TaiwanFuturesInstitutionalInvestors','TX')]);
  let official=null, baseline=null, all=[], source='TAIFEX OpenAPI';
  try { if(results[0].status==='fulfilled') official=parseOfficial(results[0].value); } catch {}
  try {
    if(results[1].status==='fulfilled') {
      const [date,rows,history]=results[1].value;
      baseline=parseFinMind(rows,date); all=history;
    }
  } catch {}
  if (official?.date>today) official=null;
  if (baseline?.date>today) baseline=null;
  if (baseline && (!official || official.date<baseline.date)) {
    try {official=await fetchDatedReport(baseline.date);source='TAIFEX 公開報表';} catch {}
  }
  let chosen=official, comparison=null;
  if (official && baseline) comparison=compareFutures(official,baseline);
  if (!official || (baseline && (baseline.date>official.date || (baseline.date===official.date && !comparison.same)))) {
    chosen=baseline;source='FinMind / TAIFEX';
  }
  if (!chosen) throw Error('期貨法人資料暫無');
  const previousDates=[...new Set(all.map(r=>iso(r.date)).filter(d=>d && d<chosen.date))].sort();
  const previousDate=previousDates.at(-1);
  let previous=null, previousSource=null;
  if (previousDate) {
    if (source.startsWith('TAIFEX')) {
      try {previous=await fetchDatedReport(previousDate);previousSource='TAIFEX 公開報表';} catch {}
    }
    if (!previous) {
      try {previous=parseFinMind(all,previousDate);previousSource='FinMind / TAIFEX';} catch {}
    }
  }
  const data=chosen.rows.map(r=>{
    const p=previous?.rows.find(x=>x.name===r.name);
    return {...r,netChange:p ? r.net-p.net : null,netAmountChange:p ? r.netAmount-p.netAmount : null};
  });
  return {date:chosen.date,data,source,comparison,previousDate:previous?.date??null,previousSource};
}
// The exchange's 盤後 Last is the last trade, not the daily settlement price.
export function parseNight(rows, contract='TX') {
  if (!Array.isArray(rows)) throw Error('期交所夜盤格式錯誤');
  const valid=rows.filter(r=>r.Contract===contract && r.TradingSession==='盤後' &&
    /^\d{6}$/.test(r['ContractMonth(Week)']) && numeric(r.Volume)>0 && numeric(r.Last)>0);
  const dates=[...new Set(valid.map(r=>iso(r.Date)))];
  if (!valid.length || dates.length!==1 || !dates[0]) throw Error('夜盤成交資料不足');
  valid.sort((a,b)=>a['ContractMonth(Week)'].localeCompare(b['ContractMonth(Week)']));
  const r=valid[0];
  return {date:dates[0],contract,month:r['ContractMonth(Week)'],open:numeric(r.Open),high:numeric(r.High),
    low:numeric(r.Low),last:numeric(r.Last),volume:numeric(r.Volume),change:numeric(r.Change),
    changePct:numeric(String(r['%']??'').replace('%',''))};
}
// Residual positions include all traders outside the three reported groups.
// This is an experimental proxy, never actual retail holdings.
export function smallTraderProxy(institutionRows, dailyRows) {
  const inst=parseOfficial(institutionRows,'小型臺指期貨');
  const day=dailyRows.filter(r=>r.Contract==='MTX' && r.TradingSession==='一般' &&
    /^\d{6}(?:W\d+)?$/.test(r['ContractMonth(Week)']));
  if (!day.length || day.some(r=>iso(r.Date)!==inst.date || !Number.isSafeInteger(numeric(r.OpenInterest)) || numeric(r.OpenInterest)<0)) throw Error('小台日期或未平倉資料不足');
  const months=day.map(r=>r['ContractMonth(Week)']);
  if (new Set(months).size!==months.length) throw Error('小台契約重複');
  const total=day.reduce((s,r)=>s+numeric(r.OpenInterest),0);
  const residualLong=total-inst.rows.reduce((s,r)=>s+r.long,0);
  const residualShort=total-inst.rows.reduce((s,r)=>s+r.short,0);
  if (total<=0 || residualLong<0 || residualShort<0 || residualLong+residualShort===0) throw Error('小台剩餘部位無效');
  return {date:inst.date,total,residualLong,residualShort,proxyPct:100*(residualLong-residualShort)/(residualLong+residualShort)};
}
export const taifexEndpoints = {institution:API+OFFICIAL,daily:API+'DailyMarketReportFut'};
export function parseNightReport(html, expectedDate) {
  const match=html.match(/<p\b[^>]*>\s*日期：\s*(\d{4}\/\d{2}\/\d{2})\s*<\/p>/);
  if(!match||iso(match[1].replaceAll('/',''))!==expectedDate) throw Error('夜盤報表日期不符');
  const table=[...html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].map(m=>m[0])
    .find(t=>t.includes('未沖銷契約量')&&t.includes('成交量')&&t.includes('TX'));
  if(!table)throw Error('夜盤報表欄位缺漏');
  const clean=s=>s.replace(/[▲▼%]/g,'');
  const rs=[];
  for(const tr of table.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)){
    const c=[...tr[0].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>m[1].replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').trim());
    if(c[0]!=='TX'||c.length<9)continue;
    rs.push({Date:expectedDate,Contract:'TX','ContractMonth(Week)':c[1],TradingSession:'盤後',
      Open:c[2],High:c[3],Low:c[4],Last:c[5],Change:clean(c[6]),'%':clean(c[7]),Volume:c[8]});
  }
  return parseNight(rs);
}
export async function fetchNight(get,today) {
  let api=null;
  try {api=parseNight(await get(taifexEndpoints.daily));}catch{}
  if(today&&(!api||api.date<today)){
    try {
      const body=new URLSearchParams({queryType:'2',marketCode:'1',dateaddcnt:'',queryDate:today.replaceAll('-','/'),
        commodity_id:'TX',commodity_id2:'',commodity_idt:'TX'});
      const r=await fetch('https://www.taifex.com.tw/cht/3/futDailyMarketReport',{method:'POST',body,signal:AbortSignal.timeout(25000)});
      if(r.ok){const n=parseNightReport(await r.text(),today);if(!api||n.date>api.date)return {...n,source:'TAIFEX 公開夜盤報表'};}
    }catch{}
  }
  if(!api)throw Error('夜盤資料暫無');
  return {...api,source:'TAIFEX OpenAPI 盤後交易'};
}
export async function fetchSmallTraderProxy(get) {
  const [institutions,daily]=await Promise.all([get(taifexEndpoints.institution),get(taifexEndpoints.daily)]);
  return smallTraderProxy(institutions,daily);
}
