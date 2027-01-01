"use strict";
const $=id=>document.getElementById(id);
const fields=["type","beds","baths","area","minPrice","maxPrice","minBuilt","maxBuilt","design","minSize","maxSize","lot","garage"];
const I={geom:0,type:1,area:2,design:3,beds:4,baths:5,built:6,size:7,lot:8,garage:9,price:10,sales:11,five:12};
let DATA,GEOM=[],map,layer,current=[],allRanks=false,bounds=null;
const nf=new Intl.NumberFormat("en-US"),num=n=>nf.format(n),money=n=>n==null?"—":"$"+num(Math.round(n/1000)*1000),short=n=>n>=1e6?"$"+(n/1e6).toFixed(2).replace(/0+$/,"").replace(/\.$/,"")+"M":"$"+num(n/1000)+"K";
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const range=(a,b,s)=>Array.from({length:Math.floor((b-a)/s)+1},(_,i)=>a+i*s);
const presets={seventies:{type:"0",beds:"eq3",baths:"eq2",minBuilt:"1970",maxBuilt:"1980",maxPrice:"700000"},historic:{maxBuilt:"1950"},starter:{type:"0",maxPrice:"500000"},ranch:{type:"0",design:"1",maxPrice:"650000"},attached:{type:"1",maxPrice:"450000"},all:{}};
function opts(id,a,none="Any"){let s=$(id);s.replaceChildren(new Option(none,""));for(let v of a){let [k,t]=Array.isArray(v)?v:[v,v];s.add(new Option(t,String(k)));}}
function populate(){opts("type",DATA.types.map((n,i)=>[i,n]));opts("area",DATA.areas.map((n,i)=>[i,n]));opts("design",DATA.designs.map((n,i)=>[i,n]));for(let id of ["beds","baths"]){opts(id,range(id==="beds"?0:1,8,1).flatMap(n=>[["eq"+n,n+" exactly"],["ge"+n,n+" or more"]]));}
for(let id of ["minPrice","maxPrice"])opts(id,range(75000,3000000,25000).map(n=>[n,short(n)]));
for(let id of ["minBuilt","maxBuilt"])opts(id,range(1800,2030,10).map(n=>[n,n]));
for(let id of ["minSize","maxSize"])opts(id,range(250,7000,250).map(n=>[n,num(n)+" sq ft"]));
opts("lot",range(1000,44000,1000).map(n=>[n,num(n)+" sq ft"]));opts("garage",range(200,1600,200).map(n=>[n,num(n)+" sq ft"]));
}
function val(q,k){return q[k]===""?null:Number(q[k])}
function exact(r,choice){return !choice||(r>=0&&(choice.startsWith("eq")?r===+choice.slice(2):r>=+choice.slice(2)))}
function min(r,v,w){return v==null||(r>=0&&r*w>=v)}function max(r,v,w){return v==null||(r>=0&&(r+1)*w<=v)}
function matching(r,q){return ["type","area","design"].every(k=>q[k]===""||r[I[k]]===+q[k])&&exact(r[I.beds],q.beds)&&exact(r[I.baths],q.baths)&&min(r[I.price],val(q,"minPrice"),25000)&&max(r[I.price],val(q,"maxPrice"),25000)&&min(r[I.built],val(q,"minBuilt"),10)&&max(r[I.built],val(q,"maxBuilt"),10)&&min(r[I.size],val(q,"minSize"),250)&&max(r[I.size],val(q,"maxSize"),250)&&min(r[I.lot],val(q,"lot"),1000)&&min(r[I.garage],val(q,"garage"),200)}
function state(){return Object.fromEntries(fields.map(id=>[id,$(id).value]))}
function setState(q){for(let k of fields)$(k).value=q[k]??""}
function median(rows){let a=rows.map(r=>r[I.price]).filter(n=>n>=0).sort((a,b)=>a-b);return a.length?((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2+.5)*25000:null}
function sum(rows,col){return rows.reduce((n,r)=>n+r[col],0)}
function grouped(rows,col){let m=new Map();for(let r of rows){let k=r[col];if(!m.has(k))m.set(k,[]);m.get(k).push(r)}return m}
function stats(rows){return {rows,n:rows.length,price:median(rows),sales:sum(rows,I.sales),five:sum(rows,I.five)}}
function description(q){return fields.filter(k=>q[k]!=="").map(k=>{let s=$(k),t=s.options[s.selectedIndex].text;return {type:t,beds:"Beds: "+t,baths:"Baths: "+t,area:t,minPrice:"Value from "+t,maxPrice:"Value under "+t,minBuilt:"Built from "+t,maxBuilt:"Built before "+t,design:t,minSize:"Size ≥ "+t,maxSize:"Size under "+t,lot:"Lot ≥ "+t,garage:"Garage/carport ≥ "+t}[k]}).join(" · ")||"All known residential housing stock"}
function error(msg){$("error").textContent=msg;$("error").hidden=!msg}
function update(refit=true){let q=state();for(let [a,b] of [["minPrice","maxPrice"],["minBuilt","maxBuilt"],["minSize","maxSize"]])if(q[a]&&q[b]&&+q[a]>=+q[b]){error("The lower limit must be less than the upper limit.");return}
error("");current=DATA.rows.filter(r=>matching(r,q));const p=stats(current),n=current.length;let ranked=[...grouped(current,I.area)].filter(([i])=>i!==0).sort((a,b)=>b[1].length-a[1].length);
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
function popup(g){let a=g.rows;return '<div class="parcel-popup"><strong>'+num(g.n)+' matching '+(g.n===1?'home':'homes')+'</strong><p>'+esc([...new Set(a.map(r=>DATA.types[r[I.type]]))].join(" / "))+'</p><dl><dt>Bedrooms</dt><dd>'+span(a,I.beds,1,num)+'</dd><dt>Bathroom rooms</dt><dd>'+span(a,I.baths,1,num)+'</dd><dt>Built era</dt><dd>'+span(a,I.built,10,n=>n+"s")+'</dd><dt>Modeled value band</dt><dd>'+span(a,I.price,25000,short,true)+'</dd><dt>2026 closings</dt><dd>'+num(g.sales)+'</dd><dt>2022–26 closings</dt><dd>'+num(g.five)+'</dd></dl><small>Approximate stock data. Shared footprints can represent multiple units. No street addresses or MLS identifiers displayed.</small></div>'}
function renderMap(refit){let groups=[...grouped(current,I.geom)].filter(([id])=>id>=0&&GEOM[id]).map(([id,rows])=>({id,...stats(rows)})),mapped=groups.reduce((s,g)=>s+g.n,0),metric=$("mapMetric").value==="count"?"n":$("mapMetric").value,values=groups.map(g=>g[metric]).filter(n=>n!=null),lo=values.length?Math.min(...values):0,hi=values.length?Math.max(...values):0;
$("mapTotal").textContent=num(groups.length)+" parcel footprints · "+num(mapped)+" mapped homes";$("legendLow").textContent=values.length?(metric==="price"?short(lo):num(lo)):"No data";$("legendHigh").textContent=values.length?(metric==="price"?short(hi):num(hi)):"";
document.querySelector(".map-note").textContent="Select any highlighted footprint for rounded home information. "+(current.length>mapped?num(current.length-mapped)+" matching homes could not be mapped. ":"")+"Shared parcel footprints may contain multiple homes. No individual street addresses displayed.";
if(!map)return;map.invalidateSize();layer.clearLayers();map.closePopup();bounds=L.latLngBounds();for(let g of groups){let style={color:"#5b4b2b",weight:.65,fillColor:color(g[metric],lo,hi),fillOpacity:.9,smoothFactor:.5},p=L.polygon(decode(GEOM[g.id]),style).addTo(layer);bounds.extend(p.getBounds());p.bindPopup(()=>popup(g),{maxWidth:300})}
if(refit)fitMap();
}
function fitMap(){if(!map)return;if(bounds&&bounds.isValid())map.fitBounds(bounds,{padding:[18,18],maxZoom:17});else map.setView([40.165,-105.118],12)}
function parsePrice(x){let m=x.match(/\$?\s*([\d,.]+)\s*(k|m|million|thousand)?/i);if(!m)return null;return +m[1].replace(/,/g,"")*(m[2]?/^k|thousand$/i.test(m[2])?1000:1000000:1)}
function parseQuestion(t){let q={},x=t.toLowerCase().trim(),notes=[];if(/\b(detached|single[- ]family)\b/.test(x))q.type="0";else if(/\b(attached|condo|townhome|townhouse)s?\b/.test(x))q.type="1";else if(/\bmanufactured\b/.test(x))q.type="2";
for(let [k,re] of [["beds",/(\d+)\s*(\+|or more)?\s*(?:bedrooms?|beds?|br)\b/],["baths",/(\d+)\s*(\+|or more)?\s*(?:bathrooms?|baths?|ba)\b/]]){let m=x.match(re);if(m)q[k]=(m[2]||/at least\s+\d+/.test(x.slice(Math.max(0,m.index-12),m.index+m[0].length))?"ge":"eq")+m[1]}
let p=x.match(/(?:under|below|less than|up to|max(?:imum)?)\s*\$?\s*([\d,.]+\s*(?:million|thousand|[km])?)/);if(p){let v=parsePrice(p[1]);if(v>=75000&&v<=3000000){let b=Math.floor(v/25000)*25000;q.maxPrice=String(b);if(b!==v)notes.push("Budget rounded down to the nearest $25K band.")}}
p=x.match(/(?:over|above|more than|at least|min(?:imum)?)\s*\$\s*([\d,.]+\s*(?:million|thousand|[km])?)/);if(p){let v=parsePrice(p[1]);if(v>=75000&&v<=3000000)q.minPrice=String(Math.ceil(v/25000)*25000)}
let era=x.match(/(?:pre[- ]?|before\s+)(\d{2}|\d{4})(?:['’]?s)?\b/);if(era){let y=+era[1];if(y<100)y+=1900;if(y>=1800&&y<=2030){q.maxBuilt=String(Math.floor(y/10)*10);if(y%10)notes.push("Construction period rounded to full decades.")}}
else{era=x.match(/(?:after|since|from|built in or after)\s+(18\d\d|19\d\d|20\d\d)/);if(era){let y=+era[1];q.minBuilt=String(Math.ceil(y/10)*10);if(y%10)notes.push("Construction period rounded to full decades.")}else{era=x.match(/\b(18\d0|19\d0|20\d0|[2-9]0)['’]?s\b/);if(era){let y=+era[1];if(y<100)y+=1900;q.minBuilt=String(y);q.maxBuilt=String(y+10)}}}
if(/\branch(?:es)?\b|one[- ]story/.test(x))q.design="1";else if(/\bsplit[- ]level\b/.test(x))q.design="3";else if(/\bbi[- ]level\b/.test(x))q.design="4";else if(/\bpatio home\b/.test(x))q.design="7";else if(/\b(two|2)[- ]story\b/.test(x))q.design="2";
let candidates=DATA.areas.map((name,i)=>({i,name:name.toLowerCase()})).filter(a=>a.i&&x.includes(a.name));if(candidates.length)q.area=String(candidates.sort((a,b)=>b.name.length-a.name.length)[0].i);
if(!Object.keys(q).length){$("questionHelp").textContent="I couldn't identify a supported filter. Try beds, baths, budget, built decade or home type, or use the filters below.";return}
setState(q);$("questionHelp").textContent="Interpreted the supported criteria below. Verify your filters; other words may not have been recognized. "+notes.join(" ");update();
}
async function unpack(s){const bytes=Uint8Array.from(atob(s),x=>x.charCodeAt(0));return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json()}
async function init(){try{let [d,...chunks]=await Promise.all([unpack(window.FINDER_STOCK_PACKED),...window.FINDER_GEOMETRY.map(unpack)]);DATA=d;for(let c of chunks)for(let i=0;i<c.geometries.length;i++)GEOM[c.start+i]=c.geometries[i];if(DATA.schema!=="stock-1"||DATA.n!==DATA.rows.length||GEOM.length!==DATA.geometryCount)throw Error("Data check failed");
populate();$("loading").hidden=true;$("totalStock").textContent=num(DATA.n);$("results").hidden=false;
if(window.L){map=L.map("map",{scrollWheelZoom:false,preferCanvas:true,maxZoom:19}).setView([40.165,-105.118],12);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,maxNativeZoom:16,attribution:"&copy; OpenStreetMap contributors"}).addTo(map);layer=L.layerGroup().addTo(map)}else{$("map").textContent="Map tiles are unavailable. The filters and neighborhood results still work."}
setState(presets.seventies);update();
$("filterForm").addEventListener("submit",e=>{e.preventDefault();update()});$("questionForm").addEventListener("submit",e=>{e.preventDefault();parseQuestion($("question").value)});document.querySelectorAll("[data-preset]").forEach(b=>b.addEventListener("click",()=>{setState(presets[b.dataset.preset]);$("question").value="";$("questionHelp").textContent="Preset applied. You can refine the filters or ask another question.";update()}));
$("reset").onclick=()=>{setState({});$("question").value="";update()};$("fit").onclick=fitMap;$("mapMetric").onchange=()=>renderMap(false);$("rankSort").onchange=renderRanking;$("showAll").onclick=()=>{allRanks=!allRanks;renderRanking()};$("ranking").onclick=e=>{let b=e.target.closest("button[data-area]");if(b){$("area").value=b.dataset.area;update()}};
}catch(e){console.error(e);$("loading").hidden=false;$("loading").textContent="The housing stock data could not be loaded. Please refresh the page or try a current browser.";}}
document.addEventListener("DOMContentLoaded",init);
