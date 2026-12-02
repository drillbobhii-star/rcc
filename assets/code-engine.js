// RCC Obfuscator 2.0 — conservative source transforms. Never execute pasted code.
export const LANGUAGES = Object.freeze({
  lua: 'Lua / Luau', javascript: 'JavaScript', typescript: 'TypeScript',
  python: 'Python', java: 'Java', csharp: 'C#', kotlin: 'Kotlin'
});
const LANGUAGE_KEYS = Object.keys(LANGUAGES);

function readString(source, start, language) {
  const ch = source[start];
  let prefix = '', quote = '', kind = 'quoted', transformable = true;
  if (language === 'lua') {
    const long = ch === '[' ? /^\[(=*)\[/.exec(source.slice(start)) : null;
    if (long) {
      const close = ']' + long[1] + ']';
      const end = source.indexOf(close, start + long[0].length);
      return { end: end < 0 ? source.length : end + close.length, closed: end >= 0, type: 'string', transformable: false };
    }
    if (ch === String.fromCharCode(96)) return readQuoted(source,start,String.fromCharCode(96),'',language,'template',false);
    if (ch !== '"' && ch !== "'") return null;
    quote = source[start];
  } else if (language === 'python') {
    if (!('"\''.includes(ch) || 'rRuUbBfF'.includes(ch))) return null;
    const m = /^(?:(br|rb|fr|rf|r|u|b|f))?("""|'''|"|')/i.exec(source.slice(start));
    if (!m) return null;
    prefix = m[1] || ''; quote = m[2]; kind = quote.length === 3 ? 'triple' : 'quoted';
    transformable = quote.length === 1 && !/[rf]/i.test(prefix);
  } else if (language === 'csharp') {
    if (!(ch === String.fromCharCode(34) || ch === String.fromCharCode(39) || ch === '$' || ch === '@')) return null;
    const m = /^(@\$|\$@|@\$\$+|\$+@?|@)?("{3,}|"|')/.exec(source.slice(start));
    if (!m) return null;
    prefix = m[1] || ''; quote = m[2]; kind = quote.length > 1 ? 'raw' : 'quoted';
    transformable = !prefix && quote === '"';
  } else if (language === 'javascript' || language === 'typescript') {
    if (ch === String.fromCharCode(96)) return readQuoted(source,start,String.fromCharCode(96),'',language,'template',false);
    if (ch !== '"' && ch !== "'") return null;
    quote = source[start];
  } else if (language === 'java' || language === 'kotlin') {
    if (source.startsWith('"""', start)) { quote = '"""'; kind = 'triple'; transformable = false; }
    else if (ch === '"' || ch === "'") { quote = ch; if (quote === "'") {kind='char';transformable=false;} }
    else return null;
  } else return null;
  return readQuoted(source,start,quote,prefix,language,kind,transformable);
}

function readQuoted(source,start,quote,prefix,language,kind,transformable) {
  const openEnd = start + prefix.length + quote.length;
  let i = openEnd;
  const triple = quote.length >= 3;
  const verbatim = language === 'csharp' && prefix.includes('@');
  const raw = language === 'python' && /r/i.test(prefix);
  while (i < source.length) {
    if (source[i] === '\\' && !verbatim && !(language === 'kotlin' && triple) && !(language === 'csharp' && kind === 'raw')) { i+=2; continue; }
    if (triple) {
      if (source.startsWith(quote,i)) return {end:i+quote.length,contentEnd:i,openEnd,quote,prefix,closed:true,type:kind==='char'?'char':'string',transformable:false,kind};
    } else if (verbatim && source[i] === '"') {
      if (source[i+1] === '"') { i+=2; continue; }
      return {end:i+1,contentEnd:i,openEnd,quote,prefix,closed:true,type:'string',transformable:false,kind};
    } else if (source[i] === quote) return {end:i+quote.length,contentEnd:i,openEnd,quote,prefix,closed:true,type:kind==='template'?'interpolation':'string',transformable:transformable && !raw,kind};
    i++;
  }
  return {end:source.length,contentEnd:source.length,openEnd,quote,prefix,closed:false,type:kind==='template'?'interpolation':'string',transformable:false,kind};
}

function readComment(source,start,language) {
  if (language === 'lua' && source.startsWith('--',start)) {
    const long = /^--\[(=*)\[/.exec(source.slice(start));
    if (long) { const close=']'+long[1]+']'; const end=source.indexOf(close,start+long[0].length); return {end:end<0?source.length:end+close.length,closed:end>=0}; }
    const end=source.indexOf('\n',start); return {end:end<0?source.length:end,closed:true};
  }
  if (language === 'python' && source[start] === '#') { const end=source.indexOf('\n',start); return {end:end<0?source.length:end,closed:true}; }
  if (!['javascript','typescript','java','csharp','kotlin'].includes(language)) return null;
  if (source.startsWith('//',start)) { const end=source.indexOf('\n',start); return {end:end<0?source.length:end,closed:true}; }
  if (source.startsWith('/*',start)) {
    let i=start+2, depth=1; const nested=language==='kotlin';
    while(i<source.length && depth) {
      if(nested && source.startsWith('/*',i)){depth++;i+=2;}
      else if(source.startsWith('*/',i)){depth--;i+=2;}
      else i++;
    }
    return {end:i,closed:depth===0};
  }
  return null;
}

function preserveComment(text,language) {
  if (/^(\/\*!|\/\*\s*@license|\/\/\s*@license|--\s*@license)/i.test(text) || /SPDX-License-Identifier|copyright/i.test(text)) return true;
  if(language==='lua') return /^--!\s*(strict|nonstrict|optimize|native|nolint)/i.test(text);
  if(language==='python') return /^#(?:.*coding[:=]|\s*(?:!|type:|noqa\b|pylint:|pyright:|mypy:|fmt:\s*(?:off|on)|pragma:))/i.test(text);
  if(language==='javascript'||language==='typescript') return /^\/\/[#@]\s*(?:sourceURL|sourceMappingURL)|^\/\/\/\s*<reference\b|^\/\/(?:\s*@ts-(?:check|nocheck|ignore|expect-error)\b)|^\/\*\*/i.test(text);
  return false;
}

export function tokenize(source,language='lua') {
  if(!LANGUAGE_KEYS.includes(language)) language='lua';
  const tokens=[]; let i=0, codeStart=0;
  const code=end=>{if(end>codeStart)tokens.push({type:'code',text:source.slice(codeStart,end)});};
  while(i<source.length){
    const comment=readComment(source,i,language);
    if(comment){code(i);const text=source.slice(i,comment.end);tokens.push({type:'comment',text,closed:comment.closed,preserve:preserveComment(text,language)});i=comment.end;codeStart=i;continue;}
    const string=readString(source,i,language);
    if(string){code(i);const text=source.slice(i,string.end);const kotlinInterpolation=language==='kotlin'&&string.type==='string'&&text.includes('$');const csharpInterpolation=language==='csharp'&&string.prefix.includes('$');tokens.push({...string,start:i,text,type:kotlinInterpolation||csharpInterpolation?'interpolation':string.type,transformable:string.transformable&&!kotlinInterpolation&&!csharpInterpolation,preserve:false});i=string.end;codeStart=i;continue;}
    i++;
  }
  code(source.length); return tokens;
}

const RULES = {
  lua: [[/\blocal\b/,3],[/\bthen\b|\belseif\b|\brepeat\b|\buntil\b/,3],[/\bfunction\b[^;{}]*\bend\b/,2],[/\b(?:game|workspace|script)\s*[:.]/,5],[/\bloadstring\s*\(/,3],[/\b(?:pairs|ipairs)\s*\(/,2]],
  python: [[/\b(?:async\s+)?def\s+[A-Za-z_]\w*\s*\(/,4],[/\bfrom\s+[\w.]+\s+import\b/,3],[/\belif\b|\bexcept\b|\bwith\b/,2],[/\bself\s*\./,2],[/\b__name__\b/,3],[/\b(?:None|True|False)\b/,1]],
  typescript: [[/\binterface\s+[A-Za-z_$]\w*/,4],[/\btype\s+[A-Za-z_$]\w*\s*=/,4],[/\benum\s+[A-Za-z_$]\w*/,3],[/:\s*(?:string|number|boolean|unknown|any|void|never)\b/,3],[/\bsatisfies\s+[A-Za-z_$]/,3],[/\b(?:import|export)\s+type\b/,4]],
  javascript: [[/\b(?:const|let|var)\s+[A-Za-z_$]\w*\s*=/,2],[/=>/,3],[/\bconsole\s*\./,2],[/\b(?:document|window)\s*\./,2],[/\b(?:import|export)\b/,1],[/\bmodule\.exports\b/,3]],
  java: [[/\bpackage\s+[\w.]+\s*;/,4],[/\bimport\s+java\./,4],[/\bpublic\s+(?:static\s+)?(?:class|interface|enum)\b/,3],[/\bSystem\s*\.\s*out\b/,3],[/@Override\b/,3],[/\bpublic\s+static\s+void\s+main\s*\(/,4]],
  csharp: [[/\busing\s+System(?:\.\w+)*\s*;/,4],[/\bnamespace\s+[\w.]+/,2],[/\bConsole\s*\.\s*Write(?:Line)?\s*\(/,4],[/\bget\s*;\s*set\s*;/,3],[/\bpublic\s+(?:static\s+)?(?:class|record|interface)\b/,2],[/\bTask(?:<|\s+)/,2],[/\bpublic\s+static\s+void\s+Main\s*\(/,4]],
  kotlin: [[/\bfun\s+(?:main|[A-Za-z_]\w*)\s*\(/,4],[/\bdata\s+class\b/,4],[/\bval\s+[A-Za-z_]\w*\s*:/,3],[/\bwhen\s*\(/,3],[/\bprintln\s*\(/,2],[/\bpackage\s+[\w.]+\s*(?:\n|$)/,1],[/\?\./,2],[/\bobject\s*:/,2]]
};

export function detectDetailed(source) {
  if(!source || !source.trim()) return {language:'unknown',confidence:0,scores:{}};
  const scores={};
  for(const language of LANGUAGE_KEYS){
    const clean=tokenize(source,language).filter(t=>t.type==='code').map(t=>t.text).join(' ');
    scores[language]=RULES[language].reduce((sum,[pattern,weight])=>sum+(pattern.test(clean)?weight:0),0);
  }
  const ranked=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
  const best=ranked[0]?.[0]||'unknown', top=ranked[0]?.[1]||0, second=ranked[1]?.[1]||0;
  const confidence=top?Math.min(.99,top/(top+second+2)):0;
  if(top<2 || top-second<1) return {language:'unknown',confidence,scores};
  return {language:best,confidence,scores};
}
export function detect(source){return detectDetailed(source).language;}

function encodeLiteral(token,language){
  if(!token.transformable || token.type!=='string' || token.text.includes('\\')) return token.text;
  const start=token.openEnd-token.start;
  const end=token.contentEnd-token.start;
  const body=token.text.slice(start,end); let out='';
  if(language==='python'&&/[bB]/.test(token.prefix)&&[...body].some(ch=>ch.codePointAt(0)>127))return token.text;
  if(language==='kotlin'&&body.includes('$'))return token.text;
  for(const ch of body){
    const cp=ch.codePointAt(0);
    if(cp===10||cp===13||cp<32||cp===0x2028||cp===0x2029){out+=ch;continue;}
    if(language==='lua') out+=cp<127?'\\'+String(cp).padStart(3,'0'):ch;
    else if(language==='javascript'||language==='typescript') out+=cp<=255?'\\x'+cp.toString(16).padStart(2,'0'):cp<=65535?'\\u'+cp.toString(16).padStart(4,'0'):(()=>{const n=cp-65536;return '\\u'+(0xD800+(n>>10)).toString(16)+'\\u'+(0xDC00+(n&1023)).toString(16);})();
    else if(language==='python') out+=cp<=255?'\\x'+cp.toString(16).padStart(2,'0'):cp<=65535?'\\u'+cp.toString(16).padStart(4,'0'):'\\U'+cp.toString(16).padStart(8,'0');
    else out+=(ch==='"'||ch==='\\')?ch:cp<=65535?'\\u'+cp.toString(16).padStart(4,'0'):ch;
  }
  return token.prefix+token.quote+out+token.quote;
}

function encodeIntegers(text,language){
  if(language==='javascript'||language==='typescript')return text; // Regex literals make source-only numeric rewriting ambiguous.
  return text.replace(/(^|[^\w.$])((?:0|[1-9]\d(?:_?\d)*))(?=$|[^\w.])/g,(whole,before,literal)=>{
    const normalized=literal.replace(/_/g,'');
    if(normalized.length>16||normalized==='0')return whole;
    const value=Number(normalized);
    if(!Number.isSafeInteger(value)||value<0)return whole;
    if((language==='java'||language==='csharp')&&value>2147483647)return whole;
    if(language==='lua'&&value>9007199254740991)return whole;
    return before+'0x'+value.toString(16);
  });
}
function banner(language){
  const message='Created by RCC Obfuscator 2.0';
  if(language==='lua')return '-- '+message;
  if(language==='python')return '# '+message;
  return '/* '+message+' */';
}
function addBanner(source,language){
  const stamp=banner(language); if(source.split(/\r?\n/,4).some(line=>line.trim()===stamp))return source;
  const lines=source.match(/.*(?:\r\n|\n|$)/g)||[]; let offset=0;
  if(lines[0]?.startsWith('#!'))offset+=lines[0].length;
  if(language==='python'){
    const first=lines[offset?1:0]||'';
    if(/^\s*#.*coding[:=]\s*[-\w.]+/.test(first))offset+=first.length;
  }
  return source.slice(0,offset)+stamp+(source.includes('\r\n')?'\r\n':'\n')+source.slice(offset);
}
function normalizeOptions(method,reinforce){
  if(method&&typeof method==='object'){
    const profile=method.profile||'balanced';
    return {profile,removeComments:method.removeComments??profile!=='light',encodeStrings:method.encodeStrings??(profile==='balanced'||profile==='strong'),encodeNumbers:method.encodeNumbers??profile==='strong',confirmUnknown:method.confirmUnknown===true};
  }
  const profile=method==='comments'?'light':method==='strings'?'balanced':reinforce?'strong':'balanced';
  return {profile,removeComments:method!=='strings',encodeStrings:method!=='comments',encodeNumbers:reinforce===true,confirmUnknown:false};
}

export function obfuscate(source,language,method='combined',reinforce=false){
  if(!LANGUAGE_KEYS.includes(language))throw new Error('Selecciona un lenguaje compatible.');
  if(!source||!source.trim())throw new Error('Pega un código antes de continuar.');
  const options=normalizeOptions(method,reinforce), detected=detectDetailed(source);
  if(detected.language!=='unknown'&&detected.language!==language)throw new Error('El código parece ser '+LANGUAGES[detected.language]+', pero seleccionaste '+LANGUAGES[language]+'. Cambia el lenguaje antes de ofuscar.');
  if(detected.language==='unknown'&&!options.confirmUnknown)throw new Error('No se pudo confirmar el lenguaje. Selecciónalo manualmente y confirma antes de continuar.');
  const tokens=tokenize(source,language);
  for(const token of tokens)if(token.closed===false)throw new Error('Se encontró una cadena o comentario sin cerrar. Revisa el código original.');
  const result=tokens.map(token=>{
    if(token.type==='comment'&&options.removeComments&&!token.preserve)return token.text.replace(/[^\r\n]/g,' ');
    if(token.type==='string'&&options.encodeStrings)return encodeLiteral(token,language);
    if(token.type==='code'&&options.encodeNumbers)return encodeIntegers(token.text,language);
    return token.text;
  }).join('');
  return addBanner(result,language);
}

// Describes the selected catalog entry first; unknown inputs use observable code facts.
export function analyzeCode(source,catalog=[]){
  const normalize=value=>value.replace(/\r\n/g,'\n').trim();
  const entry=catalog.find(item=>normalize(item.code)===normalize(source));
  const language=detect(source), labels={lua:'Lua / Luau',javascript:'JavaScript',typescript:'TypeScript',python:'Python',java:'Java',csharp:'C#',kotlin:'Kotlin',unknown:'lenguaje sin confirmar'};
  const clean=tokenize(source,language==='unknown'?'lua':language).filter(t=>t.type==='code').map(t=>t.text).join(' '), lines=[];
  if(entry){lines.push(entry.name,entry.game?'Juego / contexto: '+entry.game:'Origen: biblioteca RCC',entry.description||'Sin descripción publicada.');if(entry.compatibility?.context)lines.push('Dónde usarlo: '+entry.compatibility.context);if(entry.compatibility?.requirements)lines.push('Requisitos: '+entry.compatibility.requirements);}
  else lines.push('Análisis del fragmento · '+labels[language]);
  const facts=[
    [/\bloadstring\s*\(/,'Compila una cadena como código. El contenido descargado puede cambiar; su función real no se puede deducir del loader.'],
    [/\b(?:HttpGet|GetAsync|fetch)\s*\(/,'Realiza una petición de red a una fuente externa.'],[/\bInstance\s*\.\s*new\s*\(/,'Crea objetos de Roblox; revisa sus clases y Parent para saber dónde aparecen.'],
    [/\b(?:ScreenGui|TextLabel|TextButton|SurfaceGui)\b/,'Contiene elementos de interfaz o texto para Roblox.'],[/\bTweenService\b/,'Configura transiciones o animaciones mediante TweenService.'],
    [/\bWalkSpeed\s*=/,'Asigna la velocidad de movimiento de un personaje.'],[/\bHealth\s*=/,'Modifica la salud; su efecto depende del contexto de servidor o cliente.'],
    [/\b(?:DataStoreService|GetDataStore)\b/,'Accede al almacenamiento persistente de Roblox.'],[/\b(?:Touched|Triggered|PlayerAdded|MouseButton1Click)\s*:/,'Conecta eventos: el comportamiento se activa al interactuar o entrar un jugador.'],
    [/\btable\s*\.\s*sort\s*\(/,'Ordena una tabla con la comparación indicada.'],[/\bmath\s*\.\s*random\s*\(/,'Genera valores aleatorios.'],[/\b(?:for|while|repeat)\b/,'Repite operaciones mediante un bucle.'],
    [/\b(?:print|warn)\s*\(/,'Escribe mensajes en la consola.'],[/\b(?:addEventListener|querySelector|getElementById)\s*\(/,'Consulta elementos o conecta interacciones de una página web.']
  ];
  const observations=facts.filter(([pattern])=>pattern.test(clean)).map(([,description])=>description);
  const functions=[...clean.matchAll(/\bfunction\s+([\w.:]+)\s*\(/g)].map(match=>match[1]);
  const urls=[...new Set(source.match(/https?:\/\/[^\s"'<>]+/g)||[])].slice(0,6);
  if(observations.length)lines.push('\nOperaciones observadas:',...observations.map(item=>'• '+item));
  if(functions.length)lines.push('Funciones declaradas: '+functions.slice(0,20).join(', '));
  if(urls.length)lines.push('Direcciones incluidas:\n'+urls.join('\n'));
  lines.push(source.split('\n').length+' líneas · '+source.length+' caracteres.');
  if(!entry&&!observations.length)lines.push('No hay señales suficientes para explicar su propósito. No se inventa una función ni un juego.');
  lines.push('Lectura estática orientativa: no ejecuta el código ni inspecciona dependencias remotas.');
  return lines.join('\n\n');
}
 || ch === '@')) return null;
    const m = /^(\$@|@\$\$+|\$+@?|@)?("{3,}|"|')/.exec(source.slice(start));
    if (!m) return null;
    prefix = m[1] || ''; quote = m[2]; kind = quote.length > 1 ? 'raw' : 'quoted';
    transformable = !prefix && quote === '"';
  } else if (language === 'javascript' || language === 'typescript') {
    if (ch === String.fromCharCode(96)) return readQuoted(source,start,String.fromCharCode(96),'',language,'template',false);
    if (ch !== '"' && ch !== "'") return null;
    quote = source[start];
  } else if (language === 'java' || language === 'kotlin') {
    if (source.startsWith('"""', start)) { quote = '"""'; kind = 'triple'; transformable = false; }
    else if (ch === '"' || ch === "'") { quote = ch; if (quote === "'") {kind='char';transformable=false;} }
    else return null;
  } else return null;
  return readQuoted(source,start,quote,prefix,language,kind,transformable);
}

function readQuoted(source,start,quote,prefix,language,kind,transformable) {
  const openEnd = start + prefix.length + quote.length;
  let i = openEnd;
  const triple = quote.length >= 3;
  const verbatim = language === 'csharp' && prefix.includes('@');
  const raw = language === 'python' && /r/i.test(prefix);
  while (i < source.length) {
    if (source[i] === '\\' && !verbatim && !(language === 'kotlin' && triple) && !(language === 'csharp' && kind === 'raw')) { i+=2; continue; }
    if (triple) {
      if (source.startsWith(quote,i)) return {end:i+quote.length,contentEnd:i,openEnd,quote,prefix,closed:true,type:kind==='char'?'char':'string',transformable:false,kind};
    } else if (verbatim && source[i] === '"') {
      if (source[i+1] === '"') { i+=2; continue; }
      return {end:i+1,contentEnd:i,openEnd,quote,prefix,closed:true,type:'string',transformable:false,kind};
    } else if (source[i] === quote) return {end:i+quote.length,contentEnd:i,openEnd,quote,prefix,closed:true,type:kind==='template'?'interpolation':'string',transformable:transformable && !raw,kind};
    i++;
  }
  return {end:source.length,contentEnd:source.length,openEnd,quote,prefix,closed:false,type:kind==='template'?'interpolation':'string',transformable:false,kind};
}

function readComment(source,start,language) {
  if (language === 'lua' && source.startsWith('--',start)) {
    const long = /^--\[(=*)\[/.exec(source.slice(start));
    if (long) { const close=']'+long[1]+']'; const end=source.indexOf(close,start+long[0].length); return {end:end<0?source.length:end+close.length,closed:end>=0}; }
    const end=source.indexOf('\n',start); return {end:end<0?source.length:end,closed:true};
  }
  if (language === 'python' && source[start] === '#') { const end=source.indexOf('\n',start); return {end:end<0?source.length:end,closed:true}; }
  if (!['javascript','typescript','java','csharp','kotlin'].includes(language)) return null;
  if (source.startsWith('//',start)) { const end=source.indexOf('\n',start); return {end:end<0?source.length:end,closed:true}; }
  if (source.startsWith('/*',start)) {
    let i=start+2, depth=1; const nested=language==='kotlin';
    while(i<source.length && depth) {
      if(nested && source.startsWith('/*',i)){depth++;i+=2;}
      else if(source.startsWith('*/',i)){depth--;i+=2;}
      else i++;
    }
    return {end:i,closed:depth===0};
  }
  return null;
}

function preserveComment(text,language) {
  if (/^(\/\*!|\/\*\s*@license|\/\/\s*@license|--\s*@license)/i.test(text) || /SPDX-License-Identifier|copyright/i.test(text)) return true;
  if(language==='lua') return /^--!\s*(strict|nonstrict|optimize|native|nolint)/i.test(text);
  if(language==='python') return /^#(?:.*coding[:=]|\s*(?:!|type:|noqa\b|pylint:|pyright:|mypy:|fmt:\s*(?:off|on)|pragma:))/i.test(text);
  if(language==='javascript'||language==='typescript') return /^\/\/[#@]\s*(?:sourceURL|sourceMappingURL)|^\/\/\/\s*<reference\b/i.test(text);
  return false;
}

export function tokenize(source,language='lua') {
  if(!LANGUAGE_KEYS.includes(language)) language='lua';
  const tokens=[]; let i=0, codeStart=0;
  const code=end=>{if(end>codeStart)tokens.push({type:'code',text:source.slice(codeStart,end)});};
  while(i<source.length){
    const comment=readComment(source,i,language);
    if(comment){code(i);const text=source.slice(i,comment.end);tokens.push({type:'comment',text,closed:comment.closed,preserve:preserveComment(text,language)});i=comment.end;codeStart=i;continue;}
    const string=readString(source,i,language);
    if(string){code(i);const text=source.slice(i,string.end);const kotlinInterpolation=language==='kotlin'&&string.type==='string'&&text.includes('$');tokens.push({...string,start:i,text,type:kotlinInterpolation?'interpolation':string.type,transformable:string.transformable&&!kotlinInterpolation,preserve:false});i=string.end;codeStart=i;continue;}
    i++;
  }
  code(source.length); return tokens;
}

const RULES = {
  lua: [[/\blocal\b/,3],[/\bthen\b|\belseif\b|\brepeat\b|\buntil\b/,3],[/\bfunction\b[^;{}]*\bend\b/,2],[/\b(?:game|workspace|script)\s*[:.]/,5],[/\bloadstring\s*\(/,3],[/\b(?:pairs|ipairs)\s*\(/,2]],
  python: [[/\b(?:async\s+)?def\s+[A-Za-z_]\w*\s*\(/,4],[/\bfrom\s+[\w.]+\s+import\b/,3],[/\belif\b|\bexcept\b|\bwith\b/,2],[/\bself\s*\./,2],[/\b__name__\b/,3],[/\b(?:None|True|False)\b/,1]],
  typescript: [[/\binterface\s+[A-Za-z_$]\w*/,4],[/\btype\s+[A-Za-z_$]\w*\s*=/,4],[/\benum\s+[A-Za-z_$]\w*/,3],[/:\s*(?:string|number|boolean|unknown|any|void|never)\b/,3],[/\bsatisfies\s+[A-Za-z_$]/,3],[/\b(?:import|export)\s+type\b/,4]],
  javascript: [[/\b(?:const|let|var)\s+[A-Za-z_$]\w*\s*=/,2],[/=>/,3],[/\bconsole\s*\./,2],[/\b(?:document|window)\s*\./,2],[/\b(?:import|export)\b/,1],[/\bmodule\.exports\b/,3]],
  java: [[/\bpackage\s+[\w.]+\s*;/,4],[/\bimport\s+java\./,4],[/\bpublic\s+(?:static\s+)?(?:class|interface|enum)\b/,3],[/\bSystem\s*\.\s*out\b/,3],[/@Override\b/,3],[/\bpublic\s+static\s+void\s+main\s*\(/,4]],
  csharp: [[/\busing\s+System(?:\.\w+)*\s*;/,4],[/\bnamespace\s+[\w.]+/,2],[/\bConsole\s*\.\s*Write(?:Line)?\s*\(/,4],[/\bget\s*;\s*set\s*;/,3],[/\bpublic\s+(?:static\s+)?(?:class|record|interface)\b/,2],[/\bTask(?:<|\s+)/,2],[/\bpublic\s+static\s+void\s+Main\s*\(/,4]],
  kotlin: [[/\bfun\s+(?:main|[A-Za-z_]\w*)\s*\(/,4],[/\bdata\s+class\b/,4],[/\bval\s+[A-Za-z_]\w*\s*:/,3],[/\bwhen\s*\(/,3],[/\bprintln\s*\(/,2],[/\bpackage\s+[\w.]+\s*(?:\n|$)/,1],[/\?\./,2],[/\bobject\s*:/,2]]
};

export function detectDetailed(source) {
  if(!source || !source.trim()) return {language:'unknown',confidence:0,scores:{}};
  const scores={};
  for(const language of LANGUAGE_KEYS){
    const clean=tokenize(source,language).filter(t=>t.type==='code').map(t=>t.text).join(' ');
    scores[language]=RULES[language].reduce((sum,[pattern,weight])=>sum+(pattern.test(clean)?weight:0),0);
  }
  const ranked=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
  const best=ranked[0]?.[0]||'unknown', top=ranked[0]?.[1]||0, second=ranked[1]?.[1]||0;
  const confidence=top?Math.min(.99,top/(top+second+2)):0;
  if(top<2 || top-second<1) return {language:'unknown',confidence,scores};
  return {language:best,confidence,scores};
}
export function detect(source){return detectDetailed(source).language;}

function encodeLiteral(token,language){
  if(!token.transformable || token.type!=='string' || token.text.includes('\\')) return token.text;
  const start=token.openEnd-token.start;
  const end=token.contentEnd-token.start;
  const body=token.text.slice(start,end); let out='';
  if(language==='python'&&/[bB]/.test(token.prefix)&&[...body].some(ch=>ch.codePointAt(0)>127))return token.text;
  if(language==='kotlin'&&body.includes('$'))return token.text;
  for(const ch of body){
    const cp=ch.codePointAt(0);
    if(cp===10||cp===13||cp<32){out+=ch;continue;}
    if(language==='lua') out+=cp<127?'\\'+String(cp).padStart(3,'0'):ch;
    else if(language==='javascript'||language==='typescript') out+=cp<=255?'\\x'+cp.toString(16).padStart(2,'0'):cp<=65535?'\\u'+cp.toString(16).padStart(4,'0'):(()=>{const n=cp-65536;return '\\u'+(0xD800+(n>>10)).toString(16)+'\\u'+(0xDC00+(n&1023)).toString(16);})();
    else if(language==='python') out+=cp<=255?'\\x'+cp.toString(16).padStart(2,'0'):cp<=65535?'\\u'+cp.toString(16).padStart(4,'0'):'\\U'+cp.toString(16).padStart(8,'0');
    else out+=(ch==='"'||ch==='\\')?ch:cp<=65535?'\\u'+cp.toString(16).padStart(4,'0'):ch;
  }
  return token.prefix+token.quote+out+token.quote;
}

function encodeIntegers(text,language){
  if(language==='javascript'||language==='typescript')return text; // Regex literals make source-only numeric rewriting ambiguous.
  return text.replace(/(^|[^\w.$])((?:0|[1-9]\d(?:_?\d)*))(?=$|[^\w.])/g,(whole,before,literal)=>{
    const normalized=literal.replace(/_/g,'');
    if(normalized.length>16||normalized==='0')return whole;
    const value=Number(normalized);
    if(!Number.isSafeInteger(value)||value<0)return whole;
    if((language==='java'||language==='csharp')&&value>2147483647)return whole;
    if(language==='lua'&&value>9007199254740991)return whole;
    return before+'0x'+value.toString(16);
  });
}
function banner(language){
  const message='Created by RCC Obfuscator 2.0';
  if(language==='lua')return '-- '+message;
  if(language==='python')return '# '+message;
  return '/* '+message+' */';
}
function addBanner(source,language){
  const stamp=banner(language); if(source.includes(stamp))return source;
  const lines=source.match(/.*(?:\r\n|\n|$)/g)||[]; let offset=0;
  if(lines[0]?.startsWith('#!'))offset+=lines[0].length;
  if(language==='python'){
    const first=lines[offset?1:0]||'';
    if(/^\s*#.*coding[:=]\s*[-\w.]+/.test(first))offset+=first.length;
  }
  return source.slice(0,offset)+stamp+(source.includes('\r\n')?'\r\n':'\n')+source.slice(offset);
}
function normalizeOptions(method,reinforce){
  if(method&&typeof method==='object'){
    const profile=method.profile||'balanced';
    return {profile,removeComments:method.removeComments??profile!=='light',encodeStrings:method.encodeStrings??(profile==='balanced'||profile==='strong'),encodeNumbers:method.encodeNumbers??profile==='strong',confirmUnknown:method.confirmUnknown===true};
  }
  const profile=method==='comments'?'light':method==='strings'?'balanced':reinforce?'strong':'balanced';
  return {profile,removeComments:method!=='strings',encodeStrings:method!=='comments',encodeNumbers:reinforce===true,confirmUnknown:false};
}

export function obfuscate(source,language,method='combined',reinforce=false){
  if(!LANGUAGE_KEYS.includes(language))throw new Error('Selecciona un lenguaje compatible.');
  if(!source||!source.trim())throw new Error('Pega un código antes de continuar.');
  const options=normalizeOptions(method,reinforce), detected=detectDetailed(source);
  if(detected.language!=='unknown'&&detected.language!==language)throw new Error('El código parece ser '+LANGUAGES[detected.language]+', pero seleccionaste '+LANGUAGES[language]+'. Cambia el lenguaje antes de ofuscar.');
  if(detected.language==='unknown'&&!options.confirmUnknown)throw new Error('No se pudo confirmar el lenguaje. Selecciónalo manualmente y confirma antes de continuar.');
  const tokens=tokenize(source,language);
  for(const token of tokens)if(token.closed===false)throw new Error('Se encontró una cadena o comentario sin cerrar. Revisa el código original.');
  const result=tokens.map(token=>{
    if(token.type==='comment'&&options.removeComments&&!token.preserve)return token.text.replace(/[^\r\n]/g,' ');
    if(token.type==='string'&&options.encodeStrings)return encodeLiteral(token,language);
    if(token.type==='code'&&options.encodeNumbers)return encodeIntegers(token.text,language);
    return token.text;
  }).join('');
  return addBanner(result,language);
}

// Describes the selected catalog entry first; unknown inputs use observable code facts.
export function analyzeCode(source,catalog=[]){
  const normalize=value=>value.replace(/\r\n/g,'\n').trim();
  const entry=catalog.find(item=>normalize(item.code)===normalize(source));
  const language=detect(source), labels={lua:'Lua / Luau',javascript:'JavaScript',typescript:'TypeScript',python:'Python',java:'Java',csharp:'C#',kotlin:'Kotlin',unknown:'lenguaje sin confirmar'};
  const clean=tokenize(source,language==='unknown'?'lua':language).filter(t=>t.type==='code').map(t=>t.text).join(' '), lines=[];
  if(entry){lines.push(entry.name,entry.game?'Juego / contexto: '+entry.game:'Origen: biblioteca RCC',entry.description||'Sin descripción publicada.');if(entry.compatibility?.context)lines.push('Dónde usarlo: '+entry.compatibility.context);if(entry.compatibility?.requirements)lines.push('Requisitos: '+entry.compatibility.requirements);}
  else lines.push('Análisis del fragmento · '+labels[language]);
  const facts=[
    [/\bloadstring\s*\(/,'Compila una cadena como código. El contenido descargado puede cambiar; su función real no se puede deducir del loader.'],
    [/\b(?:HttpGet|GetAsync|fetch)\s*\(/,'Realiza una petición de red a una fuente externa.'],[/\bInstance\s*\.\s*new\s*\(/,'Crea objetos de Roblox; revisa sus clases y Parent para saber dónde aparecen.'],
    [/\b(?:ScreenGui|TextLabel|TextButton|SurfaceGui)\b/,'Contiene elementos de interfaz o texto para Roblox.'],[/\bTweenService\b/,'Configura transiciones o animaciones mediante TweenService.'],
    [/\bWalkSpeed\s*=/,'Asigna la velocidad de movimiento de un personaje.'],[/\bHealth\s*=/,'Modifica la salud; su efecto depende del contexto de servidor o cliente.'],
    [/\b(?:DataStoreService|GetDataStore)\b/,'Accede al almacenamiento persistente de Roblox.'],[/\b(?:Touched|Triggered|PlayerAdded|MouseButton1Click)\s*:/,'Conecta eventos: el comportamiento se activa al interactuar o entrar un jugador.'],
    [/\btable\s*\.\s*sort\s*\(/,'Ordena una tabla con la comparación indicada.'],[/\bmath\s*\.\s*random\s*\(/,'Genera valores aleatorios.'],[/\b(?:for|while|repeat)\b/,'Repite operaciones mediante un bucle.'],
    [/\b(?:print|warn)\s*\(/,'Escribe mensajes en la consola.'],[/\b(?:addEventListener|querySelector|getElementById)\s*\(/,'Consulta elementos o conecta interacciones de una página web.']
  ];
  const observations=facts.filter(([pattern])=>pattern.test(clean)).map(([,description])=>description);
  const functions=[...clean.matchAll(/\bfunction\s+([\w.:]+)\s*\(/g)].map(match=>match[1]);
  const urls=[...new Set(source.match(/https?:\/\/[^\s"'<>]+/g)||[])].slice(0,6);
  if(observations.length)lines.push('\nOperaciones observadas:',...observations.map(item=>'• '+item));
  if(functions.length)lines.push('Funciones declaradas: '+functions.slice(0,20).join(', '));
  if(urls.length)lines.push('Direcciones incluidas:\n'+urls.join('\n'));
  lines.push(source.split('\n').length+' líneas · '+source.length+' caracteres.');
  if(!entry&&!observations.length)lines.push('No hay señales suficientes para explicar su propósito. No se inventa una función ni un juego.');
  lines.push('Lectura estática orientativa: no ejecuta el código ni inspecciona dependencias remotas.');
  return lines.join('\n\n');
}
