const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const num=s=>s!=null&&/^-?\d+(?:\.\d+)?$/.test(String(s).trim())?Number(s):null;
function snapshot(rows,today){
  const map=new Map();
  for(const r of rows)if(validDate(r.date)&&r.date<=today&&Number.isFinite(r.value))map.set(r.date,r);
  const history=[...map.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-25);
  if(!history.length)throw Error('資料暫無');
  return {date:history.at(-1).date,data:{value:history.at(-1).value,history}};
}
export function parseVix(csv,today){
  const lines=csv.trim().split(/\r?\n/);
  if(lines[0].trim()!=='DATE,OPEN,HIGH,LOW,CLOSE')throw Error('VIX 欄位錯誤');
  return snapshot(lines.slice(1).map(l=>{const [d,,,,v]=l.split(',');const [m,day,y]=(d??'').split('/');
    return {date:y+'-'+m+'-'+day,value:num(v)};}).filter(r=>r.value>0),today);
}
export function parseTreasury(xml,today){
  const rows=[...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/g)].map(m=>({
    date:m[1].match(/<d:NEW_DATE\b[^>]*>(\d{4}-\d{2}-\d{2})/)?.[1],
    value:num(m[1].match(/<d:BC_10YEAR\b[^>]*>([^<]+)<\/d:BC_10YEAR>/)?.[1])
  })).filter(r=>r.value!==null&&r.value>=0&&r.value<30);
  return snapshot(rows,today);
}
export function parseFredOil(csv,today){
  const lines=csv.trim().split(/\r?\n/);
  if(!/^(observation_date|DATE),DCOILWTICO$/i.test(lines[0]))throw Error('WTI 欄位錯誤');
  return snapshot(lines.slice(1).map(l=>{const [date,v]=l.split(',');return {date,value:num(v)};}).filter(r=>r.value!==null),today);
}
async function request(url,kind='text'){
  const r=await fetch(url,{signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!r.ok)throw Error('HTTP '+r.status);
  return kind==='json'?r.json():r.text();
}
export async function usMarket(key,today,old){
  if(key==='vix')return {...parseVix(await request('https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv'),today),source:'Cboe VIX 歷史收盤'};
  if(key==='us10y'){
    const month=today.slice(0,7).replace('-','');
    const url='https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month='+month;
    let current=null;
    try{current=parseTreasury(await request(url),today);}catch{}
    let rows=[...(old?.data?.history??[]),...(current?.data?.history??[])];
    if(rows.length<6){
      const d=new Date(today.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);
      const prior=await request(url.replace(month,d.toISOString().slice(0,7).replace('-','')));
      rows=[...parseTreasury(prior,today).data.history,...rows];
    }
    const combined=snapshot(rows,today);
    return {...combined,source:'美國財政部 10 年期殖利率'};
  }
  if(key==='wti'){
    if(process.env.EIA_API_KEY){
      const u=new URL('https://api.eia.gov/v2/petroleum/pri/spt/data/');
      for(const [k,v] of Object.entries({api_key:process.env.EIA_API_KEY,frequency:'daily','data[0]':'value',
        'facets[series][]':'RWTC','sort[0][column]':'period','sort[0][direction]':'desc',length:'25'}))u.searchParams.set(k,v);
      const j=await request(u,'json');
      const s=snapshot((j.response?.data??[]).map(r=>({date:r.period,value:num(r.value)})).filter(r=>r.value!==null),today);
      return {...s,source:'EIA WTI 現貨'};
    }
    return {...parseFredOil(await request('https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILWTICO'),today),source:'FRED / EIA WTI 現貨'};
  }
  throw Error('未知資料來源');
}
