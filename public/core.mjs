export function number(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).replace(/,/g,'').replace(/^\+/,''));
  return Number.isFinite(n) ? n : null;
}
export function dateISO(v) {
  const s=String(v??'').replace(/\D/g,'');
  if(s.length!==7 && s.length!==8) return null;
  const y=s.length===7 ? +s.slice(0,3)+1911 : +s.slice(0,4);
  const m=s.slice(-4,-2), d=s.slice(-2), out=y+'-'+m+'-'+d;
  const dt=new Date(out+'T00:00:00Z');
  return !Number.isNaN(+dt) && dt.toISOString().slice(0,10)===out ? out : null;
}
export function mergeRows(oldRows=[], newRows=[]) {
  const map=new Map();
  for(const r of [...oldRows,...newRows]) if(r && dateISO(r.date)) {
    const date=dateISO(r.date);
    map.set(date,{...map.get(date),...r,date});
  }
  return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-2500);
}
export function quantile(values,p) {
  if(!values.length) return null;
  const a=[...values].sort((x,y)=>x-y), k=(a.length-1)*p, i=Math.floor(k);
  return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(k-i);
}
export function metrics(rows=[]) {
  const prices=rows.filter(r=>number(r.taiex)>0), last=prices.at(-1);
  const recent=prices.slice(-60), peak=recent.length===60 ? Math.max(...recent.map(r=>r.taiex)) : null;
  const ma=prices.length>=20 ? prices.slice(-20).reduce((s,r)=>s+r.taiex,0)/20 : null;
  const current=rows.at(-1), margins=rows.filter(r=>number(r.margin)>0);
  const marginNow=margins.at(-1), marginPrev=margins.at(-6);
  const marginChange=marginNow&&marginPrev&&marginNow.date===current?.date ? (marginNow.margin/marginPrev.margin-1)*100 : null;
  const pes=rows.filter(r=>number(r.pe)>0).map(r=>r.pe);
  const pe=number(current?.pe);
  const rank=pe!==null && pes.length>=20 ? pes.filter(v=>v<=pe).length/pes.length*100 : null;
  const dd=peak&&last ? (last.taiex/peak-1)*100 : null;
  const maGap=ma&&last ? (last.taiex/ma-1)*100 : null;
  const breadth=number(current?.breadth);
  return [
    {name:'指數回撤',value:dd,unit:'%',threshold:'近 60 日高點回撤達 10%',active:dd===null?null:dd<=-10},
    {name:'趨勢轉弱',value:maGap,unit:'%',threshold:'加權指數低於 20 日均線 3%',active:maGap===null?null:maGap<=-3},
    {name:'市場寬度',value:breadth,unit:'%',threshold:'上市四碼證券上漲家數占比低於 30%',active:breadth===null?null:breadth<30},
    {name:'融資擴張',value:marginChange,unit:'%',threshold:'上市融資餘額 5 個交易日增加 5%',active:marginChange===null?null:marginChange>=5},
    {name:'估值偏高',value:rank,unit:'百分位',threshold:'本益比代理值位於累積資料前 10%',active:rank===null?null:rank>=90}
  ];
}
export function medianPE(rows) {
  const a=rows.filter(r=>/^[1-9]\d{3}$/.test(String(r.Code))).map(r=>number(r.PEratio)).filter(n=>n!==null&&n>0);
  return a.length>=100 ? quantile(a,.5) : null;
}
