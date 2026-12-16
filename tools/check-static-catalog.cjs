// Verify the compact index, progressive paging, on-demand metadata and per-script code cache.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const vm=require('node:vm'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const store=require('./catalog-store.cjs');
const {readCatalog,writeCatalog,MAX_PART_BYTES,MAX_CONTENT_PART_BYTES,MAX_INDEX_PART_BYTES}=store;
const root=path.resolve(__dirname,'..');
const publishedIndexManifest=JSON.parse(fs.readFileSync(path.join(root,'catalog-index.json'),'utf8'));

// Regenerate the derived index and small metadata shards in the test workspace.
// This is the same deterministic step run by the catalog migration workflow.
const catalog=readCatalog();
const localThumbnailPattern=/^\/assets\/script-thumbnails\/[a-f0-9]{64}\.(?:webp|png|jpe?g)$/i;
const expectedLocalThumbnails=new Map(catalog.filter(row=>localThumbnailPattern.test(row.image||'')).map(row=>[row.id,row.image]));
const manifest=writeCatalog(catalog,root);
const indexManifest=JSON.parse(fs.readFileSync(path.join(root,'catalog-index.json'),'utf8'));
const facetsManifest=JSON.parse(fs.readFileSync(path.join(root,'catalog-facets.json'),'utf8'));
const expectedLoaded=catalog.map(row=>row?.platform==='roblox'&&row.compatibility?.verification==='source-imported'?{...row,catalog_section:'studio'}:row);
assert.equal(manifest.format,'rcc-catalog-v2');
assert.equal(manifest.total,catalog.length);
assert.equal(indexManifest.format,'rcc-catalog-index-v1');
assert.equal(indexManifest.facets_file,'catalog-facets.json');
assert.equal(facetsManifest.format,'rcc-catalog-facets-v1');
assert.equal(fs.statSync(path.join(root,'catalog-facets.json')).size<5*1024*1024,true,'Optional filter facets must stay bounded');
assert.equal(indexManifest.total,catalog.length);
assert.equal(indexManifest.initial_count,Math.min(50,catalog.length));
assert.equal(indexManifest.initial.count,indexManifest.initial_count);
assert.equal(fs.statSync(path.join(root,'scripts.json')).size<256*1024,true,'Catalog manifest must remain small');
assert.equal(fs.statSync(path.join(root,'catalog-index.json')).size<256*1024,true,'Compact index manifest must remain small');
assert.equal(fs.statSync(path.join(root,indexManifest.initial.file)).size<128*1024,true,'The first 50 records must fit in a lightweight initial index');
assert(manifest.parts.every(part=>part.bytes<=MAX_PART_BYTES),'Metadata shards must stay below 256 KiB');
assert(manifest.content_parts.every(part=>part.bytes<=MAX_CONTENT_PART_BYTES),'Code shards must stay below 256 KiB');
assert(indexManifest.parts.every(part=>part.bytes<=MAX_INDEX_PART_BYTES),'Compact index pages must stay bounded');
assert.equal(manifest.parts.reduce((sum,part)=>sum+part.count,0),catalog.length);
assert.equal(indexManifest.initial.count+indexManifest.parts.reduce((sum,part)=>sum+part.count,0),catalog.length);
assert.equal(indexManifest.facets.stats.total,catalog.length);
const expectedStudioTabCount=expectedLoaded.filter(row=>row.platform==='roblox'&&row.catalog_section!=='games').length;
assert.equal(publishedIndexManifest.facets.tabs.find(entry=>entry.value==='studio')?.count,expectedStudioTabCount,
  'Published index must report the exact Roblox Studio filter count: expected '+expectedStudioTabCount);
assert.equal(indexManifest.facets.tabs.find(entry=>entry.value==='studio')?.count,expectedStudioTabCount,
  'Generated Roblox Studio tab count must match the exact filter used by the page');
