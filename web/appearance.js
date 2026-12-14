'use strict';
// Apply saved preferences before page content paints.
const appearance = (() => {
  const root = document.documentElement;
  const themes = ['Forest', 'Ocean', 'Canyon', 'Midnight'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function read(key) {
    try { return localStorage.getItem('aegis.'+key); } catch { return null; }
  }
  function save(key,value) {
    try { localStorage.setItem('aegis.'+key,value); } catch { /* Session-only preferences */ }
  }
  function theme(name) {
    root.dataset.theme = themes.includes(name) ? name : themes[0];
    document.querySelectorAll('[data-swatch]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.swatch===root.dataset.theme));
    const label=document.getElementById('themeName');
    if(label)label.textContent=root.dataset.theme;
  }
  let stopped=read('motion')==='off';
  function motion() {
    const off=stopped||reduced.matches;
    root.dataset.motion=off?'off':'on';
    const b=document.getElementById('motion');
    if(!b)return;
    b.disabled=reduced.matches;
    b.setAttribute('aria-pressed',String(!off));
    b.textContent=reduced.matches?'System motion off':off?'Play animations':'Pause animations';
  }
  theme(read('theme'));
  motion();
  reduced.addEventListener('change',motion);
  window.addEventListener('storage',e=>{
    if(e.key==='aegis.theme')theme(e.newValue);
    if(e.key==='aegis.motion'){stopped=e.newValue==='off';motion();}
  });
  function init() {
    const box=document.createElement('section');
    box.id='appearance';
    box.innerHTML='<div>Theme <b id="themeName"></b></div><div class="swatches">'+themes.map(name=>
      '<button type="button" title="'+name+'" aria-label="'+name+' theme" data-swatch="'+name+'"></button>').join('')+'</div><button id="motion"></button>';
    document.querySelector('#rail .local').before(box);
    box.querySelectorAll('[data-swatch]').forEach(b=>b.onclick=()=>{
      theme(b.dataset.swatch);
      save('theme',b.dataset.swatch);
    });
    document.getElementById('motion').onclick=()=>{
      stopped=!stopped;
      save('motion',stopped?'off':'on');
      motion();
    };
    theme(root.dataset.theme);
    motion();
    for(const banner of document.querySelectorAll('.panorama')){
      const layer=document.createElement('div');
      layer.className='landscape';
      layer.setAttribute('aria-hidden','true');
      layer.innerHTML='<div class="flock">'+[0,1,2,3,4].map(i=>'<i style="--n:'+i+'"></i>').join('')+'</div>'+
        Array.from({length:22},(_,i)=>'<span style="left:'+(i*37%99)+'%;top:'+(30+i*29%70)+'%;animation-delay:-'+(i*.71)+'s"></span>').join('');
      banner.prepend(layer);
      banner.addEventListener('pointermove',e=>{
        if(root.dataset.motion==='off'||e.pointerType!=='mouse')return;
        const r=banner.getBoundingClientRect();
        layer.style.setProperty('--dx',((e.clientX-r.left)/r.width-.5)*16+'px');
        layer.style.setProperty('--dy',((e.clientY-r.top)/r.height-.5)*9+'px');
      });
      banner.addEventListener('pointerleave',()=>{layer.style.cssText='';});
    }
  }
  document.addEventListener('DOMContentLoaded',init);
  return {read,save};
})();

// The shortcut never runs over a ticket editor or another open dialog.
document.addEventListener('DOMContentLoaded',()=>{
  const trigger=document.createElement('button');
  trigger.id='shortcuts';
  trigger.innerHTML='Quick actions <kbd>'+(navigator.platform.includes('Mac')?'⌘':'Ctrl')+' K</kbd>';
  document.querySelector('#rail nav').after(trigger);
  const dialog=document.createElement('dialog');
  dialog.id='commands';
  dialog.setAttribute('aria-label','Quick actions');
  dialog.innerHTML='<div class="row"><h2>Quick actions</h2><button type="button" aria-label="Close quick actions">✕</button></div><input type="search" aria-label="Find an action" placeholder="Find a page, action or theme…" autocomplete="off"><div id="results"></div>';
  document.body.append(dialog);
  const input=dialog.querySelector('input');
  const results=dialog.querySelector('#results');
  const actions=[];
  if(document.getElementById('create')){
    if(team.role!=='viewer')actions.push(['Create a ticket',()=>document.getElementById('create').click()]);
    actions.push(['What is due in the next 4 hours?',()=>openQueue('Due soon')]);
    actions.push(['Who has the most active tickets?',()=>{
      location.hash='dashboard';route();$('dataTab').click();$('workload').scrollIntoView({block:'center'});
    }]);
    actions.push(['Which tickets are unassigned?',()=>{
      openQueue('Active');
      $('owner').value='Unassigned';
      queue();
    }]);
    actions.push(['Open notifications',()=>$('bell').click()]);
    actions.push(['Show overdue tickets',()=>openQueue('Overdue')]);
  }
  document.querySelectorAll('#rail nav a').forEach(a=>{
    actions.push([Array.from(a.childNodes).find(n=>n.nodeType===Node.TEXT_NODE).textContent.trim(),()=>{location.href=a.href;}]);
  });
  document.querySelectorAll('[data-swatch]').forEach(b=>{
    actions.push([b.dataset.swatch+' theme',()=>b.click()]);
  });
  function filter(){
    results.replaceChildren();
    for(const [name,run] of actions){
      if(!name.toLowerCase().includes(input.value.trim().toLowerCase()))continue;
      const b=document.createElement('button');
      b.textContent=name;
      b.onclick=()=>{dialog.close();run();};
      results.append(b);
    }
    if(!results.childElementCount)results.textContent='No matching actions.';
  }
  input.oninput=filter;
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.onkeydown=e=>{
    if(e.key==='Enter'&&e.target===input){e.preventDefault();results.firstElementChild?.click();}
    if(['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();
      const first=e.key==='ArrowDown';
      const next=first?e.target.nextElementSibling:e.target.previousElementSibling;
      if(results.contains(e.target)&&next)next.focus();
      else (first?results.firstElementChild:results.lastElementChild)?.focus();
    }
  };
  trigger.onclick=()=>{
    menu(false);
    input.value='';
    filter();
    dialog.showModal();
    input.focus();
  };
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
      e.preventDefault();
      if(dialog.open)dialog.close();
      else if(!document.querySelector('dialog[open]'))trigger.click();
    }
  });
});
