/* Shared ranking for static hosting. No credentials or database keys in the client. */
let trendsRequest=null;
let trendsUpdatedAt=null;
let trendsWriteFailed=false;
function trendsEndpoint(){
  const url=new URL(window.RCCTrendsConfig.apiUrl,location.href);
  if(url.protocol!=='https:'&&!(url.hostname==='localhost'&&url.protocol==='http:'))throw Error('Endpoint inválido');
  return url.href;
}
async function trendsFetch(options={}){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),10000);
  try{
    const response=await fetch(trendsEndpoint(),{...options,credentials:'omit',cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error('Servicio no disponible');
    return await response.json();
  }finally{clearTimeout(timeout);}
}
function renderTrendsStatus(){
  const panel=document.getElementById('trendsStatus');
  if(!panel)return;
  panel.hidden=releaseView!=='trending';
  let message=trendStatus==='loading'?'Actualizando tendencias…':trendStatus==='error'?(trendsUpdatedAt?'No se pudo actualizar. Se muestra la última consulta de esta visita.':'No se pudo conectar con las tendencias. Pulsa Actualizar para reintentar.'):(trendsUpdatedAt?'Última consulta: '+trendsUpdatedAt.toLocaleTimeString('es')+'. Actualización automática cada minuto.':'');
  if(trendsWriteFailed)message+=' No se pudo registrar la última acción; el código sigue disponible.';
  const status=panel.querySelector('[role="status"]');
  const button=panel.querySelector('button');
  if(status)status.textContent=message;
  if(button)button.disabled=trendStatus==='loading';
}
function loadTrends(){
  if(trendsRequest)return trendsRequest;
  trendStatus='loading';renderTrendsStatus();
  trendsRequest=(async()=>{
    try{
      const data=await trendsFetch();
      if(!Array.isArray(data.items))throw Error('Respuesta inválida');
      const rows=data.items.filter(row=>typeof row.id==='string'&&[row.total,row.copies,row.downloads].every(n=>Number.isSafeInteger(n)&&n>=0)&&row.total===row.copies+row.downloads);
      trendCounts=Object.fromEntries(rows.map(row=>[row.id,row]));
      trendStatus='ready';trendsUpdatedAt=new Date();
    }catch{trendStatus='error';}
    finally{trendsRequest=null;if(releaseView==='trending')render();renderTrendsStatus();}
  })();
  return trendsRequest;
}
let trendsVisitorId;
function getTrendsVisitor(){
  if(trendsVisitorId)return trendsVisitorId;
  try{const saved=localStorage.getItem('rcc_trends_browser');if(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(saved||''))trendsVisitorId=saved;}catch{}
  trendsVisitorId ||= crypto.randomUUID();
  // Anonymous browser identifier only; the shared counts live in Supabase.
  try{localStorage.setItem('rcc_trends_browser',trendsVisitorId);}catch{}
  return trendsVisitorId;
}
async function recordCatalogAction(id,action){
  if(!id||!['copy','download'].includes(action))return;
  try{await trendsFetch({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action,visitorId:getTrendsVisitor()})});trendsWriteFailed=false;if(releaseView==='trending')await loadTrends();}
  catch{trendsWriteFailed=true;}
  renderTrendsStatus();
}
for(const [id,view] of [['trendingTab','trending']]){
  const tab=document.getElementById(id);
  if(tab)tab.onclick=()=>{selectSection('all',{view});if(view==='trending')loadTrends();};
}
(() => {
  const panel=document.createElement('section');panel.id='trendsStatus';panel.className='trends-status';panel.hidden=true;
  const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const button=document.createElement('button');button.type='button';button.className='btn btn-ghost';button.textContent='Actualizar tendencias';button.onclick=()=>loadTrends();
  panel.append(status,button);
  const anchor=document.getElementById('activeFilters');
  if(anchor)anchor.before(panel);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&releaseView==='trending')loadTrends();});
  window.addEventListener('online',()=>{if(releaseView==='trending')loadTrends();});
  setInterval(()=>{if(!document.hidden&&releaseView==='trending')loadTrends();},window.RCCTrendsConfig.refreshMs);
})();

(() => {
  const logo=document.getElementById('logoHome');
  if(!logo)return;
  logo.addEventListener('click',event=>{
    event.preventDefault();
    if(typeof selectSection==='function')selectSection('all');
    if(typeof closeSidebar==='function')closeSidebar();
    window.scrollTo({top:0,behavior:'instant'});
    history.replaceState(null,'',location.pathname);
    document.getElementById('heroTitle')?.focus({preventScroll:true});
  });
})();
