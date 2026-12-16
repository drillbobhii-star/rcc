// Static catalog packaging with metadata-only browser parts and lazy script payloads.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const defaultRoot=path.resolve(__dirname,'..');
const MAX_PART_BYTES=256*1024;
const MAX_CONTENT_PART_BYTES=256*1024;
const PART_PATTERN=/^catalog\/part-\d{3,}-[a-f0-9]{16}\.json$/;
const CONTENT_PART_PATTERN=/^catalog-content\/part-\d{3,}-[a-f0-9]{16}\.json$/;
const INDEX_PART_SIZE=100;
const MAX_INDEX_PART_BYTES=384*1024;
const INITIAL_INDEX_SIZE=50;
const INDEX_PART_PATTERN=/^catalog-index\/part-\d{3,}-[a-f0-9]{16}\.json$/;

const normalizeSearch=value=>String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().slice(0,240);

const LOCAL_THUMBNAIL_PATTERN=/^\/assets\/script-thumbnails\/[a-f0-9]{64}\.(?:webp|png|jpe?g)$/i;
function safeThumbnailUrl(value){
  if(typeof value!=='string')return '';
  const candidate=value.trim();
  if(LOCAL_THUMBNAIL_PATTERN.test(candidate))return candidate;
  let url;
  try{url=new URL(candidate);}catch{return '';}
  if(url.protocol!=='https:')return '';
  const host=url.hostname.toLowerCase();
  if(host==='rbxcdn.com'||host.endsWith('.rbxcdn.com'))return url.href;
  if(host==='scriptblox.com'&&url.pathname.startsWith('/images/'))return url.href;
  if(host==='rscripts.net'&&/^\/assets\/(games|scripts)\//.test(url.pathname))return url.href;
  return '';
}

function compactIndexRow(row,originalOrder,metadataFile,contentPointer){
  const compatibility=row.compatibility||{};
  const review=row.review||null;
  const release=row.release||null;
  const catalogSection=row.platform==='roblox'&&compatibility.verification==='source-imported'?'studio':(row.catalog_section||'all');
  const description=String(row.description||'').replace(/\s+/g,' ').trim().slice(0,160);
  const search=normalizeSearch([
    row.name, row.game, row.platform, catalogSection, row.type, row.device,
    ...(Array.isArray(row.tags)?row.tags:[]),
    ...(Array.isArray(row.executors)?row.executors:[]),
    compatibility.runtime, compatibility.context, row.description
  ].filter(Boolean).join(' '));
  return {
    id:row.id,
    name:row.name,
    platform:row.platform,
    catalog_section:catalogSection,
    game:row.game||'',
    game_id:row.game_id||'',
    thumbnail_url:safeThumbnailUrl(row.thumbnail_url)||safeThumbnailUrl(row.image)||safeThumbnailUrl(row.reference_image),
    reference_image:safeThumbnailUrl(row.reference_image),
    remote_loader:/loadstring|httpget/i.test(String(row.code||'')),
    type:row.type,
    device:row.device,
    created_at:row.created_at||'',
    version:row.version||'',
    level:row.level||'free',
    file_extension:row.file_extension||'',
    source_only:row.source_only===true,
    tags:Array.isArray(row.tags)?row.tags:[],
    executors:Array.isArray(row.executors)?row.executors:[],
    description,
    compatibility:{
      environment:compatibility.environment||'legacy',
      verification:compatibility.verification||'unverified',
      runtime:compatibility.runtime||'',
      context:compatibility.context||''
    },
    review:review?{
      status:review.status||'pending',
      updateAvailable:review.updateAvailable===true,
      sourceUpdatedAt:review.sourceUpdatedAt||''
    }:null,
    release:release?{
      version:release.version||'',
      date:release.date||'',
      kind:release.kind||''
    }:null,
    search,
    record_file:metadataFile,
    content_file:contentPointer?.file||row.content_file||null,
    content_hash:contentPointer?.hash||row.content_hash||null,
    original_order:originalOrder
  };
}

function countValues(rows,selector){
  const counts=new Map();
  for(const row of rows){
    const values=selector(row);
    for(const value of new Set((Array.isArray(values)?values:[values]).filter(value=>typeof value==='string'&&value))){
      counts.set(value,(counts.get(value)||0)+1);
    }
  }
  return [...counts].map(([value,count])=>({value,count})).sort((a,b)=>a.value.localeCompare(b.value,'es'));
}

function writeCatalogIndex(rows,metadataFiles,recordParts,contentParts,root=defaultRoot,contentFilesById=new Map()){
  if(!Array.isArray(rows)||rows.length!==metadataFiles.size)throw Error('Catalog index metadata mapping is incomplete');
  const indexDir=path.join(root,'catalog-index');
  fs.mkdirSync(indexDir,{recursive:true});
  const priority=row=>row.catalog_section==='games'?0:row.platform==='roblox'?1:row.catalog_section==='java'?2:row.platform==='python'?3:row.platform==='fivem'?4:row.catalog_section==='web'?5:6;
  const ordered=rows.map((row,originalOrder)=>({row,originalOrder,metadataFile:metadataFiles.get(row.id)}))
    .sort((a,b)=>priority(a.row)-priority(b.row)||(b.row.created_at||'').localeCompare(a.row.created_at||'')||a.originalOrder-b.originalOrder)
    .map(item=>compactIndexRow(item.row,item.originalOrder,item.metadataFile,contentFilesById.get(item.row.id)));
  const indexParts=[];
  function writePart(items,number){
    const serialized=JSON.stringify(items);
    const hash=sha256(serialized).slice(0,16);
    const file='catalog-index/part-'+String(number).padStart(3,'0')+'-'+hash+'.json';
    fs.writeFileSync(path.join(root,file),serialized);
    const descriptor={file,count:items.length,bytes:Buffer.byteLength(serialized)};
    indexParts.push(descriptor);
    return descriptor;
  }
  const initial=writePart(ordered.slice(0,INITIAL_INDEX_SIZE),1);
  let page=[],pageBytes=2;
  function flushPage(){
    if(!page.length)return;
    writePart(page,indexParts.length+1);
    page=[];pageBytes=2;
  }
  for(const row of ordered.slice(INITIAL_INDEX_SIZE)){
    const rowBytes=Buffer.byteLength(JSON.stringify(row));
    if(rowBytes+2>MAX_INDEX_PART_BYTES)throw Error('Catalog index entry exceeds the part limit: '+row.id);
    const nextBytes=pageBytes+rowBytes+(page.length?1:0);
    if(page.length&&(page.length>=INDEX_PART_SIZE||nextBytes>MAX_INDEX_PART_BYTES))flushPage();
    if(page.length)pageBytes++;
    page.push(row);pageBytes+=rowBytes;
  }
  flushPage();
  const allFacets={
    platforms:countValues(rows,row=>row.platform),
    sections:countValues(rows,row=>row.platform==='roblox'&&row.compatibility?.verification==='source-imported'?'studio':(row.catalog_section||'all')),
    // Match the exact Roblox Studio tab filter, including Roblox entries outside
    // the strict studio section and imported rows normalized from legacy games.
    tabs:countValues(rows,row=>{
      const section=row.platform==='roblox'&&row.compatibility?.verification==='source-imported'
        ?'studio':(row.catalog_section||'all');
      return row.platform==='roblox'&&section!=='games'?'studio':[];
    }),
    types:countValues(rows,row=>row.type),
    devices:countValues(rows,row=>row.device),
    tags:countValues(rows,row=>row.tags||[]),
    executors:countValues(rows,row=>row.executors||[]),
    games:countValues(rows,row=>row.catalog_section==='games'&&!(row.platform==='roblox'&&row.compatibility?.verification==='source-imported')?row.game||'':[]),
    environments:countValues(rows,row=>row.compatibility?.environment||'legacy'),
    verifications:countValues(rows,row=>row.compatibility?.verification||'unverified'),
    stats:{
      total:rows.length,
      pc:rows.filter(row=>row.device==='pc'||row.device==='both').length,
      mobile:rows.filter(row=>row.device==='mobile'||row.device==='both').length
    }
  };
  const facets={
    platforms:allFacets.platforms,
    sections:allFacets.sections,
    types:allFacets.types,
    devices:allFacets.devices,
    tabs:allFacets.tabs,
    stats:allFacets.stats
  };
  fs.writeFileSync(path.join(root,'catalog-facets.json'),JSON.stringify({
    format:'rcc-catalog-facets-v1',
    tags:allFacets.tags,
    executors:allFacets.executors,
    games:allFacets.games,
    environments:allFacets.environments,
    verifications:allFacets.verifications
  },null,2)+'\n');
  const manifest={
    format:'rcc-catalog-index-v1',
    total:rows.length,
    initial_count:Math.min(INITIAL_INDEX_SIZE,rows.length),
    initial,
    parts:indexParts.slice(1),
    facets_file:'catalog-facets.json',
    facets
  };
  fs.writeFileSync(path.join(root,'catalog-index.json'),JSON.stringify(manifest,null,2)+'\n');
  const keep=new Set(indexParts.map(part=>path.basename(part.file)));
  for(const file of fs.readdirSync(indexDir)){
    if(INDEX_PART_PATTERN.test('catalog-index/'+file)&&!keep.has(file))fs.unlinkSync(path.join(indexDir,file));
  }
  return manifest;
}

const sha256=value=>crypto.createHash('sha256').update(value).digest('hex');

function readJsonPart(root,part,pattern,label){
  if(!part||!pattern.test(part.file)||!Number.isInteger(part.count)||part.count<1||!Number.isInteger(part.bytes)||part.bytes<2)throw Error('Invalid '+label+' descriptor');
  const content=fs.readFileSync(path.join(root,part.file));
  const hash=sha256(content).slice(0,16);
  if(content.length!==part.bytes||!part.file.endsWith('-'+hash+'.json'))throw Error(label+' part integrity failure: '+part.file);
  const rows=JSON.parse(content.toString('utf8'));
  if(!Array.isArray(rows)||rows.length!==part.count)throw Error(label+' part count mismatch: '+part.file);
  return rows;
}

function readCatalog(root=defaultRoot){
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'scripts.json'),'utf8'));
  if(Array.isArray(manifest))return manifest; // One-time import of the former format.

  if(manifest.format==='rcc-catalog-v1'){
    if(!Array.isArray(manifest.parts))throw Error('Invalid catalog manifest');
    const rows=manifest.parts.flatMap(part=>readJsonPart(root,part,PART_PATTERN,'Catalog'));
    if(rows.length!==manifest.total||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error('Catalog total or IDs mismatch');
    return rows;
  }

  if(manifest.format!=='rcc-catalog-v2'||!Array.isArray(manifest.parts)||!Array.isArray(manifest.content_parts))throw Error('Invalid catalog manifest');
  const rows=manifest.parts.flatMap(part=>readJsonPart(root,part,PART_PATTERN,'Catalog metadata'));
  if(rows.length!==manifest.total||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error('Catalog metadata total or IDs mismatch');

  const byId=new Map(rows.map(row=>[row.id,row]));
  const contentById=new Map();
  let contentTotal=0;
  for(const part of manifest.content_parts){
    const entries=readJsonPart(root,part,CONTENT_PART_PATTERN,'Catalog content');
    for(const entry of entries){
      if(!entry||typeof entry.id!=='string'||typeof entry.code!=='string'||typeof entry.hash!=='string'||!/^[a-f0-9]{64}$/.test(entry.hash)||contentById.has(entry.id))throw Error('Invalid or duplicate catalog content entry');
      const metadata=byId.get(entry.id);
      if(!metadata||metadata.content_file!==part.file||metadata.content_hash!==entry.hash)throw Error('Catalog content reference mismatch: '+entry.id);
      contentById.set(entry.id,entry);
      contentTotal++;
    }
  }

  let referenced=0;
  for(const row of rows){
    if(typeof row.content_file==='string'){
      if(!CONTENT_PART_PATTERN.test(row.content_file)||typeof row.content_hash!=='string'||!/^[a-f0-9]{64}$/.test(row.content_hash))throw Error('Invalid catalog content reference: '+row.id);
      const entry=contentById.get(row.id);
      if(!entry||entry.hash!==row.content_hash)throw Error('Missing catalog content: '+row.id);
      row.code=entry.code;
      referenced++;
    }else if(row.content_file!=null||row.content_hash!=null){
      throw Error('Incomplete catalog content reference: '+row.id);
    }
    delete row.content_file;
    delete row.content_hash;
  }
  if(referenced!==contentTotal||manifest.content_total!==contentTotal)throw Error('Catalog content total mismatch');
  return rows;
}

function writeCatalog(rows,root=defaultRoot){
  if(!Array.isArray(rows)||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error('Catalog must be an array with unique IDs');

  const contentDir=path.join(root,'catalog-content');
  fs.mkdirSync(contentDir,{recursive:true});
  const contentParts=[];
  const contentFilesById=new Map();
  let contentItems=[],contentBytes=2;

  function flushContent(){
    if(!contentItems.length)return;
    const content='['+contentItems.map(item=>item.json).join(',')+']';
    const hash=sha256(content).slice(0,16);
    const file='catalog-content/part-'+String(contentParts.length+1).padStart(3,'0')+'-'+hash+'.json';
    fs.writeFileSync(path.join(root,file),content);
    contentParts.push({file,count:contentItems.length,bytes:Buffer.byteLength(content)});
    for(const item of contentItems)contentFilesById.set(item.id,{file,hash:item.hash});
    contentItems=[];contentBytes=2;
  }

  for(const row of rows){
    if(typeof row.code!=='string')continue;
    const hash=sha256(row.code);
    const json=JSON.stringify({id:row.id,hash,code:row.code});
    const size=Buffer.byteLength(json);
    if(size+2>MAX_CONTENT_PART_BYTES)throw Error('Catalog content entry exceeds the part limit: '+row.id);
    if(contentItems.length&&contentBytes+size+1>MAX_CONTENT_PART_BYTES)flushContent();
    contentBytes+=size+(contentItems.length?1:0);
    contentItems.push({id:row.id,hash,json});
  }
  flushContent();

  const catalogDir=path.join(root,'catalog');
  fs.mkdirSync(catalogDir,{recursive:true});
  const parts=[];
  let metadataItems=[],metadataBytes=2;

  function flushMetadata(){
    if(!metadataItems.length)return;
    const content='['+metadataItems.join(',')+']';
    const hash=sha256(content).slice(0,16);
    const file='catalog/part-'+String(parts.length+1).padStart(3,'0')+'-'+hash+'.json';
    fs.writeFileSync(path.join(root,file),content);
    parts.push({file,count:metadataItems.length,bytes:Buffer.byteLength(content)});
    metadataItems=[];metadataBytes=2;
  }

  for(const row of rows){
    const metadata={...row};
    if(typeof metadata.code==='string')delete metadata.code;
    delete metadata.content_file;
    delete metadata.content_hash;
    const content=contentFilesById.get(row.id);
    if(content){
      metadata.content_file=content.file;
      metadata.content_hash=content.hash;
    }
    const json=JSON.stringify(metadata);
    const size=Buffer.byteLength(json);
    if(size+2>MAX_PART_BYTES)throw Error('Catalog metadata entry exceeds the part limit: '+row.id);
    if(metadataItems.length&&metadataBytes+size+1>MAX_PART_BYTES)flushMetadata();
    metadataBytes+=size+(metadataItems.length?1:0);
    metadataItems.push(json);
  }
  flushMetadata();

  const manifest={
    format:'rcc-catalog-v2',
    total:rows.length,
    parts,
    content_total:contentFilesById.size,
    content_parts:contentParts
  };
  fs.writeFileSync(path.join(root,'scripts.json'),JSON.stringify(manifest,null,2)+'\n');

  const keepMetadata=new Set(parts.map(part=>path.basename(part.file)));
  for(const file of fs.readdirSync(catalogDir))if(/^part-\d{3,}-[a-f0-9]{16}\.json$/.test(file)&&!keepMetadata.has(file))fs.unlinkSync(path.join(catalogDir,file));
  const keepContent=new Set(contentParts.map(part=>path.basename(part.file)));
  for(const file of fs.readdirSync(contentDir))if(/^part-\d{3,}-[a-f0-9]{16}\.json$/.test(file)&&!keepContent.has(file))fs.unlinkSync(path.join(contentDir,file));

  const metadataFiles=new Map();
  let metadataOffset=0;
  for(const part of parts){
    for(const row of rows.slice(metadataOffset,metadataOffset+part.count))metadataFiles.set(row.id,part.file);
    metadataOffset+=part.count;
  }
  writeCatalogIndex(rows,metadataFiles,parts,contentParts,root,contentFilesById);

  const idsFile=path.join(root,'functions/api/lib/catalog-ids.json');
  if(fs.existsSync(path.dirname(idsFile)))fs.writeFileSync(idsFile,JSON.stringify(rows.map(row=>row.id))+'\n');
  return manifest;
}

module.exports={readCatalog,writeCatalog,writeCatalogIndex,MAX_PART_BYTES,MAX_CONTENT_PART_BYTES,INDEX_PART_SIZE,MAX_INDEX_PART_BYTES,INITIAL_INDEX_SIZE};
