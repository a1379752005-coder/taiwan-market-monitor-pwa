import { number } from './core.mjs';

const names = ['自營商', '投信', '外資'];
export function optionStats(rows) {
  if (!Array.isArray(rows)) return null;
  const result = [];
  for (const name of names) {
    const pair = ['買權','賣權'].map(type => rows.find(r => r.name === name && r.type === type));
    if (pair.some(r => !r || number(r.long) === null || number(r.short) === null || r.long < 0 || r.short < 0)) return null;
    const [call, put] = pair;
    const bull = Number(call.long) + Number(put.short), bear = Number(call.short) + Number(put.long);
    const callNet = Number(call.long) - Number(call.short), putNet = Number(put.long) - Number(put.short);
    result.push({name, bull, bear, net:bull-bear, callNet, putNet});
  }
  const bull = result.reduce((s,r) => s+r.bull,0), bear = result.reduce((s,r) => s+r.bear,0);
  const percent = (b,s) => b+s ? 100*b/(b+s) : null;
  return {groups:result.map(r=>({...r,bullPct:percent(r.bull,r.bear)})), bull,bear,net:bull-bear,bullPct:percent(bull,bear)};
}
const fmt = n => n == null ? '—' : Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2});
const signed = n => n == null ? '—' : (n>0?'+':'')+fmt(n);
const safeDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : '尚無資料';
const bar = (p, a, b) => p == null ? '<div class="sub">無可計算口數</div>' : '<div role="img" aria-label="'+a+' '+fmt(p)+'%，'+b+' '+fmt(100-p)+'%" style="display:flex;height:12px;border-radius:8px;overflow:hidden;background:#334155;margin:8px 0"><span style="width:'+p+'%;background:#f87171"></span><span style="width:'+(100-p)+'%;background:#34d399"></span></div><div class="sub" style="display:flex;justify-content:space-between"><span style="color:#f87171">'+a+' '+fmt(p)+'%</span><span style="color:#34d399">'+b+' '+fmt(100-p)+'%</span></div>';
export function optionPanel(options, pc, history = [], plot) {
  const stats = optionStats(options?.data), ratio = pc?.data;
  const pcValid = ratio && number(ratio.putOI) !== null && number(ratio.callOI) > 0;
  const pct = pcValid ? 100*ratio.putOI/(ratio.putOI+ratio.callOI) : null;
  const points = history.filter(r=>number(r.pcRatio)!==null).slice(-22).map(r=>({date:r.date,v:r.pcRatio}));
  let html = '<section class="panel"><div class="panel-head"><h2>台指選擇權 Put/Call 未平倉比</h2><span class="tag">'+safeDate(pc?.date)+'</span></div>';
  html += pcValid ? '<div class="metric">'+fmt(100*ratio.putOI/ratio.callOI)+'%</div><div class="sub">賣權 '+fmt(ratio.putOI)+' 口 · 買權 '+fmt(ratio.callOI)+' 口</div>'+bar(pct,'賣權','買權') : '<div class="sub">全市場資料尚未取得</div>';
  if (plot && points.length >= 2) html += '<div class="chart-note">近 '+points.length+' 個交易日 · 比率 %</div>'+plot([{points,color:'#56d5c1'}],{label:'台指選擇權 Put/Call 未平倉比走勢'});
  html += '<div class="chart-note">全市場賣權未平倉量 ÷ 買權未平倉量 × 100%。合併週選與月選。</div></section>';
  html += '<section class="panel"><div class="panel-head"><h2>三大法人選擇權淨部位</h2><span class="tag">'+safeDate(options?.date)+'</span></div>';
  if (!stats) return html+'<div class="sub">法人資料缺漏，暫無法計算。</div></section>';
  const max = Math.max(1,...stats.groups.map(r=>Math.abs(r.net)));
  for (const r of stats.groups) {
    const w = Math.abs(r.net)/max*50, left = r.net >= 0 ? 50 : 50-w, color = r.net >= 0 ? '#f87171' : '#34d399';
    html += '<div style="margin:14px 0"><div class="panel-head"><strong>'+r.name+'</strong><strong style="color:'+color+'">'+signed(r.net)+' 口</strong></div><div role="img" aria-label="'+r.name+'方向淨部位 '+signed(r.net)+' 口" style="height:14px;position:relative;background:#334155;border-radius:6px;overflow:hidden"><span style="position:absolute;left:50%;height:100%;border-left:1px solid #cbd5e1"></span><span style="position:absolute;left:'+left+'%;width:'+w+'%;height:100%;background:'+color+'"></span></div><div class="sub">買權淨 '+signed(r.callNet)+' · 賣權淨 '+signed(r.putNet)+'</div></div>';
  }
  html += '<div class="sub">方向淨部位 = 買權淨口數 − 賣權淨口數。各權別淨口數 = 多方 − 空方。</div></section>';
  html += '<section class="panel"><h2>法人多空百分比</h2><div class="sub">三大法人合計 · 多方 '+fmt(stats.bull)+' 口 · 空方 '+fmt(stats.bear)+' 口</div>'+bar(stats.bullPct,'多方','空方');
  for (const r of stats.groups) html += '<div style="margin-top:16px"><strong>'+r.name+'</strong><div class="sub">多方 '+fmt(r.bull)+' 口 · 空方 '+fmt(r.bear)+' 口</div>'+bar(r.bullPct,'多方','空方')+'</div>';
  return html+'<div class="chart-note">多方 = 買進買權 + 賣出賣權。空方 = 賣出買權 + 買進賣權。占比以法人多空口數合計計算，僅供部位觀察。</div></section>';
}
export function optionDetailPanel(options, strikes) {
  const foreign=Array.isArray(options?.data)?options.data.filter(r=>r.name==='外資'):[];
  let html='<section class="panel"><div class="panel-head"><h2>外資選擇權部位</h2><span class="tag">'+safeDate(options?.date)+'</span></div>';
  if(foreign.length===2) {
    for(const r of foreign)html+='<div class="data-row"><strong>'+ (r.type==='買權'?'買權':'賣權')+'</strong><div class="right">多 '+fmt(r.long)+' · 空 '+fmt(r.short)+'<div class="sub">淨 '+signed(r.long-r.short)+' · 淨變化 '+signed(r.netChange)+'</div></div></div>';
    html+='<div class="chart-note">比較日期 '+safeDate(options?.previousDate)+' · 單位為口</div>';
  } else html+='<div class="sub">外資資料尚未取得。</div>';
  html+='</section><section class="panel"><div class="panel-head"><h2>台指選擇權履約價分布</h2><span class="tag">'+safeDate(strikes?.date)+'</span></div>';
  const rows=Array.isArray(strikes?.data?.rows)?strikes.data.rows:[];
  const expiries=[...new Set(rows.map(r=>r.expiry).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>=strikes.date))].sort();
  if(!expiries.length)return html+'<div class="sub">履約價資料尚未取得。</div></section>';
  const expiry=expiries[0], selected=rows.filter(r=>r.expiry===expiry);
  html+='<div class="sub">最近到期 '+expiry+' · 未平倉口數</div>';
  for(const side of ['call','put']){
    const top=selected.filter(r=>Number.isFinite(r[side])).sort((a,b)=>b[side]-a[side]).slice(0,5);
    const max=Math.max(1,...top.map(r=>r[side])),color=side==='call'?'#f87171':'#34d399';
    html+='<h3>'+(side==='call'?'買權':'賣權')+' 未平倉量前五名</h3>';
    for(const r of top){
      const change=r[side+'Change'];
      html+='<div style="margin:8px 0"><div class="sub" style="display:flex;justify-content:space-between"><span>'+fmt(r.strike)+'</span><span>'+fmt(r[side])+' 口 · 變化 '+signed(change)+'</span></div><div style="height:9px;background:#334155;border-radius:4px"><div style="height:9px;border-radius:4px;background:'+color+';width:'+(100*r[side]/max)+'%"></div></div></div>';
    }
  }
  return html+'<div class="chart-note">比較日期 '+safeDate(strikes?.data?.previousDate)+'。未平倉集中價位僅供觀察，無法確認支撐或壓力。</div></section>';
}
