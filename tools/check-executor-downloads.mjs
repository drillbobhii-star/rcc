import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('assets/executor-downloads.js','utf8');
const html=fs.readFileSync('index.html','utf8');

assert.doesNotMatch(html,/background-music|musicPanel|musicExplorer|playlist de música/);
assert(!fs.existsSync('netlify/functions/music-search.mts'));

// The catalog has one Native Banner before the script grid. The 300x250
// unit belongs to the executor verifier and is not loaded globally as well.
assert.equal((html.match(/bauval\.org\/21\/9aad4bb1cd81bcc09dea7e57f5e75fe7/g)||[]).length,1);
assert.equal((html.match(/container-9aad4bb1cd81bcc09dea7e57f5e75fe7/g)||[]).length,1);
assert.doesNotMatch(html,/bauval\.org\/22\/c52d327315212dfaf635f4d3380ed946/);
assert.match(html,/rcc-ad-native-infeed[\s\S]*?<div class="grid" id="scripts">/);
assert.match(source,/bauval\.org\/22\/c52d327315212dfaf635f4d3380ed946/);
assert.equal((source.match(/bauval\.org\/22\/c52d327315212dfaf635f4d3380ed946/g)||[]).length,1);
assert.doesNotMatch(source,/¿Estás seguro|deadline|Date\.now\(\)\s*<\s*deadline/);
assert.match(source,/document\.addEventListener\('visibilitychange'/);
assert.match(source,/VERIFICACIÓN DE DESCARGA/);

const openScriptStart=html.indexOf('async function openScript(')>=0?html.indexOf('async function openScript('):html.indexOf('function openScript(');
const warning=html.slice(html.indexOf('function executorWarning('),openScriptStart);
const detect={};vm.runInNewContext(warning,detect);
for(const code of ['loadstring(x)','game:HttpGet(x)','HTTPGET(x)'])assert.match(detect.executorWarning({code}),/data-open-executors/);
assert.equal(detect.executorWarning({code:'print(1)'}),'');

let now=0,dialog,active,focus=null,intervalId=0,visibilityHandler=null;
const intervals=new Map(),destinations=[],nodes=new Map(),stored=new Map();
class Element {
  constructor(tag){
    this.tagName=tag;this.children=[];this.events={};this.hidden=false;this.disabled=false;
    this.attributes={};this.style={};this.textContent='';this.innerHTML='';this.src='';
  }
  append(...items){this.children.push(...items);}
  setAttribute(k,v){this.attributes[k]=String(v);}
  addEventListener(k,fn){(this.events[k]??=[]).push(fn);}
  dispatch(k,event={}){for(const fn of this.events[k]||[])fn(event);}
  querySelector(selector){if(!nodes.has(selector))nodes.set(selector,new Element(selector));return nodes.get(selector);}
  focus(){focus=this;}
  showModal(){this.open=true;}
  close(){this.open=false;this.dispatch('close');}
  click(){this.dispatch('click',{target:this});}
}
const document={
  hidden:false,
  body:new Element('body'),
  querySelector(selector){if(!nodes.has(selector))nodes.set(selector,new Element(selector));return nodes.get(selector);},
  createElement(tag){const el=new Element(tag);if(tag==='dialog')dialog=el;return el;},
  addEventListener(k,fn){if(k==='click')active=fn;if(k==='visibilitychange')visibilityHandler=fn;}
};
const sessionStorage={
  setItem(k,v){stored.set(k,String(v));},
  getItem(k){return stored.has(k)?stored.get(k):null;},
  removeItem(k){stored.delete(k);}
};
vm.runInNewContext(source,{
  document,URL,sessionStorage,
  Date:{now:()=>now},
  setInterval(fn){const id=++intervalId;intervals.set(id,fn);return id;},
  clearInterval(id){intervals.delete(id);},
  window:{location:{assign(url){destinations.push(url);}}}
});

const get=selector=>nodes.get(selector);
const buttons=get('.executor-options').children;
assert.equal(buttons.length,9);

const declaredPlatforms=[['PC · Windows'],['PC · Windows'],[],['PC · Windows'],['Móvil · Android'],['Móvil · Android'],[],['PC · Windows'],['PC · Windows']];
buttons.forEach((button,index)=>{
  const badges=button.children[2].children[2].children;
  assert.equal(badges.length,3);
  assert.deepEqual(badges.filter(badge=>badge.className.includes('is-declared')).map(badge=>badge.children[0].textContent),declaredPlatforms[index]);
  for(const badge of badges){
    assert.match(badge.innerHTML,/aria-hidden="true"/);
    assert.match(badge.children[1].textContent,/^(Indicado por la fuente|Por confirmar)$/);
  }
});
const corestrapOption=buttons[8];
assert.match(corestrapOption.children[2].children[3].textContent,/Launcher · no ejecutor/);
assert.match(corestrapOption.children[2].children[4].textContent,/Funciona como launcher alternativo de Roblox/);
assert.match(corestrapOption.children[2].children[4].textContent,/No ejecuta scripts/);
for(const button of buttons)assert(fs.existsSync(button.children[0].src));

const trigger=new Element('button');
trigger.closest=()=>trigger;
let prevented=false,stopped=false;
const open=()=>active({target:trigger,preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
open();
assert(dialog.open&&prevented&&stopped);
assert.equal(typeof visibilityHandler,'function');

buttons[0].click();
assert.match(get('#executorConfirmHeading').textContent,/Verificando la fuente de Solara/);
assert.match(get('#executorCountdown').textContent,/10 segundos/);
assert.equal(get('#executorProceed').disabled,true);
assert.equal(stored.get('rcc.executor.pendingUrl'),'https://getsolara.dev/download/');
assert.equal(get('#executorAdFrame').children.length,2);
assert.equal(get('#executorAdFrame').children[1].src,'https://bauval.org/22/c52d327315212dfaf635f4d3380ed946');
assert.equal(get('#executorProgress').attributes['aria-valuenow'],'0');
get('#executorProceed').click();
assert.equal(destinations.length,0);

now=3000;
for(const fn of intervals.values())fn();
assert.equal(get('#executorProgress').attributes['aria-valuenow'],'30');
assert.equal(get('#executorProceed').disabled,true);

document.hidden=true;
visibilityHandler();
assert.equal(intervals.size,0);
assert.match(get('#executorCountdown').textContent,/pausada/i);
now=20000;
visibilityHandler();
assert.equal(intervals.size,0);
document.hidden=false;
visibilityHandler();
assert.equal(intervals.size,1);
assert.match(get('#executorCountdown').textContent,/7 segundos/);

now=26999;
for(const fn of intervals.values())fn();
assert.equal(get('#executorProceed').disabled,true);
now=27000;
for(const fn of [...intervals.values()])fn();
assert.equal(get('#executorProceed').disabled,false);
assert.equal(get('#executorProgress').attributes['aria-valuenow'],'100');
get('#executorProceed').click();
assert.deepEqual(destinations,['https://getsolara.dev/download/']);
assert.equal(dialog.open,false);
assert.equal(intervals.size,0);
assert.equal(stored.size,0);
assert.equal(focus,trigger);
assert.equal(get('#executorAdFrame').children.length,2);

open();
buttons[4].click();
assert.match(get('#executorCountdown').textContent,/10 segundos/);
assert.equal(get('#executorAdFrame').children.length,2);
get('#executorCancel').click();
assert.equal(intervals.size,0);
assert.equal(stored.size,0);
assert.equal(focus,buttons[4]);

open();
buttons[2].click();
now+=10000;
for(const fn of [...intervals.values()])fn();
stored.set('rcc.executor.pendingUrl','https://attacker.example/fake');
get('#executorProceed').click();
assert.deepEqual(destinations,['https://getsolara.dev/download/','https://www.xeno.onl/downloads']);
assert.equal(dialog.open,false);
assert.equal(intervals.size,0);
assert.equal(stored.size,0);

open();
buttons[1].click();
assert.match(get('#executorCountdown').textContent,/10 segundos/);
let escaped=false;
dialog.dispatch('keydown',{stopPropagation(){escaped=true;}});
assert(escaped);
const image=buttons[0].children[0],fallback=buttons[0].children[1];
image.dispatch('error');
assert(image.hidden&&!fallback.hidden);
dialog.close();
assert.equal(intervals.size,0);
assert.equal(stored.size,0);

open();
corestrapOption.click();
assert.match(get('#executorConfirmHeading').textContent,/Corestrap/);
const corestrapDetails=get('#executorDestination');
assert.match(corestrapDetails.textContent,/v2\.12\.0/);
assert.match(corestrapDetails.textContent,/Microsoft \.NET 6 Desktop Runtime/);
assert.match(corestrapDetails.textContent,/fuera de soporte desde el 12 de noviembre de 2024/);
assert.match(corestrapDetails.textContent,/Roblox Studio debe estar instalado/);
assert.match(corestrapDetails.textContent,/Funciona como launcher de Roblox/);
assert.match(corestrapDetails.textContent,/no es un executor y no ejecuta scripts/);
assert.match(corestrapDetails.textContent,/no significan que el launcher esté roto/);
assert.equal(corestrapDetails.children[0].href,'https://dotnet.microsoft.com/en-us/download/dotnet/6.0');
assert.equal(get('#executorProceed').disabled,true);
assert.match(get('#executorAdStatus').textContent,/independiente de la descarga/);
assert.equal(get('#executorAdFrame').children.length,2);
get('#executorCancel').click();

get('#executorAdFrame').children[1].dispatch('error');
assert.equal(get('#executorAdFrame').hidden,true);
assert.equal(get('#executorAdFrame').style.minHeight,'0');
assert.equal(get('#executorAdFrame').style.display,'none');
assert.match(get('#executorAdStatus').textContent,/no pudo cargarse/i);
console.log('Executor verifier OK: single 10-second flow, one lazy ad unit, visibility pause/resume, early-click rejection, exact URL allow-list, cancellation, reopen reset, focus return and collapsed ad-error fallback. Native Banner remains a single in-feed placement.');