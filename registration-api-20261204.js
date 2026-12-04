/* BAD COMPANY | Secret Santa: server-backed registration, phase 1.
 * Keep visual design unchanged; never treat localStorage as registration proof.
 */
(function () {
  'use strict';
  const API = 'https://bad-company-santa-api.gudkovm393.workers.dev';
  const tg = window.Telegram && window.Telegram.WebApp;
  const $ = id => document.getElementById(id);
  const status = (text) => {
    const target = $('regstatus');
    if (target) { target.hidden = false; target.textContent = text; }
  };
  if (tg) { try { tg.ready(); } catch (_) {} }

  function signedInitData() {
    return tg && typeof tg.initData === 'string' && tg.initData.length
      ? tg.initData : null;
  }

  async function authorizedRequest(path, options = {}) {
    const initData = signedInitData();
    if (!initData) {
      throw new Error('Открой игру через кнопку мини-приложения в Telegram-боте. В браузере регистрация недоступна.');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(API + path, {
        method: options.method || 'GET',
        headers: {
          'Authorization': 'tma ' + initData,
          ...(options.body ? {'Content-Type':'application/json'} : {})
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
        cache: 'no-store'
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401)
          throw new Error('Сервер отклонил подпись Telegram (401). Проверь в Cloudflare секрет BOT_TOKEN: он должен быть от того же бота, через которого открывается приложение. Затем перезапусти мини-приложение.');
        throw new Error(data.error || 'Сервер временно недоступен. Попробуй ещё раз.');
      }
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('Сервер не ответил. Проверь интернет и повтори.');
      throw error;
    } finally { clearTimeout(timeout); }
  }

  let saving = false;
  window.register = async function () {
    if (saving) return;
    const name = $('name')?.value.trim() || '';
    const weplay = $('weplay')?.value.trim() || '';
    if (!name || !weplay) {
      status('Заполни оба поля: Имя и WePlay ID.');
      return;
    }
    if (name.length > 80 || weplay.length > 100) {
      status('Имя или WePlay ID слишком длинные.');
      return;
    }
    const button = document.querySelector('#register .primary');
    saving = true;
    if (button) button.disabled = true;
    status('Сохраняем анкету на сервере…');
    try {
      const data = await authorizedRequest('/api/register', {
        method: 'POST', body: { name, weplay_id: weplay }
      });
      if (!data.success) throw new Error('Сервер не подтвердил сохранение.');
      // This cache is for convenience only. The D1 record is the source of truth.
      try {
        localStorage.setItem('bc_demo_name', JSON.stringify(name));
        localStorage.setItem('bc_demo_weplay', JSON.stringify(weplay));
      } catch (_) {}
      status('✅ Регистрация сохранена в общей базе BAD COMPANY.');
    } catch (error) {
      status('⚠️ ' + (error.message || 'Не удалось сохранить анкету.'));
    } finally {
      saving = false;
      if (button) button.disabled = false;
    }
  };

  // Read an existing profile from D1 without overwriting anything the user typed.
  async function loadProfile() {
    if (!signedInitData()) return;
    try {
      const data = await authorizedRequest('/api/me');
      if (data.registered && data.profile) {
        const name = $('name'), weplay = $('weplay');
        if (name && !name.value) name.value = data.profile.name || '';
        if (weplay && !weplay.value) weplay.value = data.profile.weplay_id || '';
      }
    } catch (error) {
      // Only show errors when the user requests registration; don't block the home screen.
      console.warn('Registration preload unavailable:', error.message);
    }
  }

  // Phase 2 — addresses, text wishes and participants use the same signed Telegram request.
  // Never claim a successful server save before it returns success:true.
  window.saveFields = async function (ids, target) {
    const isAddress = ids.includes('wb') && ids.includes('ozon');
    const isWish = ids.includes('wish') && ids.length === 1;
    if (!isAddress && !isWish) {
      const field = document.getElementById(target);
      if (field) { field.hidden = false; field.textContent='Эта функция ещё не подключена к серверу.'; }
      return;
    }
    const label = document.getElementById(target);
    const show = value => { if(label){label.hidden=false;label.textContent=value;} };
    const btn = document.querySelector(isAddress?'#addresses .primary':'#wishes .primary');
    if(btn)btn.disabled=true;
    show('Сохраняем в общей базе…');
    try{
      const payload = isAddress ? {
        wb: $('wb')?.value || '', ozon: $('ozon')?.value || '', comment: $('addrcomment')?.value || ''
      } : {wish_text:$('wish')?.value || ''};
      const response=await authorizedRequest(isAddress?'/api/addresses':'/api/wishes',{method:'POST',body:payload});
      if(!response.success)throw new Error('Сервер не подтвердил сохранение.');
      show('✅ Сохранено в общей базе BAD COMPANY.');
    }catch(error){show('⚠️ '+(error.message||'Ошибка сервера'))}
    finally{if(btn)btn.disabled=false}
  };
  window.renderPlayers = async function(){
    const node=$('playerslist');
    if(!node)return;
    node.textContent='Загружаем участников из общей базы…';
    try{
      const result=await authorizedRequest('/api/players');
      node.replaceChildren();
      const p=document.createElement('p');
      p.textContent='Всего участников: '+result.total;
      node.append(p);
      for(const player of result.players){
        const line=document.createElement('div');
        line.style.padding='9px 0';
        line.style.borderBottom='1px solid #ffffff25';
        line.textContent=(player.name||'Участник')+' · WePlay: '+(player.weplay_id||'—');
        node.append(line);
      }
    }catch(e){node.textContent='⚠️ '+(e.message||'Не удалось загрузить список')}
  };
  async function loadSection(id){
    if(id!=='addresses'&&id!=='wishes')return;
    const target=id==='addresses'?'addrstatus':'wishstatus';
    try{
      const response=await authorizedRequest(id==='addresses'?'/api/addresses':'/api/wishes');
      if(id==='addresses'){
        const data=response.addresses||{};
        for(const [key,value] of [['wb',data.wb],['ozon',data.ozon],['addrcomment',data.comment]]){
          const el=$(key);
          if(el && !el.dataset.bcEdited && typeof value==='string' && value.length)el.value=value;
        }
      }else{
        const el=$('wish');
        if(el&&!el.dataset.bcEdited && response.wishes?.wish_text)el.value=response.wishes.wish_text;
      }
    }catch(e){
      const el=$(target);
      if(el){el.hidden=false;el.textContent='⚠️ '+(e.message||'Не удалось загрузить данные');}
    }
  }
  for(const id of ['wb','ozon','addrcomment','wish']){
    const el=$(id);if(el)el.addEventListener('input',()=>{el.dataset.bcEdited='1'});
  }
  const goBeforePhase2=window.go;
  window.go=function(id){
    goBeforePhase2(id);
    if(id==='addresses'||id==='wishes')loadSection(id);
  };
  // Phase 3 — private recipient view. Never query another user's record by ID.
  let wardLoading=false;
  async function loadWard(){
    const panel=document.querySelector('#ward .panel');
    if(!panel || wardLoading)return;
    wardLoading=true;
    const showMessage=message=>{
      panel.replaceChildren();
      const p=document.createElement('p');
      p.className='center';
      p.textContent=message;
      panel.append(p);
    };
    showMessage('🎁 Проверяем жеребьёвку…');
    try{
      const data=await authorizedRequest('/api/ward');
      if(data.status==='pending'){
        showMessage(data.reason==='Draw not completed'
          ? '🎲 Жеребьёвка пока не завершена. Подопечный появится после распределения участников.'
          : '🔒 Подопечный станет доступен 6 декабря 2026 года в 23:59 по Москве.');
        return;
      }
      if(data.status!=='assigned'||!data.recipient){
        showMessage('Подопечный пока не назначен. Попробуй обновить страницу позже.');
        return;
      }
      const person=data.recipient;
      panel.replaceChildren();
      const title=document.createElement('h3');
      title.textContent='🎁 Твой подопечный: '+(person.name||'Участник');
      panel.append(title);
      const fields=[
        ['WePlay ID',person.weplay_id],
        ['Пожелания',person.wish_text],
        ['Wildberries',person.wb],
        ['Ozon',person.ozon],
        ['Комментарий к доставке',person.comment]
      ];
      for(const [label,value] of fields){
        const heading=document.createElement('p');
        heading.style.margin='15px 0 4px';
        const strong=document.createElement('strong');
        strong.textContent=label;
        heading.append(strong);
        const info=document.createElement('p');
        info.style.whiteSpace='pre-wrap';
        info.style.overflowWrap='anywhere';
        info.textContent=value||'Не указано';
        panel.append(heading,info);
      }
      const note=document.createElement('p');
      note.className='note';
      note.textContent='Эти данные предназначены только тебе для подготовки подарка. Не пересылай их другим участникам.';
      panel.append(note);
    }catch(error){
      showMessage('⚠️ '+(error.message||'Не удалось получить подопечного'));
    }finally{wardLoading=false}
  }
  const goBeforeWard=window.go;
  window.go=function(id){
    goBeforeWard(id);
    if(id==='ward')void loadWard();
  };

  // Clarify that photo selection is still device-only until R2 is connected.
  const photoNote=document.querySelector('#wishes .note');
  if(photoNote)photoNote.textContent='Фотографии пока не загружаются на сервер. Текст пожелания уже сохраняется в общей базе.';

  loadProfile();
})();
