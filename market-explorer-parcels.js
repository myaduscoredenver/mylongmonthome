"use strict";
const $=id=>document.getElementById(id);
const fields=["from","to","type","area","sub","minPrice","maxPrice","beds","baths","minSize","maxSize","minBuilt","maxBuilt","lot","garage","dom","season","outcome"];
const I={year:0,month:1,type:2,area:3,sub:4,parcel:5,beds:6,baths:7,built:8,size:9,lot:10,price:11,dom:12,outcome:13,garage:14,n:15};
const MTH=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const fmtN=n=>Math.round(n).toLocaleString("en-US");
// Explicit formatters avoid operator precedence or misleading precision.
const dollars=n=>n==null?"—":"$"+fmtN(Math.round(n/1000)*1000);
const priceLabel=n=>n==null?"—":(n>=1e6?"$"+(n/1e6).toFixed(3).replace(/0+$/,"").replace(/\.$/,"")+"M":"$"+fmtN(n/1000)+"K");
const pct=n=>n==null?"—":Math.round(n)+"%";
const esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const total=arr=>arr.reduce((s,r)=>s+r[I.n],0);
const range=(a,b,step)=>Array.from({length:Math.floor((b-a)/step)+1},(_,i)=>a+i*step);
let DATA=null,GEOMETRIES=[],current=[],currentState={},map=null,layer=null,visibleBounds=[],allRanks=false,ready=false,trendGroups=[];
const presets={
 starter:{type:"0",maxPrice:"500000",beds:"3"},
 attached:{type:"1",maxPrice:"450000"},
 large:{type:"0",maxPrice:"700000",beds:"4"},
 historic:{type:"0",maxBuilt:"1950"},
 fast:{dom:"30"},
 recent:{season:"q4"},
 compare:{from:"2020",to:"2026"}
};
function options(id,values,empty,format=x=>String(x)){const sel=$(id);sel.replaceChildren();if(empty!==null)sel.add(new Option(empty,""));for(const value of values)sel.add(new Option(format(value),String(value)))}
function populate(){
 for(const id of ["from","to"]){options(id,range(2000,2026,1).reverse(),null);$(id).value="2026";}
 for(const id of ["minPrice","maxPrice"])options(id,[...range(100000,1500000,25000),...range(1600000,3000000,100000)],"Any",priceLabel);
 for(const id of ["beds","baths"])options(id,range(1,6,1),"Any",v=>v+" or more");
 for(const id of ["minSize","maxSize"])options(id,range(500,6000,250),"Any",v=>fmtN(v)+" sq ft");
 for(const id of ["minBuilt","maxBuilt"])options(id,range(1850,2030,10),"Any");
 options("lot",range(1000,20000,1000),"Any",v=>fmtN(v)+"+ sq ft");
 options("garage",range(1,4,1),"Any",v=>v+" or more");
 options("dom",range(10,180,10),"Any",v=>"Under "+v+" days");
 for(const [id,key,placeholder] of [["area","areas","All Longmont areas"],["sub","subdivisions","Any subdivision"]]){
  const sel=$(id);sel.replaceChildren(new Option(placeholder,""));
  DATA[key].forEach((name,index)=>sel.add(new Option(name,String(index))));
 }
}
function state(){return Object.fromEntries(fields.map(k=>[k,$(k).value]))}
function apply(values={}){for(const k of fields){const v=String(values[k]??(k==="from"||k==="to"?"2026":""));$(k).value=[...$(k).options].some(x=>x.value===v)?v:(k==="from"||k==="to"?"2026":"")}}
function validate(q){if(+q.from>+q.to)return "Choose a first closing year that is no later than the last year.";for(const [a,b,name] of [["minPrice","maxPrice","sale price"],["minSize","maxSize","home size"],["minBuilt","maxBuilt","construction year"]])if(q[a]&&q[b]&&+q[a]>=+q[b])return "The lower "+name+" limit must be below the upper limit.";return ""}
function bandTest(v,lo,hi,width){return (!lo||(v>=0&&v*width>=+lo))&&(!hi||(v>=0&&v*width<+hi))}
function match(r,q){
 const year=2000+r[I.year];if(year<+q.from||year>+q.to)return false;
 if(q.type!==""&&r[I.type]!==+q.type)return false;
 if(q.season&&(q.season.startsWith("q")?Math.ceil(r[I.month]/3)!==+q.season[1]:r[I.month]!==+q.season))return false;
 if(q.area!==""&&r[I.area]!==+q.area)return false;
 if(q.sub!==""&&r[I.sub]!==+q.sub)return false;
 if(!bandTest(r[I.price],q.minPrice,q.maxPrice,25000)||!bandTest(r[I.size],q.minSize,q.maxSize,250)||!bandTest(r[I.built],q.minBuilt,q.maxBuilt,10))return false;
 if(q.beds&&r[I.beds]<+q.beds||q.baths&&r[I.baths]<+q.baths||q.lot&&(r[I.lot]<0||r[I.lot]*1000<+q.lot)||q.garage&&r[I.garage]<+q.garage||q.dom&&(r[I.dom]<0||r[I.dom]*10>=+q.dom))return false;
 if(q.outcome!==""&&r[I.outcome]!==+q.outcome)return false;
 return true;
}
function weightedMedian(rows,access,minimum=5){
 const vs=[];let n=0;
 for(const r of rows){const v=access(r);if(v==null||!Number.isFinite(v))continue;vs.push([v,r[I.n]]);n+=r[I.n];}
 if(n<minimum)return null;
 vs.sort((a,b)=>a[0]-b[0]);const lo=Math.floor((n-1)/2),hi=Math.floor(n/2);let cum=0,l=null,h=null;
 for(const [val,count] of vs){cum+=count;if(l===null&&cum>lo)l=val;if(cum>hi){h=val;break;}}return(l+h)/2;
}
const midpoint=(v,w)=>v<0?null:(v+.5)*w;
function stats(rows){
 const count=total(rows);if(count<5)return {count,price:null,dom:null,psf:null,above:null,below:null,medSize:null};
 let validList=0,above=0,below=0,priceN=0,domN=0,psfN=0;
 for(const r of rows){const n=r[I.n];if(r[I.outcome]>=0){validList+=n;if(r[I.outcome]===2)above+=n;if(r[I.outcome]===0)below+=n}if(r[I.price]>=0)priceN+=n;if(r[I.dom]>=0)domN+=n;if(r[I.price]>=0&&r[I.size]>=0)psfN+=n}
 return {count,price:weightedMedian(rows,r=>midpoint(r[I.price],25000)),dom:weightedMedian(rows,r=>midpoint(r[I.dom],10)),psf:weightedMedian(rows,r=>r[I.price]<0||r[I.size]<0?null:midpoint(r[I.price],25000)/midpoint(r[I.size],250)),medSize:weightedMedian(rows,r=>midpoint(r[I.size],250)),above:validList>=5?above/validList*100:null,below:validList>=5?below/validList*100:null,priceN,domN,psfN,validList};
}
function group(rows,col){const by=new Map();for(const r of rows){const k=r[col];if(!by.has(k))by.set(k,[]);by.get(k).push(r)}return by}
function question(q){
 const base=q.type==="0"?"detached houses":q.type==="1"?"attached homes":"homes";
 const attrs=[q.beds?q.beds+"+ bedrooms":"",q.baths?q.baths+"+ bathrooms":"",q.minSize?fmtN(+q.minSize)+"+ total sq ft":"",q.maxSize?"under "+fmtN(+q.maxSize)+" total sq ft":"",q.minBuilt?"built in "+q.minBuilt+" or later":"",q.maxBuilt?"built before "+q.maxBuilt:"",q.lot?fmtN(+q.lot)+"+ sq ft lots":"",q.garage?q.garage+"+ garage spaces":""].filter(Boolean);
 const terms=[q.minPrice&&q.maxPrice?"from "+priceLabel(+q.minPrice)+" to under "+priceLabel(+q.maxPrice):q.minPrice?"at or above "+priceLabel(+q.minPrice):q.maxPrice?"under "+priceLabel(+q.maxPrice):"",q.dom?"in under "+q.dom+" days":"",q.outcome==="2"?"above asking":q.outcome==="1"?"at asking":q.outcome==="0"?"below asking":""].filter(Boolean);
 const area=q.area!==""?" in "+DATA.areas[+q.area]:" in Longmont",sub=q.sub!==""?" / "+DATA.subdivisions[+q.sub]:"",period=q.from===q.to?q.from:q.from+"–"+q.to;
 const season=q.season?" during "+$("season").selectedOptions[0].textContent:"";
 return "Where did "+base+(attrs.length?" with "+attrs.join(", "):"")+" sell"+(terms.length?" "+terms.join(", "):"")+area+sub+" in "+period+season+"?";
}
function displaySummary(rows,q){
 const s=stats(rows),base=total(DATA.rows.filter(r=>r[I.year]+2000>=+q.from&&r[I.year]+2000<=+q.to));
 $("question").textContent=question(q);$("mCount").textContent=fmtN(s.count);$("mShare").textContent=base?Math.round(s.count/base*100)+"% of recorded closings in selected year(s)":"No sale records in this period";
 $("mPrice").textContent=dollars(s.price);$("mDom").textContent=s.dom==null?"—":fmtN(s.dom)+" days";$("mPsf").textContent=s.psf==null?"—":"$"+fmtN(s.psf);
 $("mPriceDetail").textContent=s.priceN?"Based on "+fmtN(s.priceN)+" reported prices":"Based on price bands";
 $("mDomDetail").textContent=s.domN?"Based on "+fmtN(s.domN)+" reported market times":"Reported MLS days on market";
 $("mPsfDetail").textContent=s.psfN?"Based on "+fmtN(s.psfN)+" valid price/size records":"Reported total area";
 if(!s.count)$("summaryText").textContent="No recorded closings match every filter. Try widening your budget, time period or home characteristics.";
 else if(s.count<5)$("summaryText").textContent="Fewer than five matching closings. Aggregate median statistics are withheld, but mapped parcels are shown where available.";
 else $("summaryText").textContent=fmtN(s.count)+" recorded closings match your question. "+(s.price===null?"Too few valid prices to calculate a median.":"The approximate median sale price was "+dollars(s.price)+".")+(s.dom===null?"":" The approximate median market time was "+fmtN(s.dom)+" days.");
 $("extraStats").innerHTML=s.count>=5?'<span><strong>'+esc(s.medSize==null?"—":fmtN(s.medSize)+" sq ft")+'</strong> approx. median total size</span><span><strong>'+esc(pct(s.above))+'</strong> above list</span><span><strong>'+esc(pct(s.below))+'</strong> below list</span><span>Data through Dec 31, 2026</span>':'<span>At least five matching sales are required for detailed statistics.</span>';
}
function renderRank(){
 const kind=$("rankBy").value,labels=kind==="area"?DATA.areas:DATA.subdivisions,col=kind==="area"?I.area:I.sub;
 const sort=$("rankSort").value;
 let groups=[...group(current,col)].map(([id,rows])=>({id,name:labels[id]||"Unclassified",...stats(rows)})),suppressed=groups.filter(g=>g.count<5).reduce((n,g)=>n+g.count,0);
 groups=groups.filter(g=>g.count>=5);
 const val=g=>g[sort];
 groups.sort((a,b)=>sort==="count"?b.count-a.count:sort==="above"?(b.above??-1)-(a.above??-1):(val(a)??Infinity)-(val(b)??Infinity));
 const max=Math.max(1,...groups.map(g=>g.count));
 const showing=allRanks?groups:groups.slice(0,12);$("rankLabel").textContent=kind==="area"?"Market area":"MLS subdivision";
 $("rankBody").innerHTML=showing.length?showing.map(g=>'<tr><td><button type="button" data-group="'+g.id+'" title="Filter to '+esc(g.name)+'">'+esc(g.name)+'</button><span class="mini-bar"><i style="width:'+Math.round(g.count/max*100)+'%"></i></span></td><td>'+fmtN(g.count)+'</td><td>'+esc(dollars(g.price))+'</td><td>'+esc(g.dom==null?"—":fmtN(g.dom)+"d")+'</td><td>'+esc(pct(g.above))+'</td></tr>').join(""):'<tr><td colspan="5">No groups with at least five matching closings.</td></tr>';
 $("rankFoot").textContent="Showing "+showing.length+" of "+groups.length+" eligible groups. "+(suppressed?fmtN(suppressed)+" closings belong to groups with fewer than five matches. ":"")+"Select a group to narrow your question.";
 $("showAll").hidden=groups.length<=12;$("showAll").textContent=allRanks?"Show top 12":"Show all";
 $("rankBody").querySelectorAll("[data-group]").forEach(btn=>btn.addEventListener("click",()=>{$(kind).value=btn.dataset.group;clearPresets();run(true);}));
}
function initializeMap(){
 if(!window.L){$("map").innerHTML='<p class="loading">Basemap unavailable. Geographic counts remain available in the neighborhood table.</p>';return;}
 map=L.map("map",{scrollWheelZoom:false,zoomControl:true,attributionControl:true,preferCanvas:true,maxZoom:19}).setView([40.165,-105.118],12);
 L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,maxNativeZoom:16,attribution:"&copy; OpenStreetMap contributors"}).addTo(map);
 layer=L.layerGroup().addTo(map);
}
// Source vertices are delta-encoded WGS84 rings rounded to six decimals.
function decodeParcel(geom){
 return geom.map(poly=>poly.map(ring=>{
  let x=-105250000,y=40100000;const pts=[];
  for(let i=0;i<ring.length;i+=2){x+=ring[i];y+=ring[i+1];pts.push([y/1e6,x/1e6]);}
  return pts;
 }));
}
function color(v,lo,hi){
 const t=hi===lo?.55:Math.max(0,Math.min(1,(v-lo)/(hi-lo)));
 const stops=[[224,163,53],[168,97,32],[49,87,70]],a=t<.5?0:1,b=t<.5?t*2:(t-.5)*2;
 return "rgb("+stops[a].map((v,i)=>Math.round(v+(stops[a+1][i]-v)*b)).join(",")+")";
}
function parcelStats(rows){
 const count=total(rows);let valid=0,above=0;
 for(const r of rows)if(r[I.outcome]>=0){valid+=r[I.n];if(r[I.outcome]===2)above+=r[I.n]}
 return {count,price:weightedMedian(rows,r=>midpoint(r[I.price],25000),1),dom:weightedMedian(rows,r=>midpoint(r[I.dom],10),1),above:valid?above/valid*100:null,valid};
}
function bands(rows,col,width,format){
 const vals=rows.map(r=>r[col]).filter(v=>v>=0);
 if(!vals.length)return "Not reported";
 const lo=Math.min(...vals)*width,hi=(Math.max(...vals)+1)*width;
 return format(lo)+" to under "+format(hi);
}
function parcelPopup(g){
 const years=g.rows.map(r=>r[I.year]+2000),minYear=Math.min(...years),maxYear=Math.max(...years);
 const period=minYear===maxYear?String(minYear):minYear+"–"+maxYear;
 const priceRange=bands(g.rows,I.price,25000,priceLabel);
 const timeRange=bands(g.rows,I.dom,10,n=>fmtN(n)+" days");
 let type=new Set(g.rows.map(r=>r[I.type]));let kind=type.size>1?"Detached & attached":type.has(0)?"Detached":"Attached";
 const above=g.above==null?"Not reported":pct(g.above);
 return '<div class="parcel-popup"><strong>Matching parcel</strong><p>'+fmtN(g.count)+(g.count===1?' recorded sale':' recorded sales')+' · '+esc(period)+'</p><dl><dt>Property type</dt><dd>'+esc(kind)+'</dd><dt>Sale price band'+(g.count>1?'s':'')+'</dt><dd>'+esc(priceRange)+'</dd><dt>Market time band'+(g.count>1?'s':'')+'</dt><dd>'+esc(timeRange)+'</dd><dt>Above list</dt><dd>'+esc(above)+'</dd></dl><small>Grouped, rounded data. Shared condominium or townhome footprints may represent multiple units. No street address or MLS identifier displayed.</small></div>';
}
function renderMap(refit=false){
 const metric=$("mapMetric").value,by=group(current,I.parcel);
 const entries=[...by].filter(([k])=>k>=0&&GEOMETRIES[k]).map(([id,rows])=>({id,rows,...parcelStats(rows)}));
 const mapped=entries.reduce((n,g)=>n+g.count,0),unmapped=total(current)-mapped;
 $("mapTotal").textContent=fmtN(entries.length)+" parcels · "+fmtN(mapped)+" mapped sales";
 const values=entries.map(x=>x[metric]).filter(x=>x!=null),lo=values.length?Math.min(...values):0,hi=values.length?Math.max(...values):0;
 const format=metric==="count"?n=>fmtN(n)+(n===1?" sale":" sales"):metric==="price"?dollars:metric==="above"?pct:n=>fmtN(n)+" days";
 $("legendLow").textContent=values.length?format(lo):"No data";$("legendHigh").textContent=values.length?format(hi):"";
 const missing=entries.filter(g=>g[metric]==null).length;
 document.querySelector(".map-note").textContent=entries.length?"Zoom in and select any highlighted parcel for rounded sales information. "+(unmapped?fmtN(unmapped)+" matching closings could not be reliably mapped. ":"")+(missing?fmtN(missing)+" gray parcels lack data for this shading metric. ":"")+"Shared footprints may represent several units. No individual addresses shown.":"No matching parcel geography is available for these filters. Use the summary and neighborhood table or broaden your question.";
 if(!map||!layer)return;
 layer.clearLayers();map.closePopup();visibleBounds=[];
 for(const g of entries){
  const fill=g[metric]==null?"#888e84":color(g[metric],lo,hi),style={color:"#5a442b",weight:.9,fillOpacity:.9,fillColor:fill,smoothFactor:.5};
  const poly=L.polygon(decodeParcel(GEOMETRIES[g.id]),style).addTo(layer);
  const bounds=poly.getBounds();if(bounds.isValid())visibleBounds.push(bounds.getSouthWest(),bounds.getNorthEast());
  poly.bindPopup(parcelPopup(g),{maxWidth:300});
  poly.on("mouseover",()=>poly.setStyle({weight:2,color:"#322b20",fillOpacity:1}));
  poly.on("mouseout",()=>poly.setStyle(style));
 }
 if(refit&&visibleBounds.length>0)map.fitBounds(visibleBounds,{padding:[22,22],maxZoom:17});
 if(refit&&!visibleBounds.length)map.setView([40.165,-105.118],12);
}
function renderTrend(q){
 const one=q.from===q.to,groups=[];
 if(one){for(let m=1;m<=12;m++)groups.push({label:MTH[m-1],long:MTH[m-1]+" "+q.from,rows:current.filter(r=>r[I.month]===m)})}
 else{for(let y=+q.from;y<=+q.to;y++)groups.push({label:String(y),long:String(y),rows:current.filter(r=>r[I.year]+2000===y)})}
 trendGroups=groups.map(g=>({...g,...stats(g.rows)}));
 const max=Math.max(1,...trendGroups.map(g=>g.count));
 $("trendTitle").textContent=one?"Monthly closing pattern":"Annual closing pattern";
 $("trendCaption").textContent="Matching sales in "+(one?q.from:q.from+"–"+q.to)+". Select a bar to inspect its period.";
 $("trendGrid").style.minWidth=one?"480px":Math.max(480,trendGroups.length*36)+"px";
 $("trendGrid").innerHTML=trendGroups.map((g,i)=>'<button type="button" class="trend-col" data-trend="'+i+'" aria-label="'+esc(g.long)+': '+g.count+' closings"><span class="trend-val">'+fmtN(g.count)+'</span><span class="trend-bar" style="height:'+Math.max(1,g.count/max*145)+'px"></span><span class="trend-label">'+esc(g.label)+'</span></button>').join("");
 const show=(g)=>$("trendDetail").textContent=g.long+": "+fmtN(g.count)+" matching closings"+(g.price!=null?", approximate median sale price "+dollars(g.price):"")+(g.dom!=null?", median market time approximately "+fmtN(g.dom)+" days":"")+".";
 $("trendGrid").querySelectorAll("[data-trend]").forEach(b=>{const g=trendGroups[+b.dataset.trend];b.addEventListener("click",()=>show(g));b.addEventListener("focus",()=>show(g));b.addEventListener("mouseenter",()=>show(g))});
 const top=trendGroups.reduce((a,g)=>g.count>a.count?g:a,trendGroups[0]);show(top);
}
function syncUrl(q){const p=new URLSearchParams();for(const k of fields){if(q[k]!==""&&(q[k]!=="2026"||!(k==="from"||k==="to")))p.set(k,q[k]);}const query=p.toString();history.replaceState(null,"",location.pathname+(query?"?"+query:""))}
function clearPresets(){document.querySelectorAll(".preset").forEach(b=>{b.classList.remove("active");b.setAttribute("aria-pressed","false")})}
function run(scroll=false){
 if(!ready)return;const q=state(),msg=validate(q);
 $("error").hidden=!msg;$("error").textContent=msg;if(msg)return;
 currentState=q;current=DATA.rows.filter(r=>match(r,q));allRanks=false;
 displaySummary(current,q);renderRank();renderMap(true);renderTrend(q);syncUrl(q);
 if(scroll)$("answers").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
}
async function unpack(packed){
 const bytes=Uint8Array.from(atob(packed),x=>x.charCodeAt(0));
 return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
}
async function init(){
 try{
  if(!window.LONGMONT_PARCEL_SALES_PACKED||!window.LONGMONT_PARCEL_GEOMETRY?.length)throw Error("Parcel sales data did not load.");
  const [data,...chunks]=await Promise.all([unpack(window.LONGMONT_PARCEL_SALES_PACKED),...window.LONGMONT_PARCEL_GEOMETRY.map(unpack)]);
  DATA=data;GEOMETRIES=chunks.sort((a,b)=>a.start-b.start).flatMap(c=>c.geometries);
  delete window.LONGMONT_PARCEL_SALES_PACKED;delete window.LONGMONT_PARCEL_GEOMETRY;
  if(DATA.schema!=="parcel-1"||total(DATA.rows)!==DATA.n||DATA.asOf!=="2026-12-31"||GEOMETRIES.length!==DATA.geometryCount||DATA.rows.some(r=>r[I.parcel]>=GEOMETRIES.length))throw Error("Parcel sales data failed its integrity check.");
  populate();initializeMap();
  const url=new URLSearchParams(location.search),initial={};for(const k of fields)if(url.has(k))initial[k]=url.get(k);apply(initial);
  if(["minSize","maxSize","minBuilt","maxBuilt","lot","garage","dom","season","outcome"].some(k=>$(k).value))$("advanced").open=true;
  ready=true;$("run").disabled=false;$("share").disabled=false;run();
 }catch(err){console.error(err);$("question").textContent="Sales data could not load."; $("summaryText").textContent="Refresh the page, or visit the market report for the published year-end figures."; $("error").textContent="The explorer could not load in this browser. Try a recent Chrome, Edge, Firefox or Safari browser."; $("error").hidden=false;}
}
$("queryForm").addEventListener("submit",e=>{e.preventDefault();run(true)});
for(const k of fields)$(k).addEventListener("change",()=>{clearPresets();run()});
document.querySelectorAll(".preset").forEach(btn=>btn.addEventListener("click",()=>{if(!ready)return;clearPresets();btn.classList.add("active");btn.setAttribute("aria-pressed","true");apply(presets[btn.dataset.preset]);$("advanced").open=["historic","fast","recent"].includes(btn.dataset.preset);run(true)}));
$("reset").addEventListener("click",()=>{if(ready){clearPresets();apply();$("advanced").open=false;run()}});
$("mapMetric").addEventListener("change",()=>{if(ready)renderMap()});
$("fit").addEventListener("click",()=>{if(ready)renderMap(true)});
for(const id of ["rankBy","rankSort"])$(id).addEventListener("change",()=>{if(ready){allRanks=false;renderRank()}});
$("showAll").addEventListener("click",()=>{if(ready){allRanks=!allRanks;renderRank()}});
$("share").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(location.href);$("shareStatus").textContent="Link copied."; }catch{ $("shareStatus").textContent="Copy the URL from your browser’s address bar."; }});
init();
