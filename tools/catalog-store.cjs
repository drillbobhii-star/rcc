// Static catalog packaging with metadata-only browser parts and lazy script payloads.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const defaultRoot=path.resolve(__dirname,'..');
const MAX_PART_BYTES=2*1024*1024;
const MAX_CONTENT_PART_BYTES=256*1024;
const PART_PATTERN=/^catalog\\/part-\\d{3,}-[a-f0-9]{16}\\.json$/;
const CONTENT_PART_PATTERN=/^catalog-content\\/part-\\d{3,}-[a-f0-9]{16}\\.json$/;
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
    if(size+2>MAX_PART_BYTES)throw Error('Catalog content entry exceeds the part limit: '+row.id);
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
  fs.writeFileSync(path.join(root,'scripts.json'),JSON.stringify(manifest,null,2)+'\\n');

  const keepMetadata=new Set(parts.map(part=>path.basename(part.file)));
  for(const file of fs.readdirSync(catalogDir))if(/^part-\\d{3,}-[a-f0-9]{16}\\.json$/.test(file)&&!keepMetadata.has(file))fs.unlinkSync(path.join(catalogDir,file));
  const keepContent=new Set(contentParts.map(part=>path.basename(part.file)));
  for(const file of fs.readdirSync(contentDir))if(/^part-\\d{3,}-[a-f0-9]{16}\\.json$/.test(file)&&!keepContent.has(file))fs.unlinkSync(path.join(contentDir,file));

  const idsFile=path.join(root,'functions/api/lib/catalog-ids.json');
  if(fs.existsSync(path.dirname(idsFile)))fs.writeFileSync(idsFile,JSON.stringify(rows.map(row=>row.id))+'\\n');
  return manifest;
}

module.exports={readCatalog,writeCatalog,MAX_PART_BYTES,MAX_CONTENT_PART_BYTES};
