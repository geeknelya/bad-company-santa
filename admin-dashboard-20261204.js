/* BAD COMPANY private organizer dashboard — UI, server remains the security boundary */
(function(){
'use strict';
const API='https://bad-company-santa-api.gudkovm393.workers.dev';
const $=id=>document.getElementById(id);
function text(el,msg){if(el)el.textContent=msg;}
const auth=()=>window.Telegram?.WebApp?.initData||'';
let loading=false;
async function request(path){
  const initData=auth();
  if(!initData)throw Error('Открой Mini App через Telegram-бота.');
  const response=await fetch(API+path,{
    headers:{Authorization:'tma '+initData},
    cache:'no-store'
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok){
    if(response.status===403)throw Error('Нет прав администратора. Убедись, что в Cloudflare задан ADMIN_TELEGRAM_ID.');
    if(response.status===401)throw Error('Авторизация Telegram истекла. Закрой и заново открой приложение.');
    throw Error(result.error||'Ошибка сервера');
  }
  return result;
}
function item(label,value){
  const p=document.createElement('p');
  p.style.margin='9px 0';
  p.style.whiteSpace='pre-wrap';
  p.style.overflowWrap='anywhere';
  const strong=document.createElement('strong');
  strong.textContent=label+': ';
  p.append(strong,document.createTextNode(value||'Не указано'));
  return p;
}
async function loadAdmin(){
  if(loading)return;
  loading=true;
  const info=$('bc-admin-own-id'),error=$('bc-admin-msg'),dashboard=$('bc-admin-dashboard'),list=$('bc-admin-list');
  if(dashboard)dashboard.hidden=true;
  text(error,'Проверяем права администратора…');
  // Show the current user's own ID to facilitate first-time setup.
  try{
    const me=await request('/api/me');
    if(info)info.textContent='Твой Telegram ID: '+me.telegram_id;
  }catch(e){if(info)info.textContent='Не удалось определить Telegram ID: '+e.message;}
  try{
    const [stats,data]=await Promise.all([request('/api/admin/status'),request('/api/admin/participants')]);
    text(error,'✅ Доступ администратора подтверждён.');
    if(!dashboard||!list)return;
    dashboard.hidden=false;
    text($('bc-admin-stats'),'Зарегистрировано: '+stats.participants+' · Назначений: '+stats.drawn);
    list.replaceChildren();
    if(!(data.participants||[]).length){
      list.append(item('Участники','Пока нет зарегистрированных участников'));
      return;
    }
    for(const [index,member] of data.participants.entries()){
      const card=document.createElement('details');
      card.style.padding='12px';
      card.style.margin='12px 0';
      card.style.border='1px solid #b65bdf';
      card.style.borderRadius='16px';
      card.style.background='rgba(36,12,56,.46)';
      const summary=document.createElement('summary');
      summary.style.cursor='pointer';
      summary.style.fontWeight='700';
      summary.textContent=(index+1)+'. '+(member.name||'Участник')+' · '+(member.weplay_id||'WePlay не указан');
      card.append(summary);
      card.append(
        item('Telegram ID',String(member.telegram_id)),
        item('Wildberries',member.wb),
        item('Ozon',member.ozon),
        item('Комментарий',member.comment),
        item('Пожелания',member.wish_text),
        item('Кому дарит',member.recipient_name?member.recipient_name+' · WePlay '+(member.recipient_weplay_id||'—'):'Жеребьёвка ещё не завершена')
      );
      list.append(card);
    }
  }catch(e){
    if(dashboard)dashboard.hidden=true;
    text(error,'🔒 '+e.message);
  }finally{loading=false}
}
const previousGo=window.go;
window.go=function(id){
  previousGo(id);
  if(id==='admin')void loadAdmin();
};
const refresh=$('bc-admin-refresh');
if(refresh)refresh.addEventListener('click',()=>void loadAdmin());
})();
