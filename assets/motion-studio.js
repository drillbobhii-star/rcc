(() => {
  const top=document.createElement('button');
  top.className='studio-top';top.type='button';top.textContent='↑';
  top.setAttribute('aria-label','Volver al inicio');top.hidden=true;
  top.addEventListener('click',()=>{
    window.scrollTo({top:0,behavior:'auto'});
    const target=document.querySelector('#heroTitle,h1');
    if(target){target.setAttribute('tabindex','-1');target.focus({preventScroll:true});}
  });
  document.body.append(top);
  let scheduled=false;
  const update=()=>{top.hidden=window.scrollY<650;scheduled=false;};
  window.addEventListener('scroll',()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(update);},{passive:true});
  window.addEventListener('resize',update,{passive:true});update();
  document.querySelectorAll('[data-motion-library]').forEach(button=>button.addEventListener('click',()=>{
    document.getElementById('resetFilters')?.click();
    document.getElementById('webTab')?.click();
    const search=document.getElementById('search');
    if(!search)return;
    search.value='Movimiento RCC';
    search.dispatchEvent(new Event('input',{bubbles:true}));
    const heading=document.getElementById('catalogHeading');
    heading?.scrollIntoView({behavior:'instant',block:'start'});
    heading?.focus({preventScroll:true});
  }));
  document.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&document.getElementById('search')&&!document.querySelector('.modal.open,dialog[open]')){
      event.preventDefault();document.getElementById('search').focus();
    }
  });
})();
