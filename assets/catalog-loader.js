// Progressive metadata-first catalog loader with per-script IndexedDB code caching.
(() => {
  const indexPath=/^catalog-index\/part-\d{3,}-[a-f0-9]{16}\.json$/;
  const metadataPath=/^catalog\/part-\d{3,}-[a-f0-9]{16}\.json$/;
  const contentPath=/^catalog-content\/part-\d{3,}-[a-f0-9]{16}\.json$/;
  // Resolve catalog files relative to this script so both the domain root and
  // project subpaths (for example GitHub Pages /rcc/) work consistently.
  const loaderScriptUrl=typeof document!=='undefined'&&document.currentScript&&document.currentScript.src;
  const catalogBasePath=loaderScriptUrl
    ?loaderScriptUrl.replace(/\/assets\/catalog-loader\.js(?:[?#].*)?$/,'/')
    :(typeof location!=='undefined'?location.pathname.replace(/[^/]*$/,'/'):'/');
  const rootPath=file=>catalogBasePath+String(file).replace(/^\/+/, '');
  // Build Unicode property escapes dynamically so older WebViews can parse this file.
  const searchWordPattern=(()=>{
    try{return new RegExp('[^\\p{L}\\p{N}]+','gu');}
    catch{return /[^a-z0-9\u00c0-\u024f]+/g;}
  })();
  const normalizeSearch=value=>String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(searchWordPattern,' ').trim().slice(0,240);
  const cleanCodeForDisplay=code=>window.RCCCodeCleaner?.clean(String(code??''))??String(code??'');

  const localThumbnail=/^\/assets\/script-thumbnails\/[a-f0-9]{64}\.(?:webp|png|jpe?g)$/i;
  function safeThumbnailUrl(value){
    if(typeof value!=='string')return '';
    const candidate=value.trim();
    if(localThumbnail.test(candidate))return candidate;
    let url;
    try{url=new URL(candidate);}catch{return '';}
    if(url.protocol!=='https:')return '';
    const host=url.hostname.toLowerCase();
    if(host==='rbxcdn.com'||host.endsWith('.rbxcdn.com'))return url.href;
    if(host==='scriptblox.com'&&url.pathname.startsWith('/images/'))return url.href;
    if(host==='rscripts.net'&&/^\/assets\/(games|scripts)\//.test(url.pathname))return url.href;
    return '';
  }
  const indexParts=new Map();
  const metadataParts=new Map();
  const contentParts=new Map();
  const indexRequests=new Map();
  const indexData=new Map();
  const indexIdOwners=new Map();
  const metadataRequests=new Map();
  const contentRequests=new Map();
  const contentData=new Map();
  const MAX_MEMORY_CONTENT_PARTS=8;
  const metadataById=new Map();
  let manifestPromise=null;
  let detailManifestPromise=null;
  let initialPromise=null;
  let allIndexPromise=null;
  let databasePromise=null;
  let indexManifest=null;
  let facetPromise=null;
  let facetData=null;
  let legacyMode=false;
  let writesSincePrune=0;

  async function request(file,cache){
    const controller=typeof AbortController==='function'?new AbortController():null;
    let timer=null;
    try{
      const options={cache};
      if(controller)options.signal=controller.signal;
      const timeout=new Promise((_,reject)=>{
        timer=setTimeout(()=>{
          if(controller)controller.abort();
          reject(new Error('Tiempo de espera agotado al cargar '+file));
        },30000);
      });
      const response=await Promise.race([fetch(rootPath(file),options),timeout]);
      if(!response.ok)throw Error('Error '+response.status+': '+file);
      return await response.json();
    }finally{if(timer!==null)clearTimeout(timer);}
  }
  async function json(file){return request(file,'no-cache');}
  async function part(file){
    try{return await request(file,'force-cache');}
    catch{return request(file,'reload');}
  }
  function descriptorMap(descriptors,pattern,label){
    const map=new Map();
    if(!Array.isArray(descriptors))throw Error('Índice inválido: '+label);
    for(const entry of descriptors){
      if(!entry||!pattern.test(entry.file)||!Number.isInteger(entry.count)||entry.count<1||!Number.isInteger(entry.bytes)||entry.bytes<2||map.has(entry.file))throw Error('Descriptor de '+label+' inválido');
      map.set(entry.file,entry);
    }
    return map;
  }
  function normalizeMetadataRow(row){
    if(row?.platform==='roblox'&&row.compatibility?.verification==='source-imported')row.catalog_section='studio';
    if(row&&typeof row==='object'){
      row.thumbnail_url=safeThumbnailUrl(row.thumbnail_url||row.image);
      row.reference_image=safeThumbnailUrl(row.reference_image);
    }
    return row;
  }
  function normalizeIndexRow(row){
    if(!row||typeof row.id!=='string'||!row.id||typeof row.name!=='string'||!row.name||typeof row.platform!=='string'||typeof row.type!=='string'||typeof row.device!=='string')throw Error('Registro de índice inválido');
    row.thumbnail_url=safeThumbnailUrl(row.thumbnail_url||row.image);
    row.reference_image=safeThumbnailUrl(row.reference_image);
    if(typeof row.record_file!=='string'||!metadataPath.test(row.record_file)||(metadataParts.size&&!metadataParts.has(row.record_file)))throw Error('Referencia de metadatos inválida: '+row.id);
    if(row.content_file!=null&&(!contentPath.test(row.content_file)||(contentParts.size&&!contentParts.has(row.content_file))||typeof row.content_hash!=='string'||! /^[a-f0-9]{64}$/.test(row.content_hash)))throw Error('Referencia de código inválida: '+row.id);
    return row;
  }
  async function loadManifest(){
    if(manifestPromise)return manifestPromise;
    manifestPromise=(async()=>{
      let value;
      try{
        value=await json('catalog-index.json');
        legacyMode=false;
      }catch(error){
        // Compatibility window: before the generated index PR is merged, fall back
        // to only the first legacy metadata shard instead of downloading all shards.
        if(!String(error.message||error).includes('404'))throw error;
        const oldManifest=await json('scripts.json');
        if(oldManifest.format!=='rcc-catalog-v2'||!Array.isArray(oldManifest.parts)||!Array.isArray(oldManifest.content_parts))throw error;
        legacyMode=true;
        value={
          format:'rcc-catalog-index-legacy',
          total:oldManifest.total,
          initial_count:Math.min(50,oldManifest.parts[0]?.count||0),
          initial:oldManifest.parts[0],
          parts:oldManifest.parts.slice(1),
          record_parts:oldManifest.parts,
          content_parts:oldManifest.content_parts,
          facets:null
        };
      }
      const validFormat=value.format==='rcc-catalog-index-v1'||value.format==='rcc-catalog-index-legacy';
      const validInitial=value.initial&&Number.isInteger(value.initial_count)&&value.initial_count>0&&Number.isInteger(value.initial.count)&&value.initial.count>=value.initial_count&&(legacyMode?metadataPath.test(value.initial.file):indexPath.test(value.initial.file));
      if(!validFormat||!Number.isInteger(value.total)||value.total<1||!validInitial||!Number.isInteger(value.initial.bytes)||value.initial.bytes<2||!Array.isArray(value.parts))throw Error('Manifiesto del índice inválido');
      if(!legacyMode&&value.initial.count!==value.initial_count)throw Error('El índice inicial debe contener exactamente las fichas iniciales');
      indexManifest=value;
      const indexDescriptors=[value.initial,...value.parts];
      indexParts.clear();
      indexIdOwners.clear();
      for(const entry of indexDescriptors){
        const pattern=legacyMode?metadataPath:indexPath;
        if(!entry||!pattern.test(entry.file)||!Number.isInteger(entry.count)||entry.count<1||!Number.isInteger(entry.bytes)||entry.bytes<2||indexParts.has(entry.file))throw Error('Fragmento del índice inválido');
        indexParts.set(entry.file,entry);
      }
      if(indexDescriptors.reduce((sum,entry)=>sum+entry.count,0)!==value.total)throw Error('Total del índice inválido');
      if(!legacyMode&&value.initial.count!==value.initial_count)throw Error('Índice inicial inválido');
      metadataParts.clear();
      if(Array.isArray(value.record_parts)){
        for(const [key,item] of descriptorMap(value.record_parts,metadataPath,'metadatos'))metadataParts.set(key,item);
      }
      contentParts.clear();
      if(Array.isArray(value.content_parts)){
        for(const [key,item] of descriptorMap(value.content_parts,contentPath,'contenido'))contentParts.set(key,item);
      }
      if(!legacyMode&&(!value.facets||!value.facets.stats||value.facets.stats.total!==value.total))throw Error('Facetas del índice inválidas');
      if(!legacyMode&&value.facets_file!=='catalog-facets.json')throw Error('Referencia de facetas inválida');
      if(!legacyMode)pruneIndexCache().catch(()=>{});
      return value;
    })().catch(error=>{manifestPromise=null;indexManifest=null;throw error;});
    return manifestPromise;
  }

  async function fetchIndexPart(file,descriptor){
    if(indexData.has(file))return indexData.get(file);
    let promise=indexRequests.get(file);
    if(!promise){
      promise=(async()=>{
        let rows=legacyMode?null:await readCachedIndexPart(file,descriptor);
        const fromCache=Array.isArray(rows);
        if(!fromCache){
          rows=await part(file);
          if(!Array.isArray(rows)||rows.length!==descriptor.count)throw Error('Recuento del índice inválido: '+file);
        }
        const ids=new Set();
        const normalized=rows.map((row,index)=>{
          let item;
          if(legacyMode){
            if(!row||typeof row.id!=='string'||typeof row.name!=='string')throw Error('Registro antiguo inválido: '+file);
            metadataById.set(row.id,normalizeMetadataRow(row));
            const compatibility=row.compatibility||{};
            const catalogSection=row.platform==='roblox'&&compatibility.verification==='source-imported'?'studio':(row.catalog_section||'all');
            const description=String(row.description||'').replace(/\s+/g,' ').trim().slice(0,160);
            const search=normalizeSearch([row.name,row.game,row.platform,catalogSection,row.type,row.device,...(row.tags||[]),...(row.executors||[]),compatibility.runtime,compatibility.context,row.description].filter(Boolean).join(' '));
            item={...row,catalog_section:catalogSection,description,search,game_id:row.game_id||'',remote_loader:/loadstring|httpget/i.test(String(row.code||'')),record_file:file,original_order:index};
          }else{
            item=normalizeIndexRow(row);
          }
          if(ids.has(item.id))throw Error('ID duplicado en índice: '+item.id);
          ids.add(item.id);
          return item;
        });
        for(const item of normalized){
          const owner=indexIdOwners.get(item.id);
          if(owner&&owner!==file)throw Error('ID duplicado entre partes del índice: '+item.id);
        }
        for(const item of normalized)indexIdOwners.set(item.id,file);
        if(!legacyMode&&!fromCache)cacheIndexPart(file,descriptor,normalized);
        indexData.set(file,normalized);
        return normalized;
      })().finally(()=>indexRequests.delete(file));
      indexRequests.set(file,promise);
    }
    return promise;
  }

  async function loadInitial(){
    const manifest=await loadManifest();
    if(!initialPromise){
      initialPromise=fetchIndexPart(manifest.initial.file,manifest.initial).catch(error=>{initialPromise=null;throw error;});
    }
    return (await initialPromise).slice(0,manifest.initial_count);
  }

  async function loadRange(offset=0,limit=50){
    const manifest=await loadManifest();
    offset=Math.max(0,Math.floor(Number(offset)||0));
    limit=Math.max(1,Math.min(500,Math.floor(Number(limit)||50)));
    if(offset>=manifest.total)return [];
    const end=Math.min(manifest.total,offset+limit);
    const result=[];
    let cursor=0;
    const descriptors=[manifest.initial,...manifest.parts];
    for(const descriptor of descriptors){
      const partStart=cursor;
      const partEnd=cursor+descriptor.count;
      cursor=partEnd;
      if(partEnd<=offset||partStart>=end)continue;
      const rows=await fetchIndexPart(descriptor.file,descriptor);
      const from=Math.max(0,offset-partStart);
      const to=Math.min(rows.length,end-partStart);
      result.push(...rows.slice(from,to));
    }
    return result;
  }

  async function loadAllIndex({onProgress,onBatch}={}){
    const manifest=await loadManifest();
    if(allIndexPromise)return allIndexPromise;
    allIndexPromise=(async()=>{
      const firstPart=await fetchIndexPart(manifest.initial.file,manifest.initial);
      const all=firstPart.slice(0,manifest.initial_count);
      const seen=new Set(all.map(row=>row.id));
      if(legacyMode)for(const row of firstPart.slice(manifest.initial_count)){if(seen.has(row.id))throw Error('ID duplicado en índice: '+row.id);seen.add(row.id);all.push(row);}
      onProgress?.({loaded:all.length,total:manifest.total});
      if(all.length)onBatch?.({scripts:all,loaded:all.length,total:manifest.total,complete:all.length===manifest.total});
      for(let offset=0;offset<manifest.parts.length;offset+=3){
        // Keep request pressure modest for mobile browsers; each batch is rendered below.
        const batch=manifest.parts.slice(offset,offset+3);
        const values=await Promise.all(batch.map(entry=>fetchIndexPart(entry.file,entry)));
        for(const rows of values)for(const row of rows){
          if(seen.has(row.id))throw Error('ID duplicado en índice: '+row.id);
          seen.add(row.id);all.push(row);
        }
        onProgress?.({loaded:all.length,total:manifest.total});
        onBatch?.({scripts:all,loaded:all.length,total:manifest.total,complete:all.length===manifest.total});
      }
      if(all.length!==manifest.total)throw Error('Índice incompleto');
      return all;
    })().catch(error=>{allIndexPromise=null;throw error;});
    return allIndexPromise;
  }

  async function ensureDetailManifest(){
    if(metadataParts.size&&contentParts.size)return;
    if(detailManifestPromise)return detailManifestPromise;
    detailManifestPromise=(async()=>{
      const manifest=await json('scripts.json');
      if(manifest.format!=='rcc-catalog-v2'||!Array.isArray(manifest.parts)||!Array.isArray(manifest.content_parts))throw Error('Manifiesto completo del catálogo inválido');
      const nextMetadata=descriptorMap(manifest.parts,metadataPath,'metadatos');
      const nextContent=descriptorMap(manifest.content_parts,contentPath,'contenido');
      metadataParts.clear();
      for(const [key,item] of nextMetadata)metadataParts.set(key,item);
      contentParts.clear();
      for(const [key,item] of nextContent)contentParts.set(key,item);
    })().catch(error=>{
      detailManifestPromise=null;
      metadataParts.clear();
      contentParts.clear();
      throw error;
    });
    return detailManifestPromise;
  }

  async function loadFacets(){
    const manifest=await loadManifest();
    if(legacyMode||manifest.facets_file!=='catalog-facets.json')return {};
    if(facetData)return facetData;
    if(!facetPromise){
      facetPromise=json(manifest.facets_file).then(value=>{
        if(value.format!=='rcc-catalog-facets-v1')throw Error('Manifiesto de filtros inválido');
        for(const key of ['tags','executors','games','environments','verifications']){
          if(!Array.isArray(value[key]))throw Error('Faceta inválida: '+key);
        }
        facetData=value;
        return value;
      }).catch(error=>{facetPromise=null;throw error;});
    }
    return facetPromise;
  }

  async function fetchMetadataPart(file){
    const descriptor=metadataParts.get(file);
    if(!descriptor)throw Error('Fragmento de metadatos no declarado: '+file);
    let promise=metadataRequests.get(file);
    if(!promise){
      promise=part(file).then(rows=>{
        if(!Array.isArray(rows)||rows.length!==descriptor.count)throw Error('Recuento de metadatos inválido: '+file);
        for(const row of rows){
          if(!row||typeof row.id!=='string'||metadataById.has(row.id))continue;
          metadataById.set(row.id,normalizeMetadataRow(row));
        }
        return rows;
      }).finally(()=>metadataRequests.delete(file));
      metadataRequests.set(file,promise);
    }
    return promise;
  }

  async function loadMetadata(script){
    if(!script||typeof script.id!=='string')throw Error('Script inválido');
    if(script.__detailsLoaded===true)return script;
    await ensureDetailManifest();
    const cached=metadataById.get(script.id);
    if(cached){
      Object.assign(script,cached,{__detailsLoaded:true});
      return script;
    }
    const rows=await fetchMetadataPart(script.record_file);
    const record=rows.find(row=>row.id===script.id);
    if(!record)throw Error('No se encontró la ficha completa: '+script.id);
    if(record.content_file!==script.content_file||record.content_hash!==script.content_hash)throw Error('La ficha no coincide con el índice: '+script.id);
    Object.assign(script,record,{__detailsLoaded:true});
    return script;
  }

  function openDatabase(){
    if(!window.indexedDB)return Promise.resolve(null);
    if(databasePromise)return databasePromise;
    databasePromise=new Promise(resolve=>{
      let settled=false;
      const finish=value=>{if(settled)return;settled=true;resolve(value);};
      try{
        const opening=window.indexedDB.open('rcc-script-cache',2);
        opening.onupgradeneeded=()=>{
          const db=opening.result;
          if(!db.objectStoreNames.contains('scripts'))db.createObjectStore('scripts',{keyPath:'id'});
          if(!db.objectStoreNames.contains('indexParts'))db.createObjectStore('indexParts',{keyPath:'file'});
        };
        opening.onsuccess=()=>finish(opening.result);
        opening.onerror=()=>finish(null);
        opening.onblocked=()=>finish(null);
      }catch{finish(null);}
    });
    return databasePromise;
  }

  async function readCachedIndexPart(file,descriptor){
    try{
      const db=await openDatabase();
      if(!db||!db.objectStoreNames.contains('indexParts'))return null;
      return await new Promise(resolve=>{
        let result=null;
        try{
          const tx=db.transaction('indexParts','readonly');
          const request=tx.objectStore('indexParts').get(file);
          request.onsuccess=()=>{
            const cached=request.result;
            if(cached&&cached.count===descriptor.count&&cached.bytes===descriptor.bytes&&Array.isArray(cached.rows)&&cached.rows.length===descriptor.count)result=cached.rows;
          };
          tx.oncomplete=()=>resolve(result);
          tx.onerror=()=>resolve(null);
          tx.onabort=()=>resolve(null);
        }catch{resolve(null);}
      });
    }catch{return null;}
  }

  async function cacheIndexPart(file,descriptor,rows){
    try{
      const db=await openDatabase();
      if(!db||!db.objectStoreNames.contains('indexParts'))return;
      await new Promise(resolve=>{
        try{
          const tx=db.transaction('indexParts','readwrite');
          tx.objectStore('indexParts').put({file,count:descriptor.count,bytes:descriptor.bytes,rows,savedAt:Date.now()});
          tx.oncomplete=resolve;tx.onerror=resolve;tx.onabort=resolve;
        }catch{resolve();}
      });
    }catch{}
  }

  async function pruneIndexCache(){
    try{
      const db=await openDatabase();
      if(!db||!db.objectStoreNames.contains('indexParts'))return;
      const keep=new Set(indexParts.keys());
      await new Promise(resolve=>{
        try{
          const tx=db.transaction('indexParts','readwrite');
          const store=tx.objectStore('indexParts');
          const request=store.getAllKeys();
          request.onsuccess=()=>{
            for(const key of request.result||[])if(!keep.has(key))store.delete(key);
          };
          tx.oncomplete=resolve;tx.onerror=resolve;tx.onabort=resolve;
        }catch{resolve();}
      });
    }catch{}
  }

  async function readCachedCode(script){
    try{
      const db=await openDatabase();
      if(!db)return null;
      return await new Promise(resolve=>{
        let result=null;
        try{
          const tx=db.transaction('scripts','readwrite');
          const store=tx.objectStore('scripts');
          const request=store.get(script.id);
          request.onsuccess=()=>{
            const cached=request.result;
            if(cached&&cached.hash===script.content_hash&&typeof cached.code==='string'){
              result=cached.code;
              store.put({...cached,usedAt:Date.now()});
            }
          };
          tx.oncomplete=()=>resolve(result);
          tx.onerror=()=>resolve(null);
          tx.onabort=()=>resolve(null);
        }catch{resolve(null);}
      });
    }catch{return null;}
  }

  async function cacheCode(script,code){
    try{
      const db=await openDatabase();
      if(!db)return;
      await new Promise(resolve=>{
        try{
          const tx=db.transaction('scripts','readwrite');
          tx.objectStore('scripts').put({
            id:script.id,hash:script.content_hash,code,
            bytes:new TextEncoder().encode(code).byteLength,
            usedAt:Date.now()
          });
          tx.oncomplete=()=>resolve();
          tx.onerror=()=>resolve();
          tx.onabort=()=>resolve();
        }catch{resolve();}
      });
      writesSincePrune++;
      if(writesSincePrune>=40){writesSincePrune=0;pruneCache(db).catch(()=>{});}
    }catch{}
  }

  async function pruneCache(db){
    try{
      const rows=await new Promise(resolve=>{
        const tx=db.transaction('scripts','readonly');
        const req=tx.objectStore('scripts').getAll();
        req.onsuccess=()=>resolve(req.result||[]);
        req.onerror=()=>resolve([]);
      });
      let total=rows.reduce((sum,row)=>sum+(Number(row.bytes)||0),0);
      if(rows.length<=300&&total<=32*1024*1024)return;
      rows.sort((a,b)=>(a.usedAt||0)-(b.usedAt||0));
      const remove=[];
      while(remove.length<rows.length&&(rows.length-remove.length>250||total>24*1024*1024)){
        const row=rows[remove.length];
        if(!row)break;
        remove.push(row.id);
        total-=Number(row.bytes)||0;
      }
      if(!remove.length)return;
      await new Promise(resolve=>{
        const tx=db.transaction('scripts','readwrite');
        const store=tx.objectStore('scripts');
        for(const id of new Set(remove))store.delete(id);
        tx.oncomplete=resolve;tx.onerror=resolve;tx.onabort=resolve;
      });
    }catch{}
  }

  async function fetchContentPart(file,descriptor){
    if(contentData.has(file)){
      const cached=contentData.get(file);
      contentData.delete(file);contentData.set(file,cached);
      return cached;
    }
    let promise=contentRequests.get(file);
    if(!promise){
      promise=part(file).then(rows=>{
        if(!Array.isArray(rows)||rows.length!==descriptor.count)throw Error('Recuento de contenido inválido: '+file);
        const ids=new Set();
        for(const row of rows){
          if(!row||typeof row.id!=='string'||ids.has(row.id)||typeof row.code!=='string'||typeof row.hash!=='string'||! /^[a-f0-9]{64}$/.test(row.hash))throw Error('Contenido de script inválido: '+file);
          ids.add(row.id);
        }
        contentData.set(file,rows);
        while(contentData.size>MAX_MEMORY_CONTENT_PARTS)contentData.delete(contentData.keys().next().value);
        return rows;
      }).finally(()=>contentRequests.delete(file));
      contentRequests.set(file,promise);
    }
    return promise;
  }

  window.RCCCatalogLoader={
    async loadInitial(){return loadInitial();},
    async loadRange(offset,limit){return loadRange(offset,limit);},
    async loadAllIndex(options){return loadAllIndex(options);},
    async loadMetadata(script){return loadMetadata(script);},
    getManifest(){return loadManifest();},
    loadFacets(){return loadFacets()},
    async loadCode(script){
      if(!script||typeof script.id!=='string')throw Error('Script inválido');
      if(typeof script.code==='string'){const cleaned=cleanCodeForDisplay(script.code);if(cleaned!==script.code)script.code=cleaned;return cleaned;}
      if(!script.content_file)return '';
      const descriptor=contentParts.get(script.content_file);
      if(!descriptor)throw Error('El contenido de este script no está disponible en el índice.');
      const cached=await readCachedCode(script);
      if(cached!==null){const cleaned=cleanCodeForDisplay(cached);if(cleaned!==cached)await cacheCode(script,cleaned);return cleaned;}
      const rows=await fetchContentPart(script.content_file,descriptor);
      const entry=rows.find(row=>row.id===script.id);
      if(!entry||entry.hash!==script.content_hash)throw Error('No se pudo verificar el contenido de este script.');
      const cleaned=cleanCodeForDisplay(entry.code);
      await cacheCode(script,cleaned);
      return cleaned;
    },
    async clearLocalCache(){
      try{
        const db=await openDatabase();
        if(!db)return false;
        return await new Promise(resolve=>{
          const tx=db.transaction(['scripts','indexParts'],'readwrite');
          tx.objectStore('scripts').clear();
          tx.objectStore('indexParts').clear();
          tx.oncomplete=()=>resolve(true);
          tx.onerror=()=>resolve(false);
          tx.onabort=()=>resolve(false);
        });
      }catch{return false;}
    }
  };
})();