const deviceFacetCounts=new Map(indexManifest.facets.devices.map(entry=>[entry.value,entry.count]));
assert.equal(indexManifest.facets.stats.pc,(deviceFacetCounts.get('pc')||0)+(deviceFacetCounts.get('both')||0),'PC total must include explicitly dual-device entries');
assert.equal(indexManifest.facets.stats.mobile,(deviceFacetCounts.get('mobile')||0)+(deviceFacetCounts.get('both')||0),'Mobile total must include explicitly dual-device entries');
assert.equal((deviceFacetCounts.get('unknown')||0)+(deviceFacetCounts.get('pc')||0)+(deviceFacetCounts.get('mobile')||0)+(deviceFacetCounts.get('both')||0),catalog.length,'Every catalog record must have a transparent device bucket');
assert.equal(catalog.filter(row=>typeof row.code==='string').length,manifest.content_total);
const ids=JSON.parse(fs.readFileSync(path.join(root,'functions/api/lib/catalog-ids.json'),'utf8'));
assert.deepEqual(catalog.map(row=>row.id),ids);

// Inspect publishable source files only, never dependencies, environment files or git internals.
const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
for(const file of files){
  const target=path.join(root,file);
  if(fs.existsSync(target)&&fs.statSync(target).isFile())assert(fs.statSync(target).size<=25*1024*1024,file+': exceeds Cloudflare 25 MiB per-file limit');
}
const source=fs.readFileSync(path.join(root,'assets/catalog-loader.js'),'utf8');
const pageSource=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert.match(pageSource,/id="statUnknown"/,'The homepage must disclose records without device information');
assert.match(pageSource,/id="statBoth"/,'The homepage must disclose overlapping PC and mobile counts');
assert.match(pageSource,/catalogFacetCount\('devices','unknown'\)/,'Unknown device count must come from the generated facets');
assert.match(pageSource,/catalogFacetCount\('devices','both'\)/,'Dual-device count must come from the generated facets');
assert.match(pageSource,/catalogFacetCount\('tabs','studio'\)/,'Roblox Studio count must come from the matching generated tab facet');
assert.match(pageSource,/id="statPC"[\s\S]*?<small>Solo PC<\/small>/,'PC-only records must have a separate counter');
assert.match(pageSource,/id="statMobile"[\s\S]*?<small>Solo móvil<\/small>/,'Mobile-only records must have a separate counter');
assert.match(pageSource,/id="statBoth"[\s\S]*?<small>PC y móvil<\/small>/,'Dual-device records must have a separate, non-overlapping counter');
assert.match(pageSource,/id="statPC"[\s\S]*?device==='pc'/,'The PC-only counter must exclude dual-device records');
assert.match(pageSource,/id="statMobile"[\s\S]*?device==='mobile'/,'The mobile-only counter must exclude dual-device records');
const imageSource=fs.readFileSync(path.join(root,'assets/game-reference.js'),'utf8');
assert.match(source,/safeThumbnailUrl/,'The progressive loader must sanitize compact thumbnail URLs');
assert.match(imageSource,/script\.thumbnail_url/,'Game reference cards must use the compact thumbnail URL');
assert.match(imageSource,/image\.loading='lazy'/,'Reference images must stay lazy-loaded');
assert.match(imageSource,/script-thumbnails/,'Reference cards must accept local script thumbnails');

