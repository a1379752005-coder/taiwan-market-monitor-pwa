const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const age=(d,t)=>/^\d{4}-\d{2}-\d{2}$/.test(d??'')&&/^\d{4}-\d{2}-\d{2}$/.test(t??'')?(Date.parse(t)-Date.parse(d))/86400000:NaN;
export function assessRisk(history=[],sections={},today=new Date().toISOString().slice(0,10)){
  const anchor=sections.taiex?.date;
  const rows=history.filter(r=>r.date&&r.date<=anchor).sort((a,b)=>a.date.localeCompare(b.date));
  const fresh=d=>Number.isFinite(age(d,today))&&age(d,today)>=0&&age(d,today)<=7;
  const result=(name,unit,threshold,date,samples,required,value,level,reason='')=>({
    name,unit,threshold,date:date??null,samples,required,value:reason?null:value,
    level:reason?'unknown':level,active:reason?null:level==='yellow'||level==='red',reason});
  const level=(v,y,r)=>v>=r?'red':v>=y?'yellow':'green';
  const missing='資料過期、日期不符或樣本不足';
  const peRows=rows.filter(r=>positive(r.pe)),pe=peRows.at(-1),past=peRows.slice(-61,-1);
  const peOk=fresh(anchor)&&sections.valuation?.date===anchor&&pe?.date===anchor&&past.length===60;
  const peGap=peOk?(pe.pe/(past.reduce((s,r)=>s+r.pe,0)/60)-1)*100:null;
  const a=result('本益比代理偏高','%','個股本益比中位數高於前 60 筆平均 20% 黃燈、35% 紅燈',sections.valuation?.date,peRows.length,61,peGap,level(peGap,20,35),peOk?'':missing);
  const margins=rows.filter(r=>positive(r.margin)),m=margins.at(-1),m0=margins.at(-6);
  const mo=fresh(anchor)&&sections.margin?.date===anchor&&m?.date===anchor&&!!m0;
  const mg=mo?(m.margin/m0.margin-1)*100:null;
  const b=result('融資快速增加','%','近 5 筆融資增幅 3% 黃燈、5% 紅燈',sections.margin?.date,margins.length,6,mg,level(mg,3,5),mo?'':missing);
  const prices=rows.filter(r=>positive(r.taiex));
  const po=fresh(anchor)&&prices.at(-1)?.date===anchor&&prices.length>=64;
  let streak=0;
  if(po)for(let i=prices.length-1;i>=prices.length-5;i--){
    const prior=prices.slice(i-59,i).map(r=>r.taiex);
    if(prices[i].taiex>Math.max(...prior))streak++;else break;
  }
  const c=result('指數持續創高','筆','連續 3 筆創 60 筆收盤高點黃燈、5 筆紅燈',anchor,prices.length,64,po?streak:null,level(streak,3,5),po?'':missing);
  function macro(key,name,unit,threshold,calc,y,r){
    const s=sections[key],h=(s?.data?.history??[]).filter(x=>positive(x.value)&&x.date<=s.date);
    const ok=fresh(s?.date)&&h.length>=6&&h.at(-1)?.date===s.date;
    const v=ok?calc(h.at(-1).value,h.at(-6).value):null;
    return result(name,unit,threshold,s?.date,h.length,6,v,level(v,y,r),ok?'':missing);
  }
  return [a,b,c,macro('vix','VIX 上升','%','近 5 筆升幅 10% 黃燈、20% 紅燈',(x,y)=>(x/y-1)*100,10,20),
    macro('us10y','美債殖利率上升','基點','近 5 筆上升 10 基點黃燈、25 基點紅燈',(x,y)=>(x-y)*100,10,25)];
}
