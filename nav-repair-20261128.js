/* BAD COMPANY navigation repair. Safe to remove without losing user data. */
(function(){
'use strict';
const config=[['home','🏠','Главная'],['admin','⚙️','Управление']];
const nav=document.createElement('nav');nav.className='bc-nav-2026';nav.setAttribute('aria-label','Нижняя навигация');
for(const [id,emoji,label] of config){const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',label);b.dataset.route=id;const icon=document.createElement('i');icon.textContent=emoji;const text=document.createElement('span');text.textContent=label;b.append(icon,text);b.addEventListener('click',()=>{if(typeof window.go==='function')window.go(id)});nav.append(b)}
document.body.append(nav);
function select(id){for(const b of nav.children)b.classList.toggle('active',b.dataset.route===id)}
const originalGo=window.go;
if(typeof originalGo==='function'){window.go=function(id){if(id==='tree'||id==='create')id='home';originalGo(id);select(id)}}
select('home');
/* Tree and ornament UI disabled by request; stored local data untouched. */
})();
