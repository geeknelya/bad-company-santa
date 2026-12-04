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
  loadProfile();
})();
