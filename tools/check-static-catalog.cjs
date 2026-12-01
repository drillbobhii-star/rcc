// Verify static assets and browser loading without a build or external dependencies.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const vm=require('node:vm'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {readCatalog,writeCatalog,MAX_PART_BYTES}=require('./catalog-store.cjs');
const root=path.resolve(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'scripts.json'),'utf8'));
const catalog=readCatalog();
const expectedLoaded=catalog.map(row=>row?.platform==='roblox'&&row.compatibility?.verification==='source-imported'?{...row,catalog_section:'studio'}:row);
assert(['rcc-catalog-v1','rcc-catalog-v2'].includes(manifest.format));
assert.equal(manifest.total,catalog.length);
assert(fs.statSync(path.join(root,'scripts.json')).size<256*1024,'Manifest must remain bounded and lightweight');
assert(manifest.parts.every(p=>p.bytes<=MAX_PART_BYTES));
if(manifest.format==='rcc-catalog-v2'){
  assert(Array.isArray(manifest.content_parts));
  assert(manifest.content_parts.every(p=>p.bytes<=MAX_PART_BYTES));
  assert.equal(manifest.content_parts.reduce((sum,p)=>sum+p.count,0),manifest.content_total);
  assert.equal(catalog.filter(row=>typeof row.code==='string').length,manifest.content_total);
}
assert(manifest.parts.reduce((sum,p)=>sum+p.count,0)===catalog.length);
const ids=JSON.parse(fs.readFileSync(path.join(root,'functions/api/lib/catalog-ids.json'),'utf8'));
assert.deepEqual(catalog.map(s=>s.id),ids);
// Inspect publishable source files only, never dependency, environment or git internals.
const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
for(const file of files){
  const target=path.join(root,file);
  if(fs.existsSync(target)&&fs.statSync(target).isFile())assert(fs.statSync(target).size<=25*1024*1024,`${file}: exceeds Cloudflare's 25 MiB limit`);
}
const source=fs.readFileSync(path.join(root,'assets/catalog-loader.js'),'utf8');
assert.match(source,/json\('scripts\.json'\)/,'Mutable manifest must be fetched with the default revalidation policy');
assert.match(source,/request\(file,'force-cache'\)/,'Content-addressed catalog parts should reuse the browser cache');
assert.match(source,/request\(file,'reload'\)/,'A failed cached response must retry from the network');
assert.match(source,/rootPath=file=>.*file\.replace/,'Catalog requests must resolve from the site root');
assert.match(source,/const partPath=/,'Catalog part paths must remain explicitly restricted');
const newLoader=(fetch,globals={})=>{const wrappedFetch=(url,options)=>fetch(String(url).replace(/^\/+/,''),options);const context=vm.createContext({window:{},fetch:wrappedFetch,AbortController,AbortSignal,setTimeout,...globals});vm.runInContext(source,context);return context.window.RCCCatalogLoader;};
const plain=value=>JSON.parse(JSON.stringify(value));
const assertBrowserCatalog=loaded=>{
  assert.equal(loaded.length,expectedLoaded.length);
  assert.deepEqual(plain(loaded.map(row=>row.id)),expectedLoaded.map(row=>row.id));
  if(manifest.format==='rcc-catalog-v1'){
    assert.deepEqual(plain(loaded),expectedLoaded);
    return;
  }
  for(let i=0;i<loaded.length;i++){
    const actual={...loaded[i]},expected={...expectedLoaded[i]};
    delete actual.content_file;delete actual.content_hash;
    if(typeof expectedLoaded[i].code==='string'){
      assert.equal(typeof actual.code,'undefined','Script code must stay out of the metadata response');
      delete expected.code;
    }
    assert.deepEqual(plain(actual),expected);
  }
};
(async()=>{
 let active=0,peak=0;const progress=[];
 const loader=newLoader(async file=>{
   active++;peak=Math.max(peak,active);
   await new Promise(resolve=>setTimeout(resolve,file===manifest.parts[0].file?5:1));active--;
   return {ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'))};
 });
 const loaded=await loader.load({onProgress:p=>progress.push(p)});
 assertBrowserCatalog(loaded);
 assert(peak<=3&&peak>1,'Part requests must use bounded parallelism');
 let firstBatchRequests=0;let requests=0;let batchCount=0;
 const progressive=newLoader(async file=>{requests++;return {ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'))};});
 const progressivelyLoaded=await progressive.load({onBatch:batch=>{
   batchCount++;
   if(batchCount===1){firstBatchRequests=requests;assert.equal(batch.scripts.length,manifest.parts[0].count);assert.equal(batch.complete,false);}
   assert.equal(batch.total,catalog.length);
 }});
 assert.equal(firstBatchRequests,2,'First results must appear after only the manifest and first part');
 assert(batchCount>1);assertBrowserCatalog(progressivelyLoaded);
 const sampleScript=progressivelyLoaded.find(row=>typeof expectedLoaded.find(item=>item.id===row.id)?.code==='string');
 if(sampleScript){
   const loadedCode=await progressive.loadCode(sampleScript);
   assert.equal(loadedCode,expectedLoaded.find(item=>item.id===sampleScript.id).code,'On-demand code must match the catalog source');
 }
 // A real browser must finish loading without a click, search or custom event.
 const browserLoader=newLoader(async file=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'))}),{
   document:{createElement:()=>({addEventListener(){},remove(){}}),addEventListener(){},removeEventListener(){},getElementById:()=>null,querySelector:()=>null}
 });
 let browserTimer;
 try{
   const browserRows=await Promise.race([browserLoader.load({onBatch(){}}),new Promise((_,reject)=>{browserTimer=setTimeout(()=>reject(Error('Browser catalog load stalled waiting for user interaction')),5000);})]);
   assertBrowserCatalog(browserRows);
 }finally{clearTimeout(browserTimer);}
 assert.equal(progress.at(-1).loaded,catalog.length);assert.equal(progress.at(-1).total,catalog.length);
 // A missing file must fail as a whole, so UI retry can never silently lose scripts.
 let failing=true;
 const retryFile=manifest.parts[Math.min(1,manifest.parts.length-1)].file;
 const retryLoader=newLoader(async file=>({ok:!(failing&&file===retryFile),json:async()=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'))}));
 await assert.rejects(()=>retryLoader.load(),/cargar una parte/);
 failing=false;assert.equal((await retryLoader.load()).length,catalog.length);
 // Invalid paths cannot make the loader request unrelated URLs.
 const invalid=plain(manifest);invalid.parts[0].file='https://unrelated.test/data.json';
 const invalidLoader=newLoader(async file=>{assert.equal(file,'scripts.json');return {ok:true,json:async()=>invalid};});
 await assert.rejects(()=>invalidLoader.load(),/Parte de catálogo inválida/);
 // Reject missing records and ID collisions rather than displaying a partial catalog.
 for(const mutation of ['missing','duplicate']){
   const brokenLoader=newLoader(async file=>({ok:true,json:async()=>{
     const data=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
     if(file===manifest.parts[0].file){if(mutation==='missing')data.pop();else data[1].id=data[0].id;}
     return data;
   }}));
   await assert.rejects(()=>brokenLoader.load());
 }
 // Future catalog edits keep the same small-file format, without a build-time step.
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rcc-catalog-'));
 try{
   const sample=[{id:'one',code:'-- áéíóú'.repeat(130000)},{id:'two',code:'-- Unicode ñ'.repeat(130000)}];
   const first=writeCatalog(sample,temp);assert.equal(first.format,'rcc-catalog-v2');assert.equal(first.parts.length,1);assert.equal(first.content_parts.length,2);assert.deepEqual(readCatalog(temp),sample);
   const fixtureLoader=newLoader(async file=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(temp,file),'utf8'))}));
   const metadata=await fixtureLoader.load();
   assert.equal(metadata.length,sample.length);
   assert.equal(typeof metadata[0].code,'undefined','Metadata must not include script source');
   assert.equal(await fixtureLoader.loadCode(metadata[0]),sample[0].code,'Browser must fetch and resolve content from a separate shard');
   const second=writeCatalog(sample.slice(0,1),temp);assert.equal(second.parts.length,1);assert.equal(fs.readdirSync(path.join(temp,'catalog')).length,1);assert.equal(fs.readdirSync(path.join(temp,'catalog-content')).length,1);
   assert.throws(()=>writeCatalog([{id:'large',code:'x'.repeat(MAX_PART_BYTES)}],temp),/exceeds the part limit/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
 console.log(`Static catalog OK: ${catalog.length} entries, ${manifest.parts.length} parts, max ${(Math.max(...manifest.parts.map(p=>p.bytes))/1024/1024).toFixed(3)} MiB; full browser load, failure/retry, integrity and 25 MiB source limit.`);
})().catch(error=>{console.error(error.stack||error.message);process.exitCode=1;});
