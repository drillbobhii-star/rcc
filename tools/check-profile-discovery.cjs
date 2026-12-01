// Browser regression: directory pagination, global suggestions and newly registered profiles.
const {chromium}=require(require('node:path').resolve(process.argv[2],'playwright'));
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}});context.setDefaultTimeout(15000);
  const profiles=Array.from({length:106},(_,i)=>({user_id:'test-'+String(i).padStart(3,'0'),display_name:'Persona '+String(i).padStart(3,'0'),avatar_url:'',show_roblox:false,is_creator:false,created_at:new Date(Date.UTC(2025,0,1)+i*86400000).toISOString()}));
  let failed=false,queries=[];
  await context.route('**/rest/v1/rcc_public_profiles*',route=>{
   const url=new URL(route.request().url()),term=url.searchParams.get('or')||'';queries.push(url);
   assert(!url.searchParams.get('select').includes('email'));
   if(failed)return route.fulfill({status:503,json:{message:'Temporary test outage'}});
   let rows=profiles.filter(p=>!term||term.includes(p.display_name)||!term.includes('Fuera')&&!term.includes('Recién'));
   if(term.includes('Fuera'))rows=profiles.filter(p=>p.display_name.includes('Fuera'));
   if(term.includes('Recién'))rows=profiles.filter(p=>p.display_name.includes('Recién'));
   const range=route.request().headers()['range']||'0-48';
   const [offset,end]=range.split('-').map(Number),limit=end-offset+1;
   rows.sort((a,b)=>Number(b.is_creator)-Number(a.is_creator)||String(b.created_at||'').localeCompare(String(a.created_at||'')));
   const pageRows=rows.slice(offset,offset+limit);
   return route.fulfill({headers:{'content-range':`${offset}-${Math.max(offset,pageRows.length?offset+pageRows.length-1:offset)}/${rows.length}`,'access-control-expose-headers':'Content-Range'},json:pageRows});
  });
  await context.route('**/thumbnails.roblox.com/v1/users/avatar-headshot*',route=>route.fulfill({json:{data:[{state:'Completed',imageUrl:'https://tr.rbxcdn.com/test-headshot.png'}]}}));
  await context.route('**/api/workbench',route=>route.fulfill({json:{settings:{},profiles:[]}}));
  await context.route('**/api/journey',route=>route.fulfill({json:{completed:true,state:null}}));
  profiles[0].roblox_id='12345';profiles[0].show_roblox=true;profiles[0].is_creator=true;
  profiles[95].display_name='Fuera de los destacados';
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.argv[3]||'http://localhost:8889',{waitUntil:'domcontentloaded'});
  await page.locator('.social-code-preview').first().waitFor();
  assert(await page.locator('#scripts .script-category-image').first().isVisible(),'Category artwork must be visible in social posts');
  assert(await page.locator('.social-wordmark .rcc-monogram').isVisible());
  await page.getByRole('button',{name:'Ejecutores compatibles',exact:true}).click();await page.locator('#executorDrawer[open]').waitFor();await page.keyboard.press('Escape');
  await page.locator('[data-social-nav=people]').click();
  assert(await page.evaluate(()=>document.body.classList.contains('rcc-directory-open')),'Directory button must open the dedicated view');
  await page.locator('#wbDirectoryBack').click();
  assert(!(await page.evaluate(()=>document.body.classList.contains('rcc-directory-open'))),'Back button must close the dedicated view');
  await page.locator('[data-social-nav=people]').click();
  await page.waitForFunction(()=>document.querySelectorAll('.social-person-card').length===24);
  await page.waitForFunction(()=>document.querySelector('.social-person-card img')?.src==='https://tr.rbxcdn.com/test-headshot.png');
  assert.equal((await page.locator('#wbProfilesStatus').textContent()).trim(),'Perfiles actualizados.','The public directory must not reveal member totals');
  assert(queries.every(url=>!url.searchParams.has('count')),'Profile queries must not request exact member counts');
  const more=page.locator('#wbProfiles + button');
  assert.equal(await page.locator('.social-person-name').first().textContent(),'Persona 000','RCC creator must remain pinned before newer registrations');
  assert.equal(await page.locator('.social-person-name').nth(1).textContent(),'Persona 105','Newest regular member must follow the creator');
  assert(queries.some(url=>(url.searchParams.get('order')||'').includes('created_at.desc')),'Directory queries must sort by registration date');
  while(await page.locator('.social-person-card').count()<106){const before=await page.locator('.social-person-card').count();await more.click();await page.waitForFunction(n=>document.querySelectorAll('.social-person-card').length>n,before);}
  assert.equal(await page.locator('.social-person-card').count(),106,'Pagination must expose every profile without a total counter');
  assert(await more.isHidden(),'Load more must disappear when no more profiles remain');
  const input=page.locator('#wbProfileQuery');await input.click();
  await page.waitForFunction(()=>document.querySelectorAll('#wbProfileSuggestions [role=option]').length===8);
  await page.getByRole('button',{name:'Cargar más nombres',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#wbProfileSuggestions [role=option]').length===16);
  await input.fill('Fuera');await page.locator('#wbProfileSuggestions').getByText('Fuera de los destacados',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.social-person-card').length===1);
  await input.press('ArrowDown');assert(await page.locator('#wbProfileSuggestions [role=option]').evaluate(el=>el===document.activeElement));
  await page.keyboard.press('Escape');assert(await page.locator('#wbProfileSuggestions').isHidden());
  profiles.push({user_id:'new-test',display_name:'Recién registrado',avatar_url:'',show_roblox:false,is_creator:false,created_at:new Date().toISOString()});
  await input.fill('Recién');await page.locator('#wbProfileSuggestions').getByText('Recién registrado',{exact:true}).waitFor();
  // Focus refresh discovers a new registration without reloading the site.
  profiles.push({user_id:'new-test-2',display_name:'Recién llegado',avatar_url:'',show_roblox:false,is_creator:false,created_at:new Date(Date.now()+1000).toISOString()});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.locator('#wbProfileSuggestions').getByText('Recién llegado',{exact:true}).waitFor();
  failed=true;await input.fill('error');await page.locator('#wbProfileSuggestions').getByText('No se pudieron cargar los nombres.',{exact:true}).waitFor();
  failed=false;await page.locator('#wbProfileSuggestions').getByRole('button',{name:'Reintentar',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('#wbProfileSuggestions [role=option]').length===8);
  await page.setViewportSize({width:390,height:844});assert(!(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)));
  await page.locator('[data-social-nav=home]').click();assert(await page.locator('.social-mobile-brand .rcc-monogram').isVisible());assert(!(await page.evaluate(()=>document.body.classList.contains('rcc-directory-open'))),'Social home navigation must close the directory view');
  await page.locator('.social-more').click();await page.getByRole('button',{name:'Ejecutores compatibles',exact:true}).click();await page.locator('#executorDrawer[open]').waitFor();
  assert.deepEqual(errors,[]);assert(queries.some((url,index)=>index>1));
  await page.keyboard.press('Escape');await page.screenshot({path:'/tmp/rcc-mobile.png'});
  console.log('Profile discovery OK: all 106 profiles paginated; suggestions beyond first 20; incremental names, keyboard, new registrations, focus refresh, outage/retry, mobile executor access and visible artwork/logo.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
