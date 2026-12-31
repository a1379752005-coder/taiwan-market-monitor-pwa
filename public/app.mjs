import { number, quantile } from './core.mjs';
import { freshness, taipeiToday } from './quality.mjs';
import { assessRisk } from './risk-monitor.mjs';
import { optionPanel, optionDetailPanel } from './options-view.mjs';
const $=s=>document.querySelector(s);
const pages=[['home','⌂','首頁'],['chips','⇄','籌碼'],['risk','◉','風險'],['value','≋','估值'],['history','▤','歷史']];
const names={taiex:'加權指數',tsmc:'台積電',otc:'櫃買指數',breadth:'上市市場寬度',chips:'上市三大法人',valuation:'上市本益比中位數',margin:'上市融資餘額',futures:'台指期法人',options:'台指選擇權法人',putCall:'台指選擇權 Put/Call',nightFutures:'台指期夜盤',optionStrikes:'選擇權履約價',vix:'VIX',us10y:'美國 10 年期公債',wti:'WTI 現貨'};
let data={sections:{},history:[],errors:[]},page='home',range='1m',offline=false,loading=false,timer;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=2)=>number(n)===null?'—':Number(n).toLocaleString('zh-TW',{maximumFractionDigits:d,minimumFractionDigits:d});
const signed=(n,d=2)=>number(n)===null?'—':(n>0?'+':'')+fmt(n,d);
const cls=n=>number(n)===null?'':n>0?'up':n<0?'down':'';
const metrics=rows=>assessRisk(rows,data.sections,taipeiToday());
const section=k=>data.sections?.[k];
const val=k=>section(k)?.data;
const dt=k=>section(k)?.date||'尚無資料';
const empty=t=>'<div class="empty">'+esc(t)+'</div>';
const heading=(en,zh,sub)=>'<div class="heading"><div><div class="eyebrow">'+en+'</div><h1>'+zh+'</h1><div class="sub">'+sub+'</div></div></div>';
const callout=t=>'<div class="callout">'+t+'</div>';
function toast(t){let el=$('#toast');el.textContent=t;el.style.display='block';clearTimeout(timer);timer=setTimeout(()=>el.style.display='none',3000);}
function cut(rows){let count={'1m':23,'3m':66,'1y':250,'all':Infinity}[range];return rows.slice(-count);}
function rangeButtons(){return '<div class="range">'+[['1m','1月'],['3m','3月'],['1y','1年'],['all','全部']].map(([k,n])=>'<button data-range="'+k+'" class="'+(range===k?'active':'')+'" aria-pressed="'+(range===k)+'">'+n+'</button>').join('')+'</div>';}
function nightPanel(s) {
  const r=s?.data;
  return '<section class="panel"><div class="panel-head"><h2>台指期夜盤</h2><span class="tag">'+esc(s?.date||'尚無資料')+'</span></div>'+
    (r && Number.isFinite(r.last) && Number.isFinite(r.volume) ? '<div class="metric">'+fmt(r.last,0)+' <small>'+signed(r.change,0)+' 點 · '+signed(r.changePct,2)+'%</small></div><div class="sub">契約 '+esc(r.month)+' · 成交 '+fmt(r.volume,0)+' 口</div><div class="chart-note">盤後最後成交價，交易日期依期交所歸屬。</div>' : '<div class="sub">夜盤資料尚未取得。</div>')+'</section>';
}
function plot(series,options={}) {
  if(!series.length||series[0].points.length<2) return empty('資料累積中，至少需要兩個交易日才能繪圖。');
  const W=640,H=235,L=57,R=13,T=13,B=29, pw=W-L-R,ph=H-T-B;
  const dates=[...new Set(series.flatMap(s=>s.points.map(p=>p.date)))].sort();
  const values=series.flatMap(s=>s.points.map(p=>p.v)).filter(Number.isFinite);
  let lo=Math.min(...values),hi=Math.max(...values);let pad=(hi-lo)*.09||Math.max(1,hi*.01);lo-=pad;hi+=pad;
  const x=d=>L+dates.indexOf(d)/(dates.length-1)*pw,y=v=>T+(hi-v)/(hi-lo)*ph;
  let grid='';
  for(let i=0;i<=4;i++){let v=lo+(hi-lo)*i/4,yy=y(v);grid+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+yy+'" y2="'+yy+'" stroke="#2b3d4d" stroke-dasharray="3 4"/><text x="'+(L-6)+'" y="'+(yy+3)+'" text-anchor="end">'+fmt(v,0)+'</text>';}
  for(let i=0;i<4;i++){let d=dates[Math.round(i*(dates.length-1)/3)];grid+='<text x="'+x(d)+'" y="'+(H-8)+'" text-anchor="'+(i===0?'start':i===3?'end':'middle')+'">'+d.slice(5).replace('-','/')+'</text>';}
  let paths=series.map((s,i)=>{
    let pts=s.points.filter(p=>Number.isFinite(p.v));if(!pts.length)return '';
    let d=pts.map((p,j)=>(j?'L':'M')+x(p.date).toFixed(2)+' '+y(p.v).toFixed(2)).join(' ');
    let area=options.area&&i===0?'<path d="'+d+' L'+x(pts.at(-1).date)+' '+(H-B)+' L'+x(pts[0].date)+' '+(H-B)+' Z" fill="url(#fade)"/>':'';
    return area+'<path d="'+d+'" fill="none" stroke="'+s.color+'" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="'+x(pts.at(-1).date)+'" cy="'+y(pts.at(-1).v)+'" r="3.5" fill="'+s.color+'"/>';
  }).join('');
  return '<div class="chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(options.label||'歷史走勢圖')+'"><defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#56d5c1" stop-opacity=".26"/><stop offset="1" stop-color="#56d5c1" stop-opacity=".01"/></linearGradient></defs>'+grid+paths+'</svg></div>';
}
function quote(k,title,unit){let d=val(k);return '<article class="quote"><div class="label">'+title+'</div><div class="value">'+fmt(d?.close)+'</div><div class="change '+cls(d?.change)+'">'+signed(d?.change)+' '+unit+'</div><div class="sub">'+dt(k)+'</div></article>';}
function home(){
  let d=val('taiex'),m=metrics(data.history),known=m.filter(r=>r.active!==null),active=known.filter(r=>r.active).length;
  let pts=cut(data.history.filter(r=>number(r.taiex)>0)).map(r=>({date:r.date,v:r.taiex}));
  return heading('Market overview','市場總覽','盤後資料 · 台灣市場')+
    '<section class="hero"><div class="hero-label"><span class="label">加權股價指數</span><span class="tag">'+dt('taiex')+'</span></div><div class="big">'+fmt(d?.close)+'</div><div class="change '+cls(d?.change)+'">'+signed(d?.change)+' 點</div>'+plot([{points:pts,color:'#56d5c1'}],{area:true,label:'加權指數走勢'})+'<div class="panel-head">'+rangeButtons()+'<span class="chart-note">收盤指數</span></div></section>'+
    '<div class="quotes">'+quote('tsmc','台積電 2330','元')+quote('otc','櫃買指數','點')+'</div>'+
    '<section class="panel"><div class="panel-head"><div><h2>風險燈號</h2><div class="sub">'+known.length+' / 5 項已有足夠資料</div></div><button class="button" data-page="risk">查看風險</button></div><div class="metric '+(active?'warn':'')+'">'+(known.length?active+' 項觸發':'資料累積中')+'</div></section>'+
    callout('資料由雲端排程抓取，手機開啟時自動讀取最新快照。盤後數據可能延遲，請查看各項資料日期。');
}
function risk(){
  const levels={green:'綠燈',yellow:'黃燈',red:'紅燈',unknown:'無法判斷'};
  const colors={green:'#34d399',yellow:'#fbbf24',red:'#f87171',unknown:'#64748b'};
  const macro=[['vix','VIX','點'],['us10y','美國 10 年期公債','%'],['wti','WTI 現貨','美元／桶']];
  return heading('Risk monitor','五大風險警示','規則式觀察指標 · 非崩盤預測')+
    '<section class="panel">'+metrics(data.history).map(r=>'<div class="risk-row"><div><div class="risk-title"><span class="lamp" style="background:'+colors[r.level]+'"></span>'+r.name+'</div><div class="sub">'+r.threshold+'</div><div class="sub">樣本 '+r.samples+'/'+r.required+' · '+esc(r.date||'無日期')+(r.reason?' · '+esc(r.reason):'')+'</div></div><div class="right"><strong>'+fmt(r.value,1)+(r.value===null?'':' '+r.unit)+'</strong><div class="sub">'+levels[r.level]+'</div></div></div>').join('')+'</section>'+
    '<section class="panel"><h2>美國市場資料</h2>'+macro.map(([k,n,u])=>{const s=section(k),v=s?.data?.value;return '<div class="data-row"><div><strong>'+n+'</strong><div class="sub">'+esc(s?.date||'尚未取得')+' · '+esc(s?.source||'無來源')+'</div></div><div class="right">'+(v==null?'—':fmt(v,2)+' '+u)+(s&&freshness(s.date)!=='recent'?'<div class="sub">資料過舊</div>':'')+'</div></div>';}).join('')+'</section>'+
    callout('燈號門檻為本工具設定。估值使用個股本益比中位數代理值。資料過舊或不足時顯示灰燈。');
}
function chips(){
  let c=val('chips'),f=val('futures'),o=val('options'),margin=val('margin'),b=val('breadth');
  const flow=(name,n)=>'<div class="flow-row"><span>'+name+'</span><strong class="right '+cls(n)+'">'+signed(number(n)===null?null:n/1e8,2)+' 億</strong></div>';
  return heading('Capital flow','籌碼觀察','上市法人買賣金額與期權未平倉')+
    nightPanel(section('nightFutures'))+optionDetailPanel(section('options'),section('optionStrikes'))+optionPanel(section('options'),section('putCall'),data.history,plot)+
    '<section class="panel"><div class="panel-head"><h2>上市三大法人</h2><span class="tag">'+dt('chips')+'</span></div>'+(c?flow('外資及陸資',c.foreign)+flow('投信',c.trust)+flow('自營商',c.dealer):empty('法人資料尚未取得'))+'<div class="chart-note">買進減賣出，單位新台幣億元</div></section>'+
    '<section class="panel"><div class="panel-head"><h2>台指期法人</h2><span class="tag">'+dt('futures')+'</span></div>'+(Array.isArray(f)?f.map(r=>'<div class="flow-row"><span>'+esc(r.name)+'</span><strong class="right '+cls(r.net)+'">'+signed(r.net,0)+' 口</strong>'+(r.netChange==null?'':'<span class="sub">變化 '+signed(r.netChange,0)+' 口</span>')+'</div>').join(''):empty('期貨資料尚未取得'))+'<div class="chart-note">多方未平倉減空方未平倉</div></section>'+
    '<section class="panel"><div class="panel-head"><h2>台指選擇權法人</h2><span class="tag">'+dt('options')+'</span></div>'+(Array.isArray(o)?'<div class="table-wrap"><table><thead><tr><th>法人／別</th><th>多方</th><th>空方</th></tr></thead><tbody>'+o.map(r=>'<tr><td>'+esc(r.name)+' '+esc(r.type)+'</td><td>'+fmt(r.long,0)+'</td><td>'+fmt(r.short,0)+'</td></tr>').join('')+'</tbody></table></div>':empty('選擇權資料尚未取得'))+'</section>'+
    '<div class="grid"><article class="quote"><div class="label">上市融資餘額</div><div class="value">'+fmt(margin?.balance,0)+'</div><div class="sub">張 · '+dt('margin')+'</div></article><article class="quote"><div class="label">上市上漲占比</div><div class="value">'+fmt(b?.percent,1)+'%</div><div class="sub">'+dt('breadth')+'</div></article></div>';
}
function valuation(){
  let v=val('valuation'),rows=cut(data.history.filter(r=>number(r.taiex)>0&&number(r.pe)>0)),pes=rows.map(r=>r.pe);
  let series=[];
  if(rows.length>=20){
    let qs=[.1,.3,.5,.7,.9],colors=['#55d4ac','#66b4cb','#56d5c1','#e6b66a','#ff7478'];
    series=qs.map((q,i)=>({color:colors[i],name:Math.round(q*100)+' 百分位',points:rows.map(r=>({date:r.date,v:r.taiex/r.pe*quantile(pes,q)}))}));
    series.push({color:'#ffffff',name:'加權指數',points:rows.map(r=>({date:r.date,v:r.taiex}))});
  }
  return heading('Valuation','本益比河流圖','上市個股本益比中位數代理模型')+
    '<section class="panel"><div class="panel-head"><div><h2>最新本益比代理值</h2><div class="metric">'+fmt(v?.pe)+' 倍</div></div><span class="tag">'+dt('valuation')+'</span></div></section>'+
    '<section class="panel"><div class="panel-head"><h2>估值區間</h2>'+rangeButtons()+'</div>'+(series.length?plot(series,{label:'估值河流圖'})+'<div class="legend">'+series.map(s=>'<span><i style="background:'+s.color+'"></i>'+s.name+'</span>').join('')+'</div>':empty('目前有 '+rows.length+' 筆同日資料，需至少 20 個交易日建立河流圖。'))+'</section>'+
    callout('以加權指數 ÷ 同日上市個股本益比中位數估算盈餘代理值，再乘累積期間的本益比分位數。此為自建參考模型，與交易所公布的整體市場本益比不同。');
}
function history(){
  let rows=cut(data.history).slice().reverse();
  return heading('History','歷史資料','依交易日累積 · 可匯出 CSV')+
    '<section class="panel"><div class="panel-head">'+rangeButtons()+'<button class="button" id="export">匯出 CSV</button></div><div class="table-wrap"><table><thead><tr><th>日期</th><th>加權</th><th>櫃買</th><th>PE 代理</th><th>融資張數</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.date)+'</td><td>'+fmt(r.taiex)+'</td><td>'+fmt(r.otc)+'</td><td>'+fmt(r.pe,1)+'</td><td>'+fmt(r.margin,0)+'</td></tr>').join('')+'</tbody></table></div></section>'+
    callout('空白欄位代表當日尚未取得該來源資料。資料以交易日合併，保留來源日期差異。');
}
function status(){
  let errors=data.errors||[];
  return heading('Data health','資料狀態','來源、日期與更新紀錄')+
    '<section class="panel"><h2>最近收集時間</h2><div class="sub">'+(data.updatedAt?esc(new Date(data.updatedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})):'初始公開快照')+' · 台北時間</div><div class="actions"><button class="button primary" id="refresh">重新讀取快照</button></div></section>'+
    '<section class="panel"><h2>各項資料</h2>'+Object.entries(names).map(([k,n])=>'<div class="data-row"><div><strong>'+n+'</strong><div class="sub">'+esc(section(k)?.source||'尚未取得')+' · '+({recent:'近期',stale:'資料過舊',unknown:'日期未知'}[freshness(section(k)?.date)])+'</div></div><div class="right"><span class="pill">'+dt(k)+'</span></div></div>').join('')+'</section>'+
    '<section class="panel"><h2>最近收集異常</h2>'+(errors.length?errors.map(e=>'<div class="data-row"><span>'+esc(names[e.section]||e.section)+'</span><span class="pill warn">'+esc(e.message)+'</span></div>').join(''):'<div class="sub">沒有記錄到異常。</div>')+'</section>'+
    callout('<a href="./brief.txt">文字摘要</a> · <a href="./data/brief.json">JSON 摘要</a>')+
    callout('資料來源為臺灣證券交易所、櫃買中心及 FinMind 提供的交易所／期交所資料。資料收集失敗時保留最後成功值。'+(offline?' 目前無法連線，顯示本機快取。':''));
}
function render(){
  $('#main').innerHTML=({home,chips,risk,value:valuation,history,status}[page]||home)()+'<div class="footer-note">僅供市場資訊與研究參考。投資有風險。</div>';
  $('#nav').innerHTML=pages.map(([k,i,n])=>'<button data-page="'+k+'" class="'+(page===k?'active':'')+'" '+(page===k?'aria-current="page"':'')+'><span class="navicon" aria-hidden="true">'+i+'</span>'+n+'</button>').join('');
  $('#statusText').textContent=offline?'離線快取':'資料狀態';
  $('.dot').className='dot '+(!offline&&data.updatedAt&&!data.errors?.length?'good':'');
}
function navigate(k){if(!['home','chips','risk','value','history','status'].includes(k))k='home';page=k;location.hash=k;render();window.scrollTo(0,0);}
document.addEventListener('click',e=>{
  let p=e.target.closest('[data-page]'),r=e.target.closest('[data-range]');
  if(p)navigate(p.dataset.page);
  else if(r){range=r.dataset.range;render();}
  else if(e.target.closest('#refresh'))load(true);
  else if(e.target.closest('#export'))exportCSV();
});
$('#statusBtn').addEventListener('click',()=>navigate('status'));
window.addEventListener('hashchange',()=>{let k=location.hash.slice(1)||'home';if(k!==page){page=['home','chips','risk','value','history','status'].includes(k)?k:'home';render();window.scrollTo(0,0);}});
function exportCSV(){
  let csv=['date,taiex,otc,pe,margin,breadth',...cut(data.history).map(r=>[r.date,r.taiex,r.otc,r.pe,r.margin,r.breadth].map(v=>v??'').join(','))].join('\n');
  let url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='taiwan-market-history.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function load(manual=false){
  if(loading)return;loading=true;
  try{
    let r=await fetch('./data/market.json?ts='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error('HTTP '+r.status);
    let j=await r.json();if(!j.sections||!Array.isArray(j.history))throw Error('格式錯誤');
    data=j;offline=!navigator.onLine;
    try{localStorage.setItem('market-snapshot-v1',JSON.stringify(j));}catch{}
    if(manual)toast('已讀取最新可用快照');
  }catch{
    offline=true;
    try{let cached=JSON.parse(localStorage.getItem('market-snapshot-v1'));if(cached?.sections)data=cached;}catch{}
    if(manual)toast('無法連線，保留已儲存資料');
  }finally{loading=false;render();}
}
page=['home','chips','risk','value','history','status'].includes(location.hash.slice(1))?location.hash.slice(1):'home';
render();load();
setInterval(()=>{if(!document.hidden)load();},300000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
window.addEventListener('online',()=>load());
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
