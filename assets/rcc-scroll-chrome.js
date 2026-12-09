/* Keep the top search/header available on upward scroll and lift the bottom nav out of app stacking contexts. */
(() => {
  const header=document.querySelector('.app .main > header');
  const nav=document.querySelector('.app .section-tabs');
  if(nav&&new URLSearchParams(location.search).get('view')!=='social')document.body.append(nav);
  if(!header)return;
  let previousY=Math.max(0,window.scrollY||0);
  let scheduled=false;
  const update=()=>{
    const currentY=Math.max(0,window.scrollY||0);
    const delta=currentY-previousY;
    if(currentY<=64||delta<-7)document.body.classList.remove('rcc-header-hidden');
    else if(delta>7)document.body.classList.add('rcc-header-hidden');
    previousY=currentY;
    scheduled=false;
  };
  window.addEventListener('scroll',()=>{
    if(scheduled)return;
    scheduled=true;
    window.requestAnimationFrame(update);
  },{passive:true});
  window.addEventListener('focusin',event=>{
    if(header.contains(event.target))document.body.classList.remove('rcc-header-hidden');
  });
  window.addEventListener('pageshow',()=>{
    previousY=Math.max(0,window.scrollY||0);
    if(previousY<=64)document.body.classList.remove('rcc-header-hidden');
  });
})();