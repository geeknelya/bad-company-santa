/* BAD COMPANY navigation repair. Safe to remove without losing user data. */
(function(){
'use strict';
const config=[['home','🏠','Главная'],['tree','🎄','Наша ёлка'],['create','🎨','Украшение'],['admin','⚙️','Управление']];
const nav=document.createElement('nav');nav.className='bc-nav-2026';nav.setAttribute('aria-label','Нижняя навигация');
for(const [id,emoji,label] of config){const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',label);b.dataset.route=id;const icon=document.createElement('i');icon.textContent=emoji;const text=document.createElement('span');text.textContent=label;b.append(icon,text);b.addEventListener('click',()=>{if(typeof window.go==='function')window.go(id)});nav.append(b)}
document.body.append(nav);
function select(id){for(const b of nav.children)b.classList.toggle('active',b.dataset.route===id)}
const originalGo=window.go;
if(typeof originalGo==='function'){window.go=function(id){originalGo(id);select(id)}}
select('home');
/* The prior prototype ornaments were local demo placeholders. Hide them in the tree without deleting stored creations. */
const tree=document.getElementById('treebox');
if(tree){
const snow=document.createElement('div');snow.className='bc-tree-snow';snow.setAttribute('aria-hidden','true');
for(let i=0;i<36;i++){const f=document.createElement('span');f.textContent=i%3===0?'❄':'•';f.style.setProperty('--left',((i*47.39)%100)+'%');f.style.setProperty('--size',(7+i%8)+'px');f.style.setProperty('--speed',(8+i%13)+'s');f.style.setProperty('--delay',(-i*.63)+'s');snow.append(f)}
tree.append(snow);
}
})();
