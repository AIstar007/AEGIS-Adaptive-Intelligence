'use strict';
const railMarkup=`<aside id="rail">
<a class="logo" href="#dashboard"><img src="/favicon.svg" width="35" alt=""> AEGIS</a>
<nav aria-label="Workspace">
<small>Workspace</small>
<a href="#dashboard" data-icon="grid">Dashboard</a>
<a href="#assistant" data-icon="spark">Assistant</a>
<a href="#tickets" data-icon="ticket">Tickets <b id="badge"></b></a>
<a href="#board" data-icon="kanban">Board</a>
<a href="/review.html" data-icon="shield">Refund review</a>
<a href="#monitor" data-icon="pulse">Monitoring</a>
<a href="/support.html" data-icon="ticket">Customer portal</a>
<small>Tools</small>
<a href="/payments.html" data-icon="shield">Payment tests</a>
<a href="/lab.html" data-icon="lab">Research lab</a>
<button id="accountButton" data-icon="shield">Team sign-in</button>
<button id="export" data-icon="download">Export tickets</button>
</nav>
<div class="local"><span data-icon="disk">Local workspace</span><p>Saved in this browser only. Export tickets before clearing site data.</p></div>
</aside>
`;
document.body.insertAdjacentHTML('afterbegin',railMarkup);
const rail=document.getElementById('rail');
if(!document.getElementById('dashboard')){
 rail.querySelector('#export').remove();
 rail.querySelector('#accountButton').remove();
 for(const a of rail.querySelectorAll('a')){
  if(a.getAttribute('href').startsWith('#'))a.href='/'+a.hash;
  else if(a.pathname===location.pathname){a.classList.add('on');a.setAttribute('aria-current','page');}
 }
}
const toggle=document.createElement('button');
toggle.className='menu';
toggle.setAttribute('aria-expanded','false');
toggle.setAttribute('aria-controls','rail');
toggle.textContent='Menu';
rail.prepend(toggle);
function menu(open){
 rail.classList.toggle('expanded',open);
 toggle.setAttribute('aria-expanded',String(open));
 toggle.textContent=open?'Close':'Menu';
}
toggle.onclick=()=>menu(!rail.classList.contains('expanded'));
rail.querySelector('nav').addEventListener('click',()=>menu(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&rail.classList.contains('expanded')){menu(false);toggle.focus()}});
const icons = {
 kanban:'M3 4h18v16H3zM8 8v7m4-7v3m4-3v9',
 list:'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1',
 bell:'M5 10a7 7 0 0 1 14 0c0 6 2 6 2 8H3c0-2 2-2 2-8zm5 11h4',
 spark:'M10 3Q10 12 2 12Q10 12 10 21Q10 12 18 12Q10 12 10 3ZM19 2v6m-3-3h6',
 bars:'M4 20V10h2v10zM11 20V4h2v16zM18 20V8h2v12z',
 trend:'M2 18l7-9 5 5 8-10',
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 ticket:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M15 5v3m0 3v2m0 3v3',
 shield:'M12 2 3 6q0 12 9 16 9-4 9-16z M8 11l3 3 5-5',
 pulse:'M2 12h5l3-9 4 18 3-9h5',
 lab:'M9 3h6m-5 0v7L4 20q0 1 1 1h14q1 0 1-1l-6-10V3M8 14h8',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 disk:'M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0v12a9 3 0 1 0 18 0V6M3 12a9 3 0 1 0 18 0',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 plus:'M12 4v16M4 12h16',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
 check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
 alert:'M12 3 2 21h20zM12 9v5m0 3v.1'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(n=>n.insertAdjacentHTML('afterbegin',icon(n.dataset.icon)));
