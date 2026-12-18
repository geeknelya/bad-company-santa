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
    if(response.status===403)throw Error('Нет прав администратора');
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
function hideNotificationTest(){
  const controls=$('bc-admin-notification-test');
  if(controls){controls.hidden=true;controls.style.display='none';}
}
function showNotificationTest(){
  const list=$('bc-admin-list');
  if(!list)return;
  let controls=$('bc-admin-notification-test');
  if(!controls){
    controls=document.createElement('div');
    controls.id='bc-admin-notification-test';
    controls.style.margin='12px 0';
    const button=document.createElement('button');
    button.type='button';
    button.className=$('bc-admin-refresh')?.className||'primary';
    button.textContent='🧪 Проверить уведомления';
    const status=document.createElement('p');
    status.className='note';
    status.setAttribute('role','status');
    status.textContent='Два тестовых уведомления придут только тебе.';
    controls.append(button,status);
    list.before(controls);
    button.addEventListener('click',async()=>{
      if(!unlocked||controls.hidden||button.disabled)return;
      button.disabled=true;
      text(status,'Отправляем тестовые уведомления…');
      try{
        const result=await request('/api/admin/test-notifications','POST');
        if(result.success===true&&result.from_santa===true&&result.from_ward===true){
          text(status,'✅ Telegram принял оба уведомления. Проверь личный чат с ботом.');
        }else{
          text(status,'⚠️ От Санты: '+(result.from_santa===true?'отправлено':'не отправлено')+
            ' · От подопечного: '+(result.from_ward===true?'отправлено':'не отправлено')+
            '. Проверь, что бот не заблокирован.');
        }
      }catch(e){text(status,'⚠️ '+e.message)}
      finally{button.disabled=false}
    });
  }
  controls.hidden=false;
  controls.style.display='';
}
function hideAdmin(){
  unlocked=false;
  hideNotificationTest();
  const panel=$('bc-admin-dashboard');
  if(panel){panel.hidden=true;panel.style.display='none';}
}
async function loadAdmin(){
  if(loading||!unlocked)return;
  loading=true;
  hideNotificationTest();
  const error=$('bc-admin-msg'),dashboard=$('bc-admin-dashboard'),list=$('bc-admin-list');
  if(dashboard){dashboard.hidden=false;dashboard.style.display='';}
  text(error,'🔐 Проверяем доступ…');
  try{
    // Server verifies signed Telegram initData + ADMIN_TELEGRAM_ID before
    // returning anything. A hidden gesture is NOT an access-control mechanism.
    const stats=await request('/api/admin/status');
    if(!unlocked)return;
    if(dashboard){dashboard.hidden=false;dashboard.style.display='';}
    showNotificationTest();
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
      hideNotificationTest();
      if(dashboard){dashboard.hidden=false;dashboard.style.display='';}
      text(error,'🔒 Доступ к этому разделу ограничен.');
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

})();
