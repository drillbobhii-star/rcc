(() => {
  'use strict';
  const requestedView = new URLSearchParams(window.location.search).get('view');
  if (requestedView === 'studio' || requestedView === 'social') {
    document.body.classList.remove('rcc-neo-ui');
    return;
  }
  const $ = id => document.getElementById(id);
  const welcome = $('rccNeoWelcome');
  const companion = $('rccNeoCompanion');
  const storageKey = 'rcc.neo.welcome.seen.v2';
  function markWelcomeSeen(){try{localStorage.setItem(storageKey,'1')}catch{}}
  function closeWelcome(focusHome=true){
    if(!welcome)return;
    welcome.hidden=true;
    document.body.classList.remove('rcc-neo-welcome-open');
    markWelcomeSeen();
    if(focusHome){$('catalogHeading')?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'auto'});}
  }
  function goHome(){closeWelcome(false);$('libraryTab')?.click();window.scrollTo({top:0,behavior:'auto'});$('catalogHeading')?.focus({preventScroll:true});}
  function openCompanion(){if(!companion)return;if(typeof companion.showModal==='function')companion.showModal();else companion.setAttribute('open','');}
  function closeCompanion(){if(!companion)return;if(typeof companion.close==='function')companion.close();else companion.removeAttribute('open');}
  function showWelcome(){
    if(!welcome)return;
    let seen=false;try{seen=localStorage.getItem(storageKey)==='1'}catch{}
    if(seen)return;
    welcome.hidden=false;document.body.classList.add('rcc-neo-welcome-open');
    welcome.querySelector('[data-rcc-welcome-next]')?.focus({preventScroll:true});
  }
  function stepTwo(){
    const first=$('rccNeoWelcomeOne'),second=$('rccNeoWelcomeTwo');
    if(first)first.hidden=true;if(second)second.hidden=false;
    welcome?.setAttribute('aria-labelledby','rccNeoWelcomeStepTwoTitle');
    second?.querySelector('button[data-rcc-welcome-enter]')?.focus({preventScroll:true});
  }
  welcome?.addEventListener('click',event=>{if(event.target===welcome)closeWelcome()});
  welcome?.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const focusable=[...welcome.querySelectorAll('button:not([disabled]),a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(n=>!n.closest('[hidden]')&&n.getClientRects().length);
    if(!focusable.length)return;
    const first=focusable[0],last=focusable[focusable.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
  });
  welcome?.querySelectorAll('[data-rcc-welcome-close]').forEach(b=>b.addEventListener('click',()=>closeWelcome()));
  welcome?.querySelectorAll('[data-rcc-welcome-enter]').forEach(b=>b.addEventListener('click',goHome));
  welcome?.querySelector('[data-rcc-open-guided-tour]')?.addEventListener('click',()=>{closeWelcome(false);window.RCCGuidedTour?.open?.()});
  welcome?.querySelector('[data-rcc-welcome-next]')?.addEventListener('click',stepTwo);
  welcome?.querySelector('.rcc-neo-welcome-logo')?.addEventListener('click',goHome);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&welcome&&!welcome.hidden)closeWelcome()});
  document.querySelectorAll('[data-rcc-open-companion]').forEach(b=>b.addEventListener('click',openCompanion));
  companion?.querySelector('[data-rcc-close-companion]')?.addEventListener('click',closeCompanion);
  companion?.addEventListener('click',event=>{if(event.target===companion)closeCompanion()});
  const actions={
    library:()=>$('libraryTab')?.click(),trending:()=>$('trendingTab')?.click(),
    games:()=>$('gamesTab')?.click(),studio:()=>$('studioTab')?.click(),
    executors:()=>$('executorsMainBtn')?.click(),favorites:()=>$('favoritesBtn')?.click(),
    settings:()=>$('appearanceToggle')?.click(),
    profile:()=>{const p=$('authEmail');(p&&!p.hidden?p:$('loginBtn'))?.click()},
    notifications:()=>{const b=document.querySelector('.notification-bell');if(b)b.click();else $('loginBtn')?.click()},
    lab:()=>{if(typeof window.openRccLab==='function')window.openRccLab();else window.location.hash='analysis'},
    compare:()=>{const p=$('codeCompare');if(p){p.open=true;p.scrollIntoView({behavior:'auto',block:'start'})}}
  };
  companion?.querySelectorAll('[data-rcc-action]').forEach(b=>b.addEventListener('click',()=>{const action=b.dataset.rccAction;closeCompanion();actions[action]?.()}));
  $('logoHome')?.addEventListener('click',event=>{event.preventDefault();goHome()});
  $('welcomeHelp')?.addEventListener('click',()=>{
    if(!welcome)return;
    welcome.hidden=false;$('rccNeoWelcomeOne').hidden=false;$('rccNeoWelcomeTwo').hidden=true;
    welcome.setAttribute('aria-labelledby','rccNeoWelcomeTitle');document.body.classList.add('rcc-neo-welcome-open');
    $('rccNeoWelcomeOne')?.querySelector('[data-rcc-welcome-next]')?.focus({preventScroll:true});
  });
  showWelcome();
})();
