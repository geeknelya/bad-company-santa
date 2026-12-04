/* BAD COMPANY private organizer dashboard — UI, server remains the security boundary */
(function(){
'use strict';
const API='https://bad-company-santa-api.gudkovm393.workers.dev';
const $=id=>document.getElementById(id);
function text(el,msg){if(el)el.textContent=msg;}
const auth=()=>window.Telegram?.WebApp?.initData||'';
let loading=false;
async function request(path,method='GET'){
  const initData=auth();
  if(!initData)throw Error('Открой Mini App через Telegram-бота.');
  const response=await fetch(API+path,{
    method,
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
let unlocked=false;
function hideAdmin(){
  unlocked=false;
  const panel=$('bc-admin-dashboard');
  if(panel){panel.hidden=true;panel.style.display='none';}
}
async function loadAdmin(){
  if(loading||!unlocked)return;
  loading=true;
  const error=$('bc-admin-msg'),dashboard=$('bc-admin-dashboard'),list=$('bc-admin-list');
  if(dashboard){dashboard.hidden=false;dashboard.style.display='';}
  text(error,'🔐 Проверяем доступ…');
  try{
    // Server verifies signed Telegram initData + ADMIN_TELEGRAM_ID before
    // returning anything. A hidden gesture is NOT an access-control mechanism.
    const stats=await request('/api/admin/status');
    if(!unlocked)return;
    if(dashboard){dashboard.hidden=false;dashboard.style.display='';}
    text(error,'Загружаем данные…');
    const data=await request('/api/admin/participants');
    if(!unlocked)return;
    text(error,'');
    if(!dashboard||!list)return;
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
    if(!unlocked)return;
    // Keep diagnostic visible only after the five-tap gesture.
    // Previously a 403 silently hid the panel, making the gesture look broken.
    if(e.message.startsWith('Нет прав администратора')){
      if(dashboard){dashboard.hidden=false;dashboard.style.display='';}
      text(error,'🔒 Доступ пока не настроен: проверь ADMIN_TELEGRAM_ID в Cloudflare. Он должен совпадать с Telegram ID твоего аккаунта.');
      return;
    }
    if(dashboard){dashboard.hidden=false;dashboard.style.display='';}
    text(error,'⚠️ '+e.message);
  }finally{loading=false}
}
const heading=document.querySelector('#admin .heading');
let presses=0,lastPress=0;
if(heading){
  heading.style.touchAction='manipulation';
  heading.addEventListener('click',event=>{
    if(event.target instanceof Element && event.target.closest('button'))return;
    const now=Date.now();
    presses=(now-lastPress>3500)?1:presses+1;
    lastPress=now;
    if(presses>=5){
      presses=0;
      unlocked=true;
      void loadAdmin();
    }
  });
}
const previousGo=window.go;
window.go=function(id){
  if(id!=='admin'||!document.getElementById('admin')?.classList.contains('active')){
    hideAdmin();presses=0;
  }
  previousGo(id);
};
const refresh=$('bc-admin-refresh');
if(refresh)refresh.addEventListener('click',()=>{if(unlocked)void loadAdmin();});
const activation=$('bc-welcome-activate');
if(activation)activation.addEventListener('click',async ()=>{
 if(!unlocked)return;
 activation.disabled=true;
 const status=$('bc-welcome-status');
 text(status,'⏳ Подключаем приветствие…');
 try{
  const result=await request('/api/admin/activate-welcome','POST');
  if(result.success)text(status,'✅ Готово! Отправь /start боту в Telegram, чтобы проверить приветствие.');
  else text(status,'⚠️ Сервер не подтвердил активацию.');
 }catch(error){
  if(String(error.message).includes('Another webhook'))
   text(status,'⚠️ У бота уже работает другой webhook. Мы не стали заменять его. Напиши мне — проверим, как добавить приветствие без нарушения текущей работы.');
  else text(status,'⚠️ '+(error.message||'Ошибка подключения'));
 }finally{activation.disabled=false}
});
const dryRun=$('bc-draw-preview');
if(dryRun)dryRun.addEventListener('click',async ()=>{
 if(!unlocked)return;
 dryRun.disabled=true;
 const status=$('bc-draw-preview-status'),list=$('bc-draw-preview-pairs');
 if(list)list.replaceChildren();
 text(status,'🎲 Формируем случайные тестовые пары…');
 try{
  const result=await request('/api/admin/draw-preview');
  if(!unlocked)return;
  if(!result.ready){
   text(status,'⚠️ '+(result.reason||'Не удалось проверить распределение')+
      '. Участников: '+result.participants+'.');
   return;
  }
  const checks=result.checks||{};
  if(!checks.everyone_gives_once||!checks.everyone_receives_once||!checks.no_self)
   throw Error('Проверка уникальности пар не пройдена.');
  text(status,'✅ Пробная жеребьёвка прошла успешно: '+result.participants+
    ' участников, никто не получил себя. Пары не сохранены. Настоящих назначений: '+result.actual_drawn+'.');
  if(!list)return;
  for(const [index,pair] of (result.pairs||[]).entries()){
   const card=document.createElement('div');
   card.style.cssText='padding:12px;margin:9px 0;border-radius:12px;background:rgba(78,29,100,.46);border:1px solid #a354c7';
   const label=document.createElement('strong');
   label.textContent=(index+1)+'. '+(pair.giver_name||'Участник')+' → '+(pair.recipient_name||'Участник');
   const note=document.createElement('p');
   note.className='note';note.style.margin='5px 0 0';
   note.textContent='WePlay: '+(pair.giver_weplay||'—')+' → '+(pair.recipient_weplay||'—');
   card.append(label,note);list.append(card);
  }
 }catch(e){if(unlocked)text(status,'⚠️ '+(e.message||'Ошибка пробной жеребьёвки'))}
 finally{dryRun.disabled=false}
});

})();
