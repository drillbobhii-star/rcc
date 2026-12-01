// Fast metadata-first catalog loader with per-script IndexedDB caching.
(() => {
  const partPath=/^catalog\\/part-\\d{3,}-[a-f0-9]{16}\\.json$/;
  const contentPartPath=/^catalog-content\\/part-\\d{3,}-[a-f0-9]{16}\\.json$/;
  const rootPath=file=>'/'+file.replace(/^\\/+/, '');
  const contentParts=new Map();
  const contentRequests=new Map();
  let databasePromise=null;
  let writesSincePrune=0;

  async function request(file,cache){
    const response=await fetch(rootPath(file),{cache,signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error(`Error ${response.status}: ${file}`);
    return response.json();
  }
  async function json(file){return request(file,'no-cache');}
  async function part(file){
    try{return await request(file,'force-cache');}
    catch{return request(file,'reload');}
  }
  function normalizeRow(row){
    // Older archive imports mislabeled Roblox Studio libraries as game scripts.
    if(row?.platform==='roblox'&&row.compatibility?.verification==='source-imported')row.catalog_section='studio';
    return row;
  }
  const pause=()=>new Promise(resolve=>{
    if(window.requestIdleCallback)window.requestIdleCallback(resolve,{timeout:300});
    else setTimeout(resolve,16);
  });

  function openDatabase(){
    if(!window.indexedDB)return Promise.resolve(null);
    if(databasePromise)return databasePromise;
    databasePromise=new Promise(resolve=>{
      let settled=false;
      const finish=value=>{if(settled)return;settled=true;resolve(value);};
      try{
        const opening=window.indexedDB.open('rcc-script-cache',1);
        opening.onupgradeneeded=()=>{
          const db=opening.result;
          if(!db.objectStoreNames.contains('scripts'))db.createObjectStore('scripts',{keyPath:'id'});
        };
        opening.onsuccess=()=>finish(opening.result);
        opening.onerror=()=>finish(null);
        opening.onblocked=()=>finish(null);
      }catch{finish(null);}
    });
    return databasePromise;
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
            id:script.id,
            hash:script.content_hash,
            code,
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
      while(rows.length-remove.length>250&&total>24*1024*1024){
        const row=rows[remove.length];
        if(!row)break;
        remove.push(row.id);
        total-=Number(row.bytes)||0;
      }
      if(rows.length-remove.length>300){
        for(const row of rows.slice(remove.length,rows.length-250))remove.push(row.id);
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
    let promise=contentRequests.get(file);
    if(!promise){
      promise=part(file).then(rows=>{
        if(!Array.isArray(rows)||rows.length!==descriptor.count)throw Error('Recuento de contenido inválido: '+file);
        const ids=new Set();
        for(const row of rows){
          if(!row||typeof row.id!=='string'||ids.has(row.id)||typeof row.code!=='string'||typeof row.hash!=='string'||! /^[a-f0-9]{64}$/.test(row.hash))throw Error('Contenido de script inválido: '+file);
          ids.add(row.id);
        }
        return rows;
      }).finally(()=>contentRequests.delete(file));
      contentRequests.set(file,promise);
    }
    return promise;
  }

  window.RCCCatalogLoader={
    async load({onProgress,onBatch}={}){
      const manifest=await json('scripts.json');
      const legacy=manifest.format==='rcc-catalog-v1';
      const modern=manifest.format==='rcc-catalog-v2';
      if((!legacy&&!modern)||!Array.isArray(manifest.parts)||!Number.isInteger(manifest.total))throw Error('Manifiesto inválido');
      for(const entry of manifest.parts){
        if(!partPath.test(entry.file)||!Number.isInteger(entry.count)||entry.count<1||!Number.isInteger(entry.bytes)||entry.bytes<1)throw Error('Parte de catálogo inválida');
      }
      if(manifest.parts.reduce((n,p)=>n+p.count,0)!==manifest.total)throw Error('Total de catálogo inválido');

      contentParts.clear();
      if(modern){
        if(!Array.isArray(manifest.content_parts)||!Number.isInteger(manifest.content_total)||manifest.content_total<0)throw Error('Manifiesto de contenido inválido');
        for(const entry of manifest.content_parts){
          if(!contentPartPath.test(entry.file)||!Number.isInteger(entry.count)||entry.count<1||!Number.isInteger(entry.bytes)||entry.bytes<1)throw Error('Parte de contenido inválida');
          if(contentParts.has(entry.file))throw Error('Parte de contenido duplicada');
          contentParts.set(entry.file,entry);
        }
        if(manifest.content_parts.reduce((n,p)=>n+p.count,0)!==manifest.content_total)throw Error('Total de contenido inválido');
      }

      const all=[],ids=new Set();
      let contentReferences=0;
      let offset=0;
      while(offset<manifest.parts.length){
        // The first small metadata part unlocks the interface; later requests are bounded.
        const batch=manifest.parts.slice(offset,offset+(offset===0?1:3));
        const results=await Promise.all(batch.map(async entry=>{
          try{
            const rows=await part(entry.file);
            if(!Array.isArray(rows)||rows.length!==entry.count)throw Error('Recuento inválido');
            return rows;
          }catch(error){throw Error('No se pudo cargar una parte del catálogo',{cause:error});}
        }));
        for(const rows of results)for(const original of rows){
          if(!original||typeof original.id!=='string'||ids.has(original.id))throw Error('Identificador de catálogo inválido');
          ids.add(original.id);
          const row=normalizeRow(original);
          if(modern&&row.content_file!=null){
            if(!contentPartPath.test(row.content_file)||!contentParts.has(row.content_file)||typeof row.content_hash!=='string'||! /^[a-f0-9]{64}$/.test(row.content_hash))throw Error('Referencia de contenido inválida: '+row.id);
            contentReferences++;
          }
          all.push(row);
        }
        offset+=batch.length;
        onBatch?.({scripts:all.slice(),total:manifest.total,complete:offset===manifest.parts.length});
        onProgress?.({loaded:all.length,total:manifest.total});
        if(onBatch&&offset<manifest.parts.length)await pause();
      }
      if(modern&&contentReferences!==manifest.content_total)throw Error('Referencias de contenido incompletas');
      return all;
    },

    async loadCode(script){
      if(!script||typeof script.id!=='string')throw Error('Script inválido');
      if(typeof script.code==='string')return script.code;
      if(!script.content_file)return '';
      const descriptor=contentParts.get(script.content_file);
      if(!descriptor)throw Error('El contenido de este script no está disponible en el manifiesto.');

      const cached=await readCachedCode(script);
      if(cached!==null)return cached;

      const rows=await fetchContentPart(script.content_file,descriptor);
      const entry=rows.find(row=>row.id===script.id);
      if(!entry||entry.hash!==script.content_hash)throw Error('No se pudo verificar el contenido de este script.');
      await cacheCode(script,entry.code);
      return entry.code;
    },

    async clearLocalCache(){
      try{
        const db=await openDatabase();
        if(!db)return false;
        return await new Promise(resolve=>{
          const tx=db.transaction('scripts','readwrite');
          tx.objectStore('scripts').clear();
          tx.oncomplete=()=>resolve(true);
          tx.onerror=()=>resolve(false);
          tx.onabort=()=>resolve(false);
        });
      }catch{return false;}
    }
  };
})();
