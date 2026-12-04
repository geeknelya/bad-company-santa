/* BAD COMPANY | Private Secret Santa conversations */
(function(){
'use strict';
const API='https://bad-company-santa-api.gudkovm393.workers.dev';
const $=id=>document.getElementById(id);
let mode='ward', busy=false, open=false;
const tma=()=>window.Telegram?.WebApp?.initData||'';
function messageStatus(value){
 const el=$('bc-chat-status');if(el)el.textContent=value||'';
}
function setModeStyles(){
 for(const key of ['ward','santa']){
  const btn=$('bc-chat-'+key);
  if(!btn)continue;
  btn.classList.toggle('selected',mode===key);
  btn.style.borderColor=mode===key?'#dc83ff':'#a35bc1';
  btn.style.background=mode===key?'#8231ad':'#31123f';
 }
}
async function request(method,body){
 if(!tma())throw Error('Открой Mini App через Telegram-бота.');
 const c=new AbortController();
 const timeout=setTimeout(()=>c.abort(),12000);
 try{
  const path='/api/chat'+(method==='GET'?'?with='+encodeURIComponent(mode):'');
  const response=await fetch(API+path,{
   method,
   headers:{Authorization:'tma '+tma(),...(body?{'Content-Type':'application/json'}:{})},
   body:body?JSON.stringify(body):undefined,
   signal:c.signal,
   cache:'no-store'
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok){
   if(response.status===409)return {status:'pending'};
   if(response.status===401)throw Error('Авторизация Telegram истекла. Перезапусти приложение.');
   if(response.status===429)throw Error('Подожди 5 секунд перед следующим сообщением.');
   throw Error(result.error||'Ошибка сервера');
  }
  return result;
 }catch(e){if(e.name==='AbortError')throw Error('Сервер не отвечает. Проверь интернет.');throw e}
 finally{clearTimeout(timeout)}
}
function drawMessages(rows){
 const list=$('bc-chat-list');if(!list)return;
 list.replaceChildren();
 if(!rows.length){
  const empty=document.createElement('p');empty.className='note';
  empty.textContent='Сообщений пока нет. Можешь написать первым!';
  list.append(empty);return;
 }
 for(const m of rows){
  const wrap=document.createElement('div');
  wrap.style.cssText='max-width:90%;margin:12px 0;padding:12px 14px;border:1px solid #aa59d4;border-radius:16px;white-space:pre-wrap;overflow-wrap:anywhere;'+(m.mine?'margin-left:auto;background:#60218c':'margin-right:auto;background:#291037');
  const who=document.createElement('div');who.style.cssText='font-size:12px;font-weight:700;opacity:.85;margin-bottom:5px';
  who.textContent=m.mine?'Ты':(mode==='ward'?'🎁 Подопечный':'🎅 Твой Тайный Санта');
  const body=document.createElement('div');body.textContent=m.body||'';
  const date=document.createElement('div');date.style.cssText='text-align:right;font-size:11px;opacity:.65;margin-top:8px';
  if(Number.isFinite(m.created_at))date.textContent=new Date(m.created_at*1000).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  wrap.append(who,body,date);list.append(wrap);
 }
}
async function loadChat(){
 if(busy)return;
 busy=true;const seenMode=mode;
 const list=$('bc-chat-list'),send=$('bc-chat-send'),field=$('message');
 if(list)list.textContent='💌 Загружаем сообщения…';
 if(send)send.disabled=true;
 if(field)field.disabled=true;
 messageStatus('');
 try{
  const data=await request('GET');
  if(mode!==seenMode)return;
  if(data.status==='pending'){
   open=false;
   if(list)list.textContent='🔒 Анонимные сообщения станут доступны после жеребьёвки 6 декабря в 23:59 МСК.';
   return;
  }
  open=true;
  drawMessages(data.messages||[]);
  if(send)send.disabled=false;
  if(field)field.disabled=false;
 }catch(e){
  open=false;
  if(list)list.textContent='⚠️ '+(e.message||'Ошибка');
 }finally{busy=false;if(mode!==seenMode)queueMicrotask(()=>void loadChat());}
}
function selectChat(next){
 if(next!=='ward'&&next!=='santa')return;
 mode=next;setModeStyles();void loadChat();
}
async function sendChat(){
 if(busy||!open)return;
 const field=$('message'),send=$('bc-chat-send');
 const body=(field?.value||'').trim();
 if(!body){messageStatus('Напиши сообщение перед отправкой.');return}
 if(body.length>1000){messageStatus('Не больше 1000 символов.');return}
 busy=true;if(send)send.disabled=true;
 messageStatus('Отправляем…');
 try{
  const response=await request('POST',{with:mode,body});
  if(response.status==='pending'){open=false;messageStatus('Жеребьёвка ещё не завершена.');return}
  if(!response.success)throw Error('Сервер не подтвердил отправку.');
  if(field)field.value='';
  messageStatus('✅ Отправлено анонимно.');
 }catch(e){messageStatus('⚠️ '+(e.message||'Ошибка отправки'))}
 finally{busy=false;if(send)send.disabled=!open}
 if(open)void loadChat();
}
window.bcChatSelect=selectChat;
window.bcChatSend=()=>void sendChat();
window.bcChatRefresh=()=>void loadChat();
const previousGo=window.go;
window.go=function(id){
 previousGo(id);
 if(id==='messages')void loadChat();
};
setModeStyles();
})();