assert.match(source,/json\('catalog-index\.json'\)/,'The browser must begin with the compact index manifest');
assert.match(source,/async loadInitial\(\)/,'The loader must expose a first-page path');
assert.match(source,/async loadRange\(offset,limit\)/,'The loader must page index records on demand');
assert.match(source,/async loadAllIndex\(options\)/,'Search and filters must be able to expand only the compact index');
assert.match(source,/async loadMetadata\(script\)/,'Full metadata must be fetched only for a selected record');
assert.match(source,/request\(file,'force-cache'\)/,'Content-addressed files should reuse the browser cache');
assert.match(source,/request\(file,'reload'\)/,'A failed cached response must retry from the network');
assert.match(source,/openDatabase\(\)/,'Per-script source caching must use IndexedDB');
assert.match(source,/rcc-script-cache',2/,'The local cache database must upgrade without losing the existing source store');
assert.match(source,/createObjectStore\('indexParts'/,'Compact catalog index pages must have a persistent IndexedDB store');
assert.match(source,/readCachedIndexPart\(file,descriptor\)/,'Index pages must be read from persistent local storage before the network');
assert.match(source,/cacheIndexPart\(file,descriptor,rows\)/,'Downloaded index pages must be persisted for later visits');
assert.match(pageSource,/catalogIndexExpanding/,'Search and trend views must show the first page while the full compact index expands');
assert.match(pageSource,/function renderCompatibility\(s\)\{\s*const panel=document\.getElementById\('compatDetail'\);\s*if\(!panel\)return;\s*const c=s\.compatibility\|\|\{\};\s*panel\.replaceChildren\(\);/,'Script compatibility details must use the current detail panel and tolerate missing compatibility metadata');
assert.match(pageSource,/catalogNeedsCompleteIndex\(\)&&!catalogIndexComplete&&!catalogIndexExpanding/,'The renderer must not replace progressive results with a blocking loader');
assert.doesNotMatch(pageSource,/rcc-scroll-chrome|rcc-header-hidden/,'The removed scroll-hide system must not be loaded or applied');
assert.match(pageSource,/body \.app\{z-index:auto\}/,'Fixed catalog navigation must escape the app stacking context');
assert.match(pageSource,/body \.hero\{z-index:auto\}/,'Fixed catalog navigation must escape the hero stacking context');
assert.match(source,/store\.put\(\{/,'Opened source must be stored in IndexedDB');
assert.match(source,/record_file/,'Every index entry must point to its full metadata shard');
assert.match(source,/const indexPath=/,'Index paths must be restricted');
assert.match(source,/const metadataPath=/,'Metadata paths must be restricted');
assert.match(source,/const contentPath=/,'Code paths must be restricted');

const newLoader=(fetch,globals={})=>{
  const wrappedFetch=(url,options)=>fetch(String(url).replace(/^\/+/,''),options);
  const context=vm.createContext({window:{},fetch:wrappedFetch,URL,AbortController,AbortSignal,TextEncoder,setTimeout,clearTimeout,...globals});
  vm.runInContext(source,context);
  return context.window.RCCCatalogLoader;
};
const readJson=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
(async()=>{
  // Initial render must request only the index manifest and the first 50 compact records.
  const requests=[];
  const loader=newLoader(async file=>{
    requests.push(file);
    return {ok:true,json:async()=>readJson(file)};
  });
  const initial=await loader.loadInitial();
  assert.equal(initial.length,50);
  assert.equal(requests.length,2,'The first render must require two network requests');
  assert.deepEqual(requests,['catalog-index.json',indexManifest.initial.file]);
  assert(!requests.some(file=>file.startsWith('catalog/')||file.startsWith('catalog-content/')),
    'Initial load must not download full metadata or source code');
  assert(initial.every(row=>typeof row.id==='string'&&typeof row.name==='string'&&typeof row.record_file==='string'));
  assert(!requests.includes('catalog-facets.json'),'Initial render must not fetch optional filter facets');


  // Scrolling requests only the next compact index page; no full metadata shard is fetched.
  const beforeRange=requests.length;
  const next=await loader.loadRange(50,50);
  assert.equal(next.length,50);
  assert.equal(requests.length,beforeRange+1);
  assert(requests.at(-1).startsWith('catalog-index/'));
  assert(!requests.some(file=>file.startsWith('catalog/')));
  const cachedPageRequestCount=requests.length;
  await loader.loadRange(50,50);
  assert.equal(requests.length,cachedPageRequestCount,'Previously loaded compact pages must stay in memory');

  // A duplicate ID across independently fetched index pages must fail during paging too.
  if(indexManifest.parts.length){
    const duplicateFile=indexManifest.parts[0].file;
    const crossDuplicateLoader=newLoader(async file=>{
      const values=readJson(file);
      if(file===duplicateFile&&values.length)values[0].id=initial[0].id;
      return {ok:true,json:async()=>values};
    });
    await crossDuplicateLoader.loadInitial();
    await assert.rejects(()=>crossDuplicateLoader.loadRange(50,50),/ID duplicado entre partes/);
  }

  // Searching can expand all compact pages, but must not download all full metadata.
  const all=await loader.loadAllIndex();
  assert.equal(all.length,catalog.length);
  assert.equal(new Set(all.map(row=>row.id)).size,catalog.length);
  const indexedLocalThumbnails=all.filter(row=>localThumbnailPattern.test(row.thumbnail_url||''));
  assert.equal(indexedLocalThumbnails.length,expectedLocalThumbnails.size,'Every local catalog thumbnail must survive compact-index generation');
  for(const row of indexedLocalThumbnails){
    assert.equal(row.thumbnail_url,expectedLocalThumbnails.get(row.id),'Thumbnail must remain attached to the correct script ID');
    assert(fs.existsSync(path.join(root,row.thumbnail_url.slice(1))),'Referenced local thumbnail must exist: '+row.thumbnail_url);
  }
  const indexedCodeRows=all.filter(row=>typeof row.content_file==='string');
  assert.equal(indexedCodeRows.length,manifest.content_total,'Compact index must preserve every code-shard reference');
  assert(indexedCodeRows.every(row=>typeof row.content_hash==='string'&&/^[a-f0-9]{64}$/.test(row.content_hash)));
  assert(!requests.some(file=>file.startsWith('catalog/')),'Expanding the search index must not fetch the full metadata catalog');
  const fullFacets=await loader.loadFacets();
  assert(requests.includes('catalog-facets.json'),'Filter facets must load only when requested');
  assert(Array.isArray(fullFacets.tags)&&Array.isArray(fullFacets.games)&&Array.isArray(fullFacets.executors));

  const expectedFirst=expectedLoaded.find(row=>row.id===all[0].id);
  assert.equal(all[0].catalog_section,expectedFirst.catalog_section,'Roblox Studio imports must retain their normalized section');
  assert.equal(typeof all[0].search,'string');
  const normalizedName=String(all[0].name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  assert(all[0].search.startsWith(normalizedName.slice(0,40)),'Compact search text must start with the normalized script name');

  // Opening one ficha loads only its metadata shard and its one content shard.
  const sample=all.find(row=>typeof row.content_file==='string');
  assert(sample,'Expected a script with a separate content shard');
  const metadataFile=sample.record_file;
  await loader.loadMetadata(sample);
  assert.equal(sample.__detailsLoaded,true);
  assert(requests.includes(metadataFile),'Opening a ficha must fetch its metadata shard');
  const expected=expectedLoaded.find(row=>row.id===sample.id);
  assert.equal(sample.description,expected.description);

  // Concurrent detail opens share one scripts.json request and one metadata-shard request.
  const detailManifestRequests=[];
  const detailLoader=newLoader(async file=>{
    detailManifestRequests.push(file);
    return {ok:true,json:async()=>readJson(file)};
  });
  const detailInitial=await detailLoader.loadInitial();
  const concurrentSample=detailInitial.find(row=>typeof row.record_file==='string');
  assert(concurrentSample,'Expected an initial record with a metadata-shard reference');
  await Promise.all([
    detailLoader.loadMetadata(concurrentSample),
    detailLoader.loadMetadata(concurrentSample)
  ]);
  assert.equal(detailManifestRequests.filter(file=>file==='scripts.json').length,1,
    'Concurrent detail loads must share one full catalog manifest request');
  assert.equal(detailManifestRequests.filter(file=>file===concurrentSample.record_file).length,1,
    'Concurrent detail loads must share one metadata shard request');

  const sourceRequestsBefore=requests.filter(file=>file.startsWith('catalog-content/')).length;
  const code=await loader.loadCode(sample);
  assert.equal(code,expected.code,'On-demand source must match the catalog source');
  assert.equal(requests.filter(file=>file.startsWith('catalog-content/')).length,sourceRequestsBefore+1,
    'Opening a code must request only its referenced source shard');
  const contentRequestCount=requests.filter(file=>file.startsWith('catalog-content/')).length;
  assert.equal(await loader.loadCode(sample),expected.code);
  assert.equal(requests.filter(file=>file.startsWith('catalog-content/')).length,contentRequestCount,
    'Recently used content shards must stay in memory');

  // A missing index page must fail as one request, never silently truncate search results.
  if(indexManifest.parts.length){
    const failedFile=indexManifest.parts[0].file;
    const failingLoader=newLoader(async file=>({
      ok:file!==failedFile,
      status:file===failedFile?503:200,
      json:async()=>readJson(file)
    }));
    await assert.rejects(()=>failingLoader.loadAllIndex(),/Error 503|índice|Índice/i);
  }

  // Path validation must reject arbitrary URLs before the loader requests them.
  const invalidManifest=JSON.parse(JSON.stringify(indexManifest));
  if(invalidManifest.parts.length)invalidManifest.parts[0].file='https://unrelated.test/data.json';
  const invalidLoader=newLoader(async file=>{
    assert.equal(file,'catalog-index.json');
    return {ok:true,json:async()=>invalidManifest};
  });
  await assert.rejects(()=>invalidLoader.loadInitial(),/Fragmento del índice inválido/);

  // Duplicate records inside an index shard must be rejected.
  if(indexManifest.parts.length){
    const duplicateFile=indexManifest.parts[0].file;
    const duplicateLoader=newLoader(async file=>{
      if(file==='catalog-index.json')return {ok:true,json:async()=>indexManifest};
      const values=readJson(file);
      if(file===duplicateFile&&values.length>1)values[1].id=values[0].id;
      return {ok:true,json:async()=>values};
    });
    await assert.rejects(()=>duplicateLoader.loadRange(50,50),/ID duplicado/);
  }

  // Backward compatibility before the generated index asset is merged:
  // load just the first old metadata shard, not all 54+ shards.
  const legacyRequests=[];
  const legacyLoader=newLoader(async file=>{
    legacyRequests.push(file);
    if(file==='catalog-index.json')return {ok:false,status:404,json:async()=>({})};
    return {ok:true,json:async()=>readJson(file)};
  });
  const legacyInitial=await legacyLoader.loadInitial();
  assert.equal(legacyInitial.length,50);
  assert(legacyRequests.includes('scripts.json'));
  assert.equal(legacyRequests.filter(file=>file.startsWith('catalog/')).length,1,
    'Legacy fallback may fetch only the first metadata shard on initial page load');
  assert(!legacyRequests.some(file=>file.startsWith('catalog-content/')));

  // The writer must produce a usable compact index for future imports and catalog updates.
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rcc-catalog-'));
  try{
    const sampleRows=[
      {id:'one',name:'Uno',description:'Ejemplo Unicode ñ',platform:'python',device:'pc',type:'source',level:'free',file_extension:'py',executors:[],tags:['RCC','Python'],created_at:'2026-11-18',version:'2.0',catalog_section:'all',image:'/assets/script-thumbnails/'+ 'a'.repeat(64)+'.webp',compatibility:{environment:'standalone',verification:'unverified'},code:'-- áéíóú'.repeat(12000)},
      {id:'two',name:'Dos',description:'Segundo ejemplo',platform:'web',device:'both',type:'source',level:'free',file_extension:'js',executors:[],tags:['Web'],created_at:'2026-11-19',version:'1.0',catalog_section:'web',image:'javascript:alert(1)',reference_image:'https://rscripts.net/assets/games/example-thumb.webp',compatibility:{environment:'browser',verification:'js-syntax'},code:'// Unicode ñ'.repeat(12000)}
    ];
    const written=writeCatalog(sampleRows,temp);
    assert.equal(written.format,'rcc-catalog-v2');
    assert.equal(written.total,2);
    assert.equal(written.content_parts.length,2);
    assert.deepEqual(readCatalog(temp),sampleRows);
    const generatedIndex=readJsonFrom(temp,'catalog-index.json');
    assert.equal(generatedIndex.format,'rcc-catalog-index-v1');
    assert.equal(generatedIndex.initial_count,2);
    const fixtureLoader=newLoader(async file=>({ok:true,json:async()=>readJsonFrom(temp,file)}));
    const fixtureInitial=await fixtureLoader.loadInitial();
    assert.equal(fixtureInitial.length,2);
    assert.equal(fixtureInitial.find(row=>row.id==='one').thumbnail_url,'/assets/script-thumbnails/'+'a'.repeat(64)+'.webp');
    assert.equal(fixtureInitial.find(row=>row.id==='two').thumbnail_url,'https://rscripts.net/assets/games/example-thumb.webp','A trusted reference image must fill an empty or unsafe primary thumbnail');
    const detail=await fixtureLoader.loadMetadata(fixtureInitial[0]);
    assert.equal(detail.description,'Ejemplo Unicode ñ');
    assert.equal(await fixtureLoader.loadCode(detail),sampleRows[0].code);
    assert.throws(()=>writeCatalog([{...sampleRows[0],id:'too-large',code:'x'.repeat(MAX_CONTENT_PART_BYTES)}],temp),/exceeds the part limit/);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
  console.log('Progressive catalog OK: '+catalog.length+' records; initial 50-only index, on-demand pages/metadata/source, 256 KiB metadata shards and IndexedDB code cache.');
})().catch(error=>{console.error(error.stack||error.message);process.exitCode=1;});

function readJsonFrom(base,file){
  return JSON.parse(fs.readFileSync(path.join(base,file),'utf8'));
}
