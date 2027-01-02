"use strict";
const $=id=>document.getElementById(id);
const fields=["type","beds","baths","area","minPrice","maxPrice","minBuilt","maxBuilt","design","minSize","maxSize","lot","maxLot","garage"];
const I={geom:0,type:1,area:2,design:3,beds:4,baths:5,built:6,size:7,lot:8,garage:9,price:10,sales:11,five:12};
let DATA,GEOM=[],map,layer,current=[],allRanks=false,bounds=null;
const nf=new Intl.NumberFormat("en-US"),num=n=>nf.format(n),money=n=>n==null?"—":"$"+num(Math.round(n/1000)*1000),short=n=>n>=1e6?"$"+(n/1e6).toFixed(2).replace(/0+$/,"").replace(/\.$/,"")+"M":"$"+num(n/1000)+"K";
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const range=(a,b,s)=>Array.from({length:Math.floor((b-a)/s)+1},(_,i)=>a+i*s);
const presets={seventies:{type:"0",beds:"ge3",baths:"ge2",minBuilt:"1970",maxBuilt:"1980",maxPrice:"700000"},historic:{maxBuilt:"1950"},starter:{type:"0",maxPrice:"500000"},ranch:{type:"0",design:"1",maxPrice:"650000"},attached:{type:"1",maxPrice:"450000"},acre:{lot:"43560"},size:{beds:"ge3",baths:"ge2",minSize:"1750"},bilevel:{design:"4"},all:{}};
function opts(id,a,none="Any"){let s=$(id);s.replaceChildren(new Option(none,""));for(let v of a){let [k,t]=Array.isArray(v)?v:[v,v];s.add(new Option(t,String(k)));}}
function populate(){opts("type",DATA.types.map((n,i)=>[i,n]));opts("area",DATA.areas.map((n,i)=>[i,n]));opts("design",DATA.designs.map((n,i)=>[i,n]));for(let id of ["beds","baths"]){opts(id,range(id==="beds"?0:1,id==="beds"?10:12,1).flatMap(n=>[["ge"+n,n+" or more"],["eq"+n,n+" exactly"],["le"+n,n+" or fewer"]]));}
for(let id of ["minPrice","maxPrice"])opts(id,range(75000,3000000,25000).map(n=>[n,short(n)]));
for(let id of ["minBuilt","maxBuilt"])opts(id,range(1800,2030,10).map(n=>[n,n]));
for(let id of ["minSize","maxSize"])opts(id,range(250,7000,250).map(n=>[n,num(n)+" sq ft"]));
for(let id of ["lot","maxLot"])opts(id,ACRE_OPTIONS);opts("garage",range(200,1600,200).map(n=>[n,num(n)+" sq ft"]));
}
const ACRE_OPTIONS=[[5445,"1/8 acre"],[10890,"1/4 acre"],[14520,"1/3 acre"],[21780,"1/2 acre"],[29040,"2/3 acre"],[32670,"3/4 acre"],[43560,"1 acre"]];
function val(q,k){return q[k]==null||q[k]===""?null:Number(q[k])}
function exact(r,choice){return !choice||(r>=0&&(choice.startsWith("range")?(r>=+choice.slice(5).split("-")[0]&&r<=+choice.slice(5).split("-")[1]):choice.startsWith("eq")?r===+choice.slice(2):choice.startsWith("le")?r<=+choice.slice(2):r>=+choice.slice(2)))}
function min(r,v,w){return v==null||(r>=0&&r*w>=v)}function max(r,v,w){return v==null||(r>=0&&(r+1)*w<=v)}
function matching(r,q){return ["type","area","design"].every(k=>q[k]==null||q[k]===""||r[I[k]]===+q[k])&&exact(r[I.beds],q.beds)&&exact(r[I.baths],q.baths)&&min(r[I.price],val(q,"minPrice"),25000)&&max(r[I.price],val(q,"maxPrice"),25000)&&min(r[I.built],val(q,"minBuilt"),10)&&max(r[I.built],val(q,"maxBuilt"),10)&&min(r[I.size],val(q,"minSize"),250)&&max(r[I.size],val(q,"maxSize"),250)&&min(r[I.lot],val(q,"lot"),1000)&&max(r[I.lot],val(q,"maxLot"),1000)&&min(r[I.garage],val(q,"garage"),200)}
function state(){return Object.fromEntries(fields.map(id=>[id,$(id).value]))}
function optionLabel(k,v){
 if(k==="lot"||k==="maxLot"){const e=ACRE_OPTIONS.find(a=>String(a[0])===String(v));return e?e[1]:Number((+v/43560).toFixed(3))+" acres"}
 if(k==="beds"||k==="baths"){if(v.startsWith("range"))return v.slice(5).replace("-","–");return v.slice(2)+(v.startsWith("eq")?" exactly":v.startsWith("le")?" or fewer":" or more")}
 if(k==="minSize"||k==="maxSize"||k==="garage")return num(+v)+" sq ft";
 if(k==="minPrice"||k==="maxPrice")return "$"+num(+v);
 if(k==="minBuilt"||k==="maxBuilt")return String(v);
 return String(v);
}
function setState(q){for(let k of fields){const s=$(k),v=String(q[k]??"");if(v&&!Array.from(s.options).some(o=>o.value===v))s.add(new Option(optionLabel(k,v),v));s.value=v}
 if(["design","minSize","maxSize","lot","maxLot","garage"].some(k=>q[k]))document.querySelector("details.advanced").open=true;
}
function median(rows){let a=rows.map(r=>r[I.price]).filter(n=>n>=0).sort((a,b)=>a-b);return a.length?((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2+.5)*25000:null}
function sum(rows,col){return rows.reduce((n,r)=>n+r[col],0)}
function grouped(rows,col){let m=new Map();for(let r of rows){let k=r[col];if(!m.has(k))m.set(k,[]);m.get(k).push(r)}return m}
function stats(rows){return {rows,n:rows.length,price:median(rows),sales:sum(rows,I.sales),five:sum(rows,I.five)}}
function filterLabel(k,v){const s=$(k),o=Array.from(s.options).find(o=>o.value===String(v)),t=o?o.text:optionLabel(k,v);return {type:t,beds:"Bedrooms: "+t,baths:"Bathrooms: "+t,area:t,minPrice:"Value from "+t,maxPrice:"Value under "+t,minBuilt:"Built from "+t,maxBuilt:"Built before "+t,design:t,minSize:"Finished size ≥ "+t,maxSize:"Finished size under "+t,lot:"Lot ≥ "+t,maxLot:"Lot under "+t,garage:"Garage/carport ≥ "+t}[k]}
function description(q){return fields.filter(k=>q[k]).map(k=>filterLabel(k,q[k])).join(" · ")||"All known residential housing stock"}
function renderFilterFeedback(q){
 const active=fields.filter(k=>q[k]);$("filterChips").replaceChildren(...active.map(k=>{let b=document.createElement("button");b.type="button";b.className="filter-chip";b.textContent=filterLabel(k,q[k])+" ×";b.setAttribute("aria-label","Remove "+filterLabel(k,q[k]));b.onclick=()=>{const s=state();delete s[k];setState(s);$("questionHelp").textContent="Filter removed. Current criteria are below.";update()};return b}));
 $("filterChips").hidden=!active.length;
 let hints=[];if(q.lot||q.maxLot)hints.push("Lot acreage uses conservative 1,000 sq ft bands; homes in partly overlapping bands are excluded.");
 if((q.minSize&&+q.minSize%250)||(q.maxSize&&+q.maxSize%250))hints.push("Finished-size limits use complete 250 sq ft bands.");
 if((q.minPrice&&+q.minPrice%25000)||(q.maxPrice&&+q.maxPrice%25000))hints.push("Value limits use complete $25,000 bands.");
 if(q.garage&&+q.garage%200)hints.push("Garage/carport area uses complete 200 sq ft bands.");
 $("bandHint").textContent=hints.join(" ");$("bandHint").hidden=!hints.length;
 const suggestions=$("relaxResults");suggestions.replaceChildren();suggestions.hidden=true;
 if(current.length>10||!active.length)return;
 let choices=active.map(k=>{let relaxed={...q,[k]:""};return {k,relaxed,count:DATA.rows.filter(r=>matching(r,relaxed)).length}}).filter(a=>a.count>current.length).sort((a,b)=>b.count-a.count).slice(0,4);
 if(!choices.length)return;suggestions.hidden=false;let title=document.createElement("strong");title.textContent=current.length?"Want a few more options?":"No exact matches? Try relaxing one condition.";suggestions.append(title);
 for(let a of choices){let b=document.createElement("button");b.type="button";b.className="filter-chip";b.textContent="Remove "+filterLabel(a.k,q[a.k])+" → "+num(a.count)+" homes";b.onclick=()=>{setState(a.relaxed);$("questionHelp").textContent="You chose to broaden the search.";update()};suggestions.append(b)}
}
function error(msg){$("error").textContent=msg;$("error").hidden=!msg}
function update(refit=true){let q=state();for(let [a,b] of [["minPrice","maxPrice"],["minBuilt","maxBuilt"],["minSize","maxSize"],["lot","maxLot"]])if(q[a]&&q[b]&&+q[a]>=+q[b]){error("The lower limit must be less than the upper limit.");return}
error("");current=DATA.rows.filter(r=>matching(r,q));renderFilterFeedback(q);const p=stats(current),n=current.length;let ranked=[...grouped(current,I.area)].filter(([i])=>i!==0).sort((a,b)=>b[1].length-a[1].length);
$("answerTitle").textContent=n===0?"No matching homes in this dataset":num(n)+(n===1?" home matches":" homes match")+" your criteria";
$("criteria").textContent=description(q);$("matchCount").textContent=num(n);$("matchShare").textContent=(n/DATA.n*100).toFixed(1)+"% of recorded housing stock";
$("medianValue").textContent=money(p.price);$("valueCoverage").textContent=num(current.filter(r=>r[I.price]>=0).length)+" homes with modeled values";$("sold26").textContent=num(p.sales);$("avgSold").textContent=(p.five/5).toLocaleString("en-US",{maximumFractionDigits:1});
$("summaryArea").textContent=ranked.length?"Largest matching area: "+DATA.areas[ranked[0][0]]+" ("+num(ranked[0][1].length)+")":"Try varying the filters.";
$("results").hidden=false;renderRanking();renderMap(refit);
}
function renderRanking(){let mode=$("rankSort").value,groups=[...grouped(current,I.area)].map(([id,rows])=>({id,...stats(rows)}));
groups.sort((a,b)=>mode==="price"?(a.price??Infinity)-(b.price??Infinity):b[mode]-a[mode]);let maxN=Math.max(1,...groups.map(g=>g.n));
$("ranking").innerHTML=groups.length?groups.slice(0,allRanks?groups.length:12).map(g=>'<tr><td><button data-area="'+g.id+'">'+esc(DATA.areas[g.id])+'</button><span class="mini-bar"><i style="width:'+Math.max(2,g.n/maxN*100)+'%"></i></span></td><td>'+num(g.n)+'</td><td>'+money(g.price)+'</td><td>'+num(g.sales)+'</td></tr>').join(""):'<tr><td colspan="4">No matching areas.</td></tr>';
$("showAll").textContent=allRanks?"Show top 12":"Show all areas";$("showAll").disabled=groups.length<=12;
}
function decode(geom){return geom.map(poly=>poly.map(ring=>{let x=-105250000,y=40100000,pts=[];for(let i=0;i<ring.length;i+=2){x+=ring[i];y+=ring[i+1];pts.push([y/1e6,x/1e6])}return pts}))}
function color(n,lo,hi){if(n==null)return "#888e84";let t=hi===lo?.45:Math.max(0,Math.min(1,(n-lo)/(hi-lo))),s=t<.5?0:1,k=t<.5?t*2:(t-.5)*2,a=[[224,163,53],[168,97,32],[49,87,70]];return "rgb("+a[s].map((v,i)=>Math.round(v+(a[s+1][i]-v)*k)).join(",")+")"}
function span(rows,key,step,format,exclusive=false){let a=rows.map(r=>r[key]).filter(n=>n>=0);if(!a.length)return"Not reported";let l=Math.min(...a)*step,h=Math.max(...a)*step;return exclusive?format(l)+" – under "+format(h+step):l===h?format(l):format(l)+" – "+format(h)}
function popup(g){let a=g.rows;return '<div class="parcel-popup"><strong>'+num(g.n)+' matching '+(g.n===1?'home':'homes')+'</strong><p>'+esc([...new Set(a.map(r=>DATA.types[r[I.type]]))].join(" / "))+'</p><dl><dt>Bedrooms</dt><dd>'+span(a,I.beds,1,num)+'</dd><dt>Bathrooms</dt><dd>'+span(a,I.baths,1,num)+'</dd><dt>Built era</dt><dd>'+span(a,I.built,10,n=>n+"s")+'</dd><dt>Modeled value band</dt><dd>'+span(a,I.price,25000,short,true)+'</dd><dt>2026 closings</dt><dd>'+num(g.sales)+'</dd><dt>2022–26 closings</dt><dd>'+num(g.five)+'</dd></dl><small>Approximate stock data. Shared footprints can represent multiple units. No street addresses or MLS identifiers displayed.</small></div>'}
function renderMap(refit){let groups=[...grouped(current,I.geom)].filter(([id])=>id>=0&&GEOM[id]).map(([id,rows])=>({id,...stats(rows)})),mapped=groups.reduce((s,g)=>s+g.n,0),metric=$("mapMetric").value==="count"?"n":$("mapMetric").value,values=groups.map(g=>g[metric]).filter(n=>n!=null),lo=values.length?Math.min(...values):0,hi=values.length?Math.max(...values):0;
$("mapTotal").textContent=num(groups.length)+" parcel footprints · "+num(mapped)+" mapped homes";$("legendLow").textContent=values.length?(metric==="price"?short(lo):num(lo)):"No data";$("legendHigh").textContent=values.length?(metric==="price"?short(hi):num(hi)):"";
document.querySelector(".map-note").textContent="Select any highlighted footprint for rounded home information. "+(current.length>mapped?num(current.length-mapped)+" matching homes could not be mapped. ":"")+"Shared parcel footprints may contain multiple homes. No individual street addresses displayed.";
if(!map)return;map.invalidateSize();layer.clearLayers();map.closePopup();bounds=L.latLngBounds();for(let g of groups){let style={color:"#5b4b2b",weight:.65,fillColor:color(g[metric],lo,hi),fillOpacity:.9,smoothFactor:.5},p=L.polygon(decode(GEOM[g.id]),style).addTo(layer);bounds.extend(p.getBounds());p.bindPopup(()=>popup(g),{maxWidth:300})}
if(refit)fitMap();
}
function fitMap(){if(!map)return;if(bounds&&bounds.isValid())map.fitBounds(bounds,{padding:[18,18],maxZoom:17});else map.setView([40.165,-105.118],12)}
function parsePrice(x){let m=x.match(/\$?\s*([\d,.]+)\s*(k|m|million|thousand)?/i);if(!m)return null;return +m[1].replace(/,/g,"")*(m[2]?/^k|thousand$/i.test(m[2])?1000:1000000:1)}
/* Interpret ordinary housing-stock language, not live listings. Keep unknown criteria visible. */
function interpretQuestion(input,data){
 const q={},notes=[],unsupported=[],original=input.trim();
 let x=original.toLowerCase().normalize("NFKC").replace(/[–—]/g,"-").replace(/[’‘]/g,"'").replace(/\b(?:one[- ]eighth|an eighth|eighth)\b/g,"1/8").replace(/\b(?:one[- ]quarter|a quarter|quarter)\b/g,"1/4").replace(/\b(?:one[- ]third|a third)\b/g,"1/3").replace(/\b(?:two[- ]thirds|two thirds)\b/g,"2/3").replace(/\b(?:three[- ]quarters|three quarters)\b/g,"3/4").replace(/\b(?:one[- ]half|a half|half)\b/g,"1/2").replace(/(\d+\/\d+)(?:ths?|rds?|nds?)\b/g,"$1");
 const words={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
 x=x.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/g,m=>words[m]).replace(/\ba\s+(?=acre\b)/g,"1 ").replace(/(\d)\s*-\s*(?=acres?\b)/g,"$1 ").replace(/\bthe\s+(?=\d{2,4}'?s\b)/g,"");
 const follow=/^\s*(?:also\b|add\b|make (?:it|that)\b|change (?:it|that|the)\b|keep (?:the|my)\b)/.test(x);
 const take=(re,fn)=>{let m=x.match(re);if(!m)return false;const result=fn(m);if(result===false)return false;x=x.slice(0,m.index)+" ".repeat(m[0].length)+x.slice(m.index+m[0].length);return true};
 const set=(k,v)=>{if(q[k]!=null&&q[k]!==String(v))notes.push("More than one "+k+" criterion was mentioned; the last one was used.");q[k]=String(v)};
 const N=String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d[\d,]*(?:\.\d+)?|\.\d+)`;
 const SQ=String.raw`(?:sq\s*\.?\s*(?:ft|feet)\.?|square\s*(?:feet|foot|ft)|sqft|sf|ft\s*2|ft²)`;
 const AC=String.raw`(?:acres?|ac\.?)(?![a-z])`;
 const C=String.raw`(?:at least|no less than|not less than|minimum(?: of)?|min\.?|greater than|more than|over|above|at most|no more than|not more than|maximum(?: of)?|max\.?|up to|less than|under|below|about|around|roughly|approximately|approx\.?)`;
 const rx=s=>new RegExp(s,"i");
 function quantity(s){s=s.replace(/,/g,"").trim();if(s.includes("/")){let a=s.split(/\s+/),f=a.pop().split("/");return +(a[0]||0)+ +f[0]/+f[1]}return Number(s)}
 const upper=c=>/^(?:at most|no more|not more|maximum|max|up to|less than|under|below)/.test(c||"");
 const inclusive=c=>/^(?:at most|no more|not more|maximum|max|up to)/.test(c||"");
 const approximate=c=>/^(?:about|around|roughly|approximately|approx)/.test(c||"");
 function qtyRange(lo,hi,k1,k2,unit){
  if(!Number.isFinite(lo)||lo<0||hi!=null&&(!Number.isFinite(hi)||hi<0)){unsupported.push("Invalid "+unit+" amount");return}
  if(hi!=null&&hi<lo){unsupported.push("The "+unit+" range is reversed");return}
  set(k1,lo);if(hi!=null)set(k2,hi);
 }
 function numericFilter(k1,k2,n,c,unit,plus=false){
  if(!Number.isFinite(n)||n<0){unsupported.push("Invalid "+unit+" amount");return}
  if(approximate(c)){qtyRange(Math.round(n*.9),Math.round(n*1.1),k1,k2,unit);notes.push("“Around” "+unit+" means approximately ±10%.")}
  else if(upper(c)){if(!k2){unsupported.push("An upper "+unit+" limit is not available");return}set(k2,n)}
  else set(k1,n);
 }
 // lot acreage, including mixed fractions; acre quantities always refer to land.
 take(rx(String.raw`(?:between\s+)?(${N})\s*(?:${AC})?\s*(?:to|and|-)\s*(${N})\s*${AC}`),m=>qtyRange(quantity(m[1])*43560,quantity(m[2])*43560,"lot","maxLot","lot size"));
 while(take(rx(String.raw`(?:\b(?:lot(?: size)?|land|yard)\s*(?:of|is|:)?\s*)?(?:(${C})\s+)?(${N})\s*(\+)?\s*${AC}(?:\s*(or more|or less|and up|minimum|maximum))?(?:\s+(?:of land|lot|lots))?`),m=>{numericFilter("lot","maxLot",quantity(m[2])*43560,m[1]||(m[4]&&/less|maximum/.test(m[4])?"at most":""),"lot size",!!m[3])})){}
 // Explicitly separate lot square footage / garage area from living area.
 const sqRange=String.raw`(?:between\s+)?(${N})\s*(?:${SQ})?\s*(?:to|and|-)\s*(${N})\s*${SQ}`;
 take(rx(String.raw`(?:lot(?: size)?|land|yard)\s*(?:of|is|:)?\s*${sqRange}`),m=>qtyRange(quantity(m[1]),quantity(m[2]),"lot","maxLot","lot size"));
 const contextual=(prefix,k1,k2,label)=>{
  const before=rx(String.raw`\b(?:${prefix})\s*(?:size|area|of|is|:)?\s*(?:(${C})\s+)?(${N})\s*(\+)?\s*${SQ}(?:\s*(or more|or less))?`);
  const after=rx(String.raw`(?:(${C})\s+)?(${N})\s*(\+)?\s*${SQ}\s+(?:of\s+)?(?:${prefix})(?:\s+(?:size|area))?`);
  while(take(before,m=>numericFilter(k1,k2,quantity(m[2]),m[1]||(m[4]==="or less"?"at most":""),label,!!m[3]))||take(after,m=>numericFilter(k1,k2,quantity(m[2]),m[1],label,!!m[3]))){}
 };
 contextual("lot|land|yard","lot","maxLot","lot size");
 contextual("garage|carport","garage",null,"garage/carport");
 take(/\b(\d+)\s*[- ]?car\s+(?:garage|carport)\b/,m=>{set("garage",+m[1]*200);notes.push("Garage capacity is not recorded; used "+(+m[1]*200)+" sq ft of garage/carport area as a rough proxy.")});
 take(/\b(?:with (?:a |an )?)?(?:garage|carport)\b/,()=>{if(q.garage==null){set("garage",200);notes.push("Garage/carport filter uses at least 200 sq ft of recorded area.")}});
 take(rx(sqRange),m=>qtyRange(quantity(m[1]),quantity(m[2]),"minSize","maxSize","finished size"));
 while(take(rx(String.raw`(?:(${C})\s+)?(${N})\s*(\+)?\s*${SQ}(?:\s*(\+|or more|or less|and up))?(?:\s+(?:finished|living)(?:\s+(?:space|area))?)?`),m=>numericFilter("minSize","maxSize",quantity(m[2]),m[1]||(m[4]==="or less"?"at most":""),"finished size",!!m[3]))){}
 // Beds/baths default to a minimum; explicitly exact only when requested. Upper limits supported.
 for(const [key,unit] of [["beds",String.raw`(?:bedrooms?|beds?|br)`],["baths",String.raw`(?:bathrooms?|baths?|ba)`]]){
  take(rx(String.raw`(?:between\s+)?(\d+)\s*(?:to|and|-)\s*(\d+)\s*${unit}\b`),m=>{let a=+m[1],b=+m[2];if(a>b||b>12){unsupported.push("Invalid "+key+" range.");return}set(key,"range"+a+"-"+b)});
  const expr=rx(String.raw`(?:(exactly|only|just|at least|minimum(?: of)?|no fewer than|at most|no more than|up to|under|less than)\s+)?(\d+(?:\.\d+)?)\s*(\+|or more)?\s*[- ]?\s*${unit}\b(?:\s*(\+|or more|or less|exactly|only))?`);
  while(take(expr,m=>{let n=+m[2];const c=m[1]||m[4]||"";if(n%1){if(key==="beds"){unsupported.push("Fractional bedroom counts are not supported.");return}notes.push("Fractional bathrooms are converted to the number of bathroom rooms (full, three-quarter and half baths count individually).");n=Math.ceil(n)}if(n>12){unsupported.push("Unusual "+key+" count: "+n);return}
   set(key,(/exactly|only|just/.test(c)?"eq":/under|less than/.test(c)?"le":/at most|no more|up to|or less/.test(c)?"le":"ge")+( /^(under|less than)$/.test(c)?Math.max(0,n-1):n));
  })){}
 }
 take(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b(?!\s*(?:acre|ac\b))/,m=>{if(+m[1]>12||+m[2]>12)return false;if(q.beds==null)set("beds","ge"+m[1]);if(q.baths==null)set("baths","ge"+m[2])});
 // Construction era, ranges, and colloquial decades.
 const Y=String.raw`(?:18\d{2}|19\d{2}|20\d{2}|[2-9]0)(?:'?s)?`;
 const year=s=>{let y=parseInt(s);return y<100?1900+y:y};
 const decade=s=>/s$/.test(s);
 take(rx(String.raw`(?:built(?:\s+in)?\s+)?(?:between\s+)?(${Y})\s*(?:to|through|and|-)\s*(${Y})\b`),m=>{
  let a=year(m[1]),b=year(m[2]);if(a>b){unsupported.push("Construction-year range is reversed");return}set("minBuilt",Math.floor(a/10)*10);set("maxBuilt",Math.floor(b/10)*10+10);if(a%10||b%10)notes.push("Construction years are recorded as decades; the range includes the full intersecting decades.");
 });
 take(rx(String.raw`(?:built\s+)?(?:pre[- ]?|before\s+|prior to\s+|older than\s+|built earlier than\s+)(${Y})\b`),m=>{let y=year(m[1]);set("maxBuilt",Math.floor(y/10)*10);if(y%10)notes.push("Built-before criteria use complete decades.")});
 take(rx(String.raw`(?:built\s+)?(?:in or after|after|since|from|newer than|post[- ]?)\s*(${Y})\b`),m=>{let y=year(m[1]);set("minBuilt",Math.ceil(y/10)*10);if(y%10)notes.push("Built-from criteria use complete decades.")});
 if(!q.minBuilt&&!q.maxBuilt)take(/\b(18\d0|19\d0|20\d0|[2-9]0)'?s\b/,m=>{let y=year(m[1]);set("minBuilt",y);set("maxBuilt",y+10)});
 if(!q.minBuilt&&!q.maxBuilt)take(/\b(?:built|constructed)(?:\s+in)?\s+(18\d{2}|19\d{2}|20\d{2})\b/,m=>{let y=year(m[1]);set("minBuilt",Math.floor(y/10)*10);set("maxBuilt",Math.floor(y/10)*10+10);notes.push("Exact construction years are unavailable; searched the containing decade.")});
 // Price phrases: require currency, a price suffix, or an explicit budget context.
 const P=String.raw`\$?\s*(?:\d[\d,]*(?:\.\d+)?|\.\d+)\s*(?:million|thousand|[km])?`;
 const price=s=>parsePrice(s),moneyish=s=>/\$|[km]\b|million|thousand/i.test(s)||price(s)>=75000;
 take(rx(String.raw`(?:between\s+|budget(?:\s+of)?\s+)?(${P})\s*(?:to|and|-)\s*(${P})(?![a-z])`),m=>{if(!moneyish(m[1])&&!moneyish(m[2]))return false;let a=price(m[1]),b=price(m[2]);if(a<10000&&b>=100000)a*=1000;if(b<10000&&a>=100000)b*=1000;qtyRange(a,b,"minPrice","maxPrice","price")});
 while(take(rx(String.raw`(?:(${C}|budget(?:\s+of)?|price(?:\s+of)?|priced(?:\s+at)?)\s+)(${P})(?![a-z])(?:\s*(or less|or more))?`),m=>{if(!moneyish(m[2]))return false;let c=m[1];if(/budget|price/.test(c))c="at most";numericFilter("minPrice","maxPrice",price(m[2]),c,"price")})||
 take(rx(String.raw`(\$\s*\d[\d,.]*\s*(?:million|thousand|[km])?|\d[\d,.]*\s*(?:million|thousand|[km]))(?![a-z])(?:\s*(or less|or more|and up|\+))?`),m=>numericFilter("minPrice","maxPrice",price(m[1]),m[2]&&/more|and up|\+/.test(m[2])?"at least":"at most","price"))){}
 // Normalized aliases, including common typos / joined or hyphenated building styles.
 const styles=[["1",/\b(?:ranch(?:es)?(?:[- ]style)?|one[- ]?story|1[- ]?story|single[- ]?story|single[- ]?level|main[- ]level living)\b/],["2",/\b(?:two[- ]?story|2[- ]?story|3[- ]?story|three[- ]?story|multi[- ]?story)\b/],["3",/\b(?:split[- ]?level|tri[- ]?level|trilevel)\b/],["4",/\b(?:bi[- ]?level|bilevel|raised ranch)\b/],["7",/\bpatio[- ]?homes?\b/],["5",/\b(?:town[- ]?homes?|town[- ]?houses?|row[- ]?houses?|paired[- ]?homes?|duplex(?:es)?)\b/],["6",/\b(?:condos?|condominiums?)\b/],["8",/\b(?:manufactured|mobile)\s+homes?\b/]];
 // Raised ranch before generic ranch; ensure aliases don't accidentally apply two styles.
 styles.sort((a,b)=>(a[0]==="4"?-1:b[0]==="4"?1:0));
 for(const [id,re] of styles)if(take(re,()=>set("design",id))){if(id==="5"||id==="6")set("type","1");if(id==="8")set("type","2");if(id==="2")notes.push("The data groups two- and three-story homes together.");break}
 take(/\b(?:detached|single[- ]?family(?: detached)?|sfr)\b/,()=>set("type","0"));
 take(/\b(?:attached|multi[- ]?family attached)\b/,()=>set("type","1"));
 take(/\b(?:manufactured|mobile)\b/,()=>set("type","2"));
 // Neighborhood names and individual components of grouped neighborhood labels.
 const normalize=s=>s.toLowerCase().normalize("NFKC").replace(/[–—]/g,"-").replace(/\s+/g," ").trim();
 const areas=[];data.areas.forEach((s,i)=>{if(!i)return;const n=normalize(s);areas.push([n,i]);for(let v of n.split(/\s*(?:&|:|,)\s*/)){v=v.replace(/ (?:area|neighborhood|near.*|surrounding streets)$/,"").trim();if(v.length>=5&&!/^(?:east longmont|north longmont|south longmont|west longmont|northeast longmont)$/.test(v))areas.push([v,i])}});
 const aliases={"old town west":"west old town longmont","west old town":"west old town longmont","old town east":"east old town longmont","east old town":"east old town longmont","prospect":"prospect new town","longmont estates":"longmont estates & hover acres"};
 for(const [alias,target] of Object.entries(aliases)){const i=data.areas.findIndex(n=>normalize(n)===target);if(i>0)areas.push([alias,i])}
 areas.sort((a,b)=>b[0].length-a[0].length);
 for(const [name,i] of areas){const re=rx("(?<![a-z0-9])"+name.replace(/[.*+?^$${}()|[\]\\]/g,"\\$&")+"(?![a-z0-9])");if(take(re,()=>set("area",i)))break}
 // Tell people unsupported requests instead of silently dropping them.
 const unknown=x.replace(/\b(?:i|we|want|would|like|looking|look|for|find|show|me|us|where|are|is|there|can|could|you|do|does|have|has|with|in|around|the|a|an|of|to|and|or|homes?|houses?|property|properties|places?|longmont|colorado|co|built|constructed|size|finished|living|space|area|that|match|criteria|please|also|add|make|it|change|keep|my|prefer|preferably|located|features?|what|neighborhoods?|exist|available|search|any|all|actually|our)\b/g," ").replace(/[?!,.;:()]/g," ").replace(/\s+/g," ").trim();
 if(unknown)unsupported.push('Not understood: “'+unknown.slice(0,120)+'”.');
 return {q,notes:[...new Set(notes)],unsupported:[...new Set(unsupported)],follow,all:/^\s*(?:show (?:me )?)?all (?:homes|houses|properties)\s*[.!?]?$/i.test(original)};
}

function parseQuestion(t){
 let r=interpretQuestion(t,DATA);let q=r.follow?{...state(),...r.q}:r.q;
 if(!Object.keys(r.q).length&&!r.all){$("questionHelp").textContent="I couldn't turn that into a filter. No results were changed. "+(r.unsupported.join(" ")||"Try “3 beds, 2 baths, 1750 sq ft, quarter acre” or use the filters below.");$("questionHelp").classList.add("question-warning");return}
 setState(q);$("questionHelp").classList.toggle("question-warning",!!r.unsupported.length);
 $("questionHelp").textContent=(r.follow?"Added to your current search. ":"Search interpreted. ")+(r.unsupported.length?"Some words couldn't be applied: "+r.unsupported.join(" ")+" ":"")+r.notes.join(" ");
 update();
}
async function unpack(s){const bytes=Uint8Array.from(atob(s),x=>x.charCodeAt(0));return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json()}
async function init(){try{let [d,...chunks]=await Promise.all([unpack(window.FINDER_STOCK_PACKED),...window.FINDER_GEOMETRY.map(unpack)]);DATA=d;for(let c of chunks)for(let i=0;i<c.geometries.length;i++)GEOM[c.start+i]=c.geometries[i];if(DATA.schema!=="stock-1"||DATA.n!==DATA.rows.length||GEOM.length!==DATA.geometryCount)throw Error("Data check failed");
populate();$("loading").hidden=true;$("totalStock").textContent=num(DATA.n);$("results").hidden=false;
if(window.L){map=L.map("map",{scrollWheelZoom:false,preferCanvas:true,maxZoom:19}).setView([40.165,-105.118],12);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,maxNativeZoom:16,attribution:"&copy; OpenStreetMap contributors"}).addTo(map);layer=L.layerGroup().addTo(map)}else{$("map").textContent="Map tiles are unavailable. The filters and neighborhood results still work."}
setState(presets.seventies);update();
$("filterForm").addEventListener("submit",e=>{e.preventDefault();update()});$("questionForm").addEventListener("submit",e=>{e.preventDefault();parseQuestion($("question").value)});document.querySelectorAll("[data-preset]").forEach(b=>b.addEventListener("click",()=>{setState(presets[b.dataset.preset]);$("question").value="";$("questionHelp").classList.remove("question-warning");$("questionHelp").textContent="Preset applied. You can refine the filters or ask another question.";update()}));
$("reset").onclick=()=>{setState({});$("question").value="";$("questionHelp").classList.remove("question-warning");$("questionHelp").textContent="All filters cleared. Ask another question or set filters below.";update()};$("fit").onclick=fitMap;$("mapMetric").onchange=()=>renderMap(false);$("rankSort").onchange=renderRanking;$("showAll").onclick=()=>{allRanks=!allRanks;renderRanking()};$("ranking").onclick=e=>{let b=e.target.closest("button[data-area]");if(b){$("area").value=b.dataset.area;update()}};
}catch(e){console.error(e);$("loading").hidden=false;$("loading").textContent="The housing stock data could not be loaded. Please refresh the page or try a current browser.";}}
document.addEventListener("DOMContentLoaded",init);

