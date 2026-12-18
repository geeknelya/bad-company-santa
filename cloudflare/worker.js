// BAD COMPANY | Cloudflare Worker. Requires DB D1 binding and BOT_TOKEN secret.
const ORIGIN='https://geeknelya.github.io', enc=new TextEncoder();
const DRAW_AT = Date.parse('2026-12-06T20:59:00Z'); // 06 Dec 2026 23:59 Moscow
const DRAW_END = Date.parse('2026-12-07T20:59:00Z');
// Single atomic SQLite statement: randomized cyclic permutation gives each
// participating user exactly one DIFFERENT recipient. Re-execution is inert.
const DRAW_SQL = `
WITH shuffled AS MATERIALIZED (
  SELECT telegram_id, ROW_NUMBER() OVER (ORDER BY random()) AS rn
  FROM participants
),
headcount AS (SELECT COUNT(*) AS n FROM shuffled)
INSERT INTO draw_results (giver_id, recipient_id)
SELECT giver.telegram_id, recipient.telegram_id
FROM shuffled giver
JOIN shuffled recipient ON recipient.rn =
  CASE WHEN giver.rn=(SELECT n FROM headcount) THEN 1 ELSE giver.rn+1 END
WHERE (SELECT n FROM headcount)>=2
AND NOT EXISTS (SELECT 1 FROM draw_results)
`;
async function drawOnce(env) {
  const before=await env.DB.prepare('SELECT COUNT(*) AS n FROM draw_results').first();
  if (before.n) return {status:'already_drawn', count:before.n};
  const participants=await env.DB.prepare('SELECT COUNT(*) AS n FROM participants').first();
  if (participants.n<2) return {status:'not_enough_participants',count:participants.n};
  await env.DB.prepare(DRAW_SQL).run();
  const after=await env.DB.prepare('SELECT COUNT(*) AS n FROM draw_results').first();
  if (after.n!==participants.n) throw Error('Draw size mismatch: verify database state');
  return {status:'drawn',count:after.n};
}

const WELCOME_START_MESSAGE="🎅🏼 Добро пожаловать в «Тайного Санту» BAD COMPANY!\n\nЧтобы принять участие в игре, открой мини-приложение в левом нижнем углу\n\nПосле открытия приложения нажми кнопку «Участвовать в игре» и выполни несколько простых шагов:\n\n1. Укажи своё имя и WePlay ID\n2. Добавь адреса доставки в разделе «Мои адреса»\n3. Расскажи, какой подарок ты хотел бы получить, в разделе «Мои пожелания»\n\n🎄 6 декабря 2026 года в 23:59 по МСК состоится жеребьёвка!\n\nПосле жеребьёвки в разделе «Мой подопечный» ты узнаешь, кому будешь дарить подарок\n\nВ разделе «Анонимные сообщения» ты сможешь связаться со своим подопечным, уточнить его пожелания, размеры одежды, обуви и другие необходимые детали, не раскрывая свою личность\n\nНе забывай, что главное - не стоимость подарка, а внимание, забота и праздничное настроение!\n\nЖелаем удачи, приятных сюрпризов и волшебного настроения!\n\nС наступающим Новым годом!💜";

async function telegramWelcomeSecret(botToken){
 const hash=await crypto.subtle.digest('SHA-256',enc.encode('bad-company-webhook-v1:'+botToken));
 return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function tgCall(token,method,payload){
 const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(payload)
 });
 const data=await response.json().catch(()=>({ok:false,description:'Telegram did not return JSON'}));
 if(!response.ok||data.ok!==true)throw Error('Telegram '+method+' failed: '+(data.description||'unknown'));
 return data.result;
}
async function notifyAnonymousChat(env,chatId,withWhom,isTest=false){
 const text=withWhom==='ward'
  ? '🎅 Тебе пришло новое анонимное сообщение от твоего Тайного Санты!'
  : '🎁 Тебе пришло новое сообщение от твоего подопечного.';
 try{
  await tgCall(env.BOT_TOKEN,'sendMessage',{
   chat_id:chatId,
   text:(isTest?'🧪 Тестовое уведомление\n\n':'')+text+'\n\nОткрой мини-приложение и перейди в раздел «Анонимные сообщения».',
   disable_web_page_preview:true
  });
  return true;
 }catch{
  // Telegram may be blocked or unavailable. Real chat messages are already saved.
  // Never log tokens, participant IDs, or anonymous message bodies.
  console.warn('Anonymous chat notification failed');
  return false;
 }
}
async function handleTelegramWebhook(req,env){
 if(req.method!=='POST'||!env.BOT_TOKEN)return new Response('Not found',{status:404});
 const supplied=req.headers.get('X-Telegram-Bot-Api-Secret-Token')||'';
 const expected=await telegramWelcomeSecret(env.BOT_TOKEN);
 if(supplied.length!==expected.length)return new Response('Forbidden',{status:403});
 let bad=0;
 for(let i=0;i<expected.length;i++)bad|=supplied.charCodeAt(i)^expected.charCodeAt(i);
 if(bad!==0)return new Response('Forbidden',{status:403});
 const update=await req.json().catch(()=>null);
 const msg=update?.message;
 if(!msg||msg.chat?.type!=='private'||typeof msg.text!=='string')return new Response('OK');
 if(!/^\/start(?:@BadCompSanta_bot)?(?:\s|$)/i.test(msg.text))return new Response('OK');
 const chatId=msg.chat.id;
 if(!Number.isSafeInteger(chatId))return new Response('OK');
 try{
  await tgCall(env.BOT_TOKEN,'sendMessage',{
   chat_id:chatId,text:WELCOME_START_MESSAGE,disable_web_page_preview:true
  });
  return new Response('OK');
 }catch(e){
  console.error('Welcome send failed:',e.message);
  return new Response('Retry',{status:503});
 }
}

function reply(obj,status=200,origin=''){
 const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'};
 if(origin===ORIGIN)Object.assign(h,{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS',Vary:'Origin'});
 return new Response(JSON.stringify(obj),{status,headers:h});
}
async function sign(key,data){
 const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode(data)));
}
async function auth(req,token){
 if(!token)throw Error('Missing BOT_TOKEN');
 const h=req.headers.get('Authorization')||'';
 if(!h.startsWith('tma ')||h.length>8200)return null;
 const p=new URLSearchParams(h.slice(4)), keys=[...p.keys()];
 if(keys.length!==new Set(keys).size)return null;
 const hash=p.get('hash'),date=Number(p.get('auth_date')),now=Math.floor(Date.now()/1000);
 if(!hash||!/^[a-f0-9]{64}$/i.test(hash)||!Number.isSafeInteger(date)||now-date>86400||date>now+60)return null;
 const checked=[...p.entries()].filter(([k])=>k!=='hash').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 const secret=await sign(enc.encode('WebAppData'),token);
 const bytes=await sign(secret,checked);
 const expected=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 let diff=0;for(let i=0;i<64;i++)diff|=hash.toLowerCase().charCodeAt(i)^expected.charCodeAt(i);
 if(diff)return null;
 try{const user=JSON.parse(p.get('user')||'null');return user&&Number.isSafeInteger(user.id)&&user.id>0?user:null}catch{return null}
}
async function input(req){const raw=await req.text();if(raw.length>20000)throw Error('TOO_LARGE');return JSON.parse(raw)}
const str=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():null;
async function registered(env,id){return !!(await env.DB.prepare('SELECT telegram_id FROM participants WHERE telegram_id=?').bind(id).first())}
export default {async fetch(req,env,ctx){
 const path=new URL(req.url).pathname,origin=req.headers.get('Origin')||'';
 if(req.method==='OPTIONS')return origin===ORIGIN?new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Vary':'Origin'}}):new Response(null,{status:403});
 if(path==='/telegram/webhook')return handleTelegramWebhook(req,env);
 if(path==='/health')return reply({server:'online'},200,origin);
 if(path==='/health/db'){
   try{const row=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='participants'").first();return reply({server:'online',database:row?'connected':'table_missing'},200,origin)}
   catch{return reply({server:'online',database:'error'},500,origin)}
 }
 if(!path.startsWith('/api/'))return reply({app:'BAD COMPANY',status:'online'},200,origin);
 if(origin&&origin!==ORIGIN)return reply({error:'Origin not allowed'},403);
 try{
  const user=await auth(req,env.BOT_TOKEN);
  if(!user)return reply({error:'Telegram authorization required'},401,origin);
  const id=user.id;
  if(path==='/api/me'&&req.method==='GET'){
   const profile=await env.DB.prepare('SELECT name,weplay_id FROM participants WHERE telegram_id=?').bind(id).first();
   return reply({telegram_id:id,registered:!!profile,telegram_name:user.first_name||'',profile},200,origin);
  }
  if(path==='/api/register'&&req.method==='POST'){
   // Prevent participants joining after deadline; keep edits for existing members.
   if(Date.now()>=DRAW_AT && !await registered(env,id))return reply({error:'Registration closed for this draw'},409,origin);
   const v=await input(req),name=str(v?.name,80),weplay=str(v?.weplay_id,100);
   if(!name||!weplay)return reply({error:'Invalid name or WePlay ID'},400,origin);
   await env.DB.prepare('INSERT INTO participants(telegram_id,name,weplay_id) VALUES(?,?,?) ON CONFLICT(telegram_id) DO UPDATE SET name=excluded.name,weplay_id=excluded.weplay_id,updated_at=CURRENT_TIMESTAMP').bind(id,name,weplay).run();
   return reply({success:true,name,weplay_id:weplay},200,origin);
  }
  if(path==='/api/players'&&req.method==='GET'){
   if(!await registered(env,id))return reply({error:'Register first'},403,origin);
   const rows=await env.DB.prepare('SELECT name,weplay_id FROM participants ORDER BY created_at ASC LIMIT 500').all();
   const n=await env.DB.prepare('SELECT COUNT(*) AS n FROM participants').first();
   return reply({players:rows.results||[],total:n?.n||0},200,origin);
  }
  // Only the Telegram ID configured in the Worker secret can access admin data.
  // Organizer-only activation never exposes BOT_TOKEN to clients.
  if(path==='/api/admin/activate-welcome'&&req.method==='POST'){
   const authorized=!!env.ADMIN_TELEGRAM_ID&&String(id)===String(env.ADMIN_TELEGRAM_ID).trim();
   if(!authorized)return reply({error:'Forbidden'},403,origin);
   if(!env.BOT_TOKEN)return reply({error:'BOT_TOKEN is not configured'},503,origin);
   const info=await tgCall(env.BOT_TOKEN,'getMe',{});
   if(String(info.username||'').toLowerCase()!=='badcompsanta_bot')
     return reply({error:'The configured BOT_TOKEN belongs to a different bot'},409,origin);
   const active=await tgCall(env.BOT_TOKEN,'getWebhookInfo',{});
   const expectedURL='https://bad-company-santa-api.gudkovm393.workers.dev/telegram/webhook';
   if(active.url&&active.url!==expectedURL){
    return reply({error:'Another webhook is already configured. Activation stopped to avoid replacing an existing bot handler.'},409,origin);
   }
   await tgCall(env.BOT_TOKEN,'setWebhook',{
    url:expectedURL,
    secret_token:await telegramWelcomeSecret(env.BOT_TOKEN),
    allowed_updates:['message'],
    drop_pending_updates:false
   });
   return reply({success:true,webhook:'activated'},200,origin);
  }
  // Organizer-only test: always notify the authenticated administrator, never a supplied ID.
  // Does not read or write D1, so it cannot change the drawing or chat history.
  if(path==='/api/admin/test-notifications'&&req.method==='POST'){
   const authorized=!!env.ADMIN_TELEGRAM_ID&&String(id)===String(env.ADMIN_TELEGRAM_ID).trim();
   if(!authorized)return reply({error:'Forbidden'},403,origin);
   const fromSanta=await notifyAnonymousChat(env,id,'ward',true);
   // Pace messages to the same Telegram chat.
   await new Promise(resolve=>setTimeout(resolve,1100));
   const fromWard=await notifyAnonymousChat(env,id,'santa',true);
   return reply({success:fromSanta&&fromWard,from_santa:fromSanta,from_ward:fromWard},200,origin);
  }
  // Organizer-only simulated draw. SELECT-only; no changes to any D1 table.
  if(path==='/api/admin/draw-preview'&&req.method==='GET'){
   const authorized=!!env.ADMIN_TELEGRAM_ID&&String(id)===String(env.ADMIN_TELEGRAM_ID).trim();
   if(!authorized)return reply({error:'Forbidden'},403,origin);
   const participants=await env.DB.prepare('SELECT COUNT(*) AS n FROM participants').first();
   const existing=await env.DB.prepare('SELECT COUNT(*) AS n FROM draw_results').first();
   const total=Number(participants?.n||0),actualDrawn=Number(existing?.n||0);
   if(total<2)return reply({dry_run:true,ready:false,participants:total,actual_drawn:actualDrawn,
     reason:'Нужно минимум два зарегистрированных участника',pairs:[],stored:false},200,origin);
   const rows=await env.DB.prepare("WITH shuffled AS MATERIALIZED (\n SELECT telegram_id,name,weplay_id,ROW_NUMBER() OVER (ORDER BY random()) AS rn\n FROM participants\n), headcount AS (SELECT COUNT(*) AS n FROM shuffled)\nSELECT giver.telegram_id AS giver_id,giver.name AS giver_name,giver.weplay_id AS giver_weplay,\n recipient.telegram_id AS recipient_id,recipient.name AS recipient_name,recipient.weplay_id AS recipient_weplay\nFROM shuffled giver JOIN shuffled recipient ON recipient.rn =\n CASE WHEN giver.rn=(SELECT n FROM headcount) THEN 1 ELSE giver.rn+1 END\nWHERE (SELECT n FROM headcount)>=2 ORDER BY giver.rn").all();
   const pairs=rows.results||[];
   const uniqueGivers=new Set(pairs.map(p=>String(p.giver_id)));
   const uniqueRecipients=new Set(pairs.map(p=>String(p.recipient_id)));
   const noSelf=pairs.every(p=>String(p.giver_id)!==String(p.recipient_id));
   const valid=pairs.length===total&&uniqueGivers.size===total
     &&uniqueRecipients.size===total&&noSelf;
   return reply({dry_run:true,ready:valid,participants:total,
     actual_drawn:actualDrawn,stored:false,
     checks:{everyone_gives_once:uniqueGivers.size===total,
       everyone_receives_once:uniqueRecipients.size===total,no_self:noSelf},
     pairs:pairs.map(p=>({
       giver_name:p.giver_name,giver_weplay:p.giver_weplay,
       recipient_name:p.recipient_name,recipient_weplay:p.recipient_weplay
     }))
   },200,origin);
  }
  if(path==='/api/admin/status'&&req.method==='GET'){
   const authorized=!!env.ADMIN_TELEGRAM_ID&&String(id)===String(env.ADMIN_TELEGRAM_ID).trim();
   if(!authorized)return reply({error:'Forbidden'},403,origin);
   const participants=await env.DB.prepare('SELECT COUNT(*) AS n FROM participants').first();
   const matches=await env.DB.prepare('SELECT COUNT(*) AS n FROM draw_results').first();
   return reply({admin:true,participants:participants?.n||0,
     drawn:matches?.n||0,scheduled_at:'2026-12-06T20:59:00Z'},200,origin);
  }
  if(path==='/api/admin/participants'&&req.method==='GET'){
   const authorized=!!env.ADMIN_TELEGRAM_ID&&String(id)===String(env.ADMIN_TELEGRAM_ID).trim();
   if(!authorized)return reply({error:'Forbidden'},403,origin);
   const rows=await env.DB.prepare(`
      SELECT p.telegram_id,p.name,p.weplay_id,p.created_at,
        a.wb,a.ozon,a.comment,w.wish_text,
        recipient.name AS recipient_name,recipient.weplay_id AS recipient_weplay_id
      FROM participants p
      LEFT JOIN addresses a ON a.telegram_id=p.telegram_id
      LEFT JOIN wishes w ON w.telegram_id=p.telegram_id
      LEFT JOIN draw_results d ON d.giver_id=p.telegram_id
      LEFT JOIN participants recipient ON recipient.telegram_id=d.recipient_id
      ORDER BY p.created_at ASC,p.telegram_id ASC
      LIMIT 500`).all();
   return reply({participants:rows.results||[]},200,origin);
  }
  if(path==='/api/draw-status'&&req.method==='GET'){
   if(!await registered(env,id))return reply({error:'Register first'},403,origin);
   const participants=await env.DB.prepare('SELECT COUNT(*) AS n FROM participants').first();
   const matches=await env.DB.prepare('SELECT COUNT(*) AS n FROM draw_results').first();
   return reply({scheduled_at:'2026-12-06T20:59:00Z',participants:participants.n,
     completed:matches.n>0&&matches.n===participants.n,drawn:matches.n},200,origin);
  }
  // Returns ONLY this authenticated participant's assigned recipient details.
  if(path==='/api/chat'&&(req.method==='GET'||req.method==='POST')){
   if(!await registered(env,id))return reply({error:'Register first'},403,origin);
   if(Date.now()<DRAW_AT)return reply({status:'pending',error:'Chat opens after the drawing'},409,origin);
   const payload=req.method==='POST'?await input(req):null;
   const withWhom=req.method==='POST'?payload?.with:new URL(req.url).searchParams.get('with');
   if(withWhom!=='ward'&&withWhom!=='santa')return reply({error:'Invalid conversation'},400,origin);
   // Channel owner is the giver. Every participant sees only their own two channels.
   const where=withWhom==='ward'?'giver_id=?':'recipient_id=?';
   const pairing=await env.DB.prepare('SELECT giver_id, recipient_id FROM draw_results WHERE '+where+' LIMIT 1').bind(id).first();
   if(!pairing)return reply({status:'pending',error:'Draw not completed'},409,origin);
   if(req.method==='GET'){
    const rows=await env.DB.prepare(`
      SELECT id, CASE WHEN sender_id=? THEN 1 ELSE 0 END AS mine,
             body, created_at
      FROM santa_messages WHERE giver_id=?
      ORDER BY id DESC LIMIT 100`).bind(id,pairing.giver_id).all();
    return reply({success:true,with:withWhom,
      messages:(rows.results||[]).reverse().map(m=>({
        id:m.id,mine:!!m.mine,body:m.body,created_at:m.created_at
      }))},200,origin);
   }
   const message=str(payload?.body,1000);
   if(!message)return reply({error:'Enter a message up to 1000 characters'},400,origin);
   // Atomic per-sender minimum delay: 5 seconds to discourage flooding.
   const inserted=await env.DB.prepare(`
     INSERT INTO santa_messages(giver_id,sender_id,body)
     SELECT ?,?,?
     WHERE NOT EXISTS (
       SELECT 1 FROM santa_messages
       WHERE sender_id=? AND created_at > unixepoch()-5
     )`).bind(pairing.giver_id,id,message,id).run();
   if(!inserted.meta?.changes)return reply({error:'Please wait 5 seconds before another message'},429,origin);
   // Resolve the recipient exclusively from the authenticated draw pairing.
   const notificationRecipient=withWhom==='ward'?pairing.recipient_id:pairing.giver_id;
   ctx.waitUntil(notifyAnonymousChat(env,notificationRecipient,withWhom));
   return reply({success:true},200,origin);
  }
  // Returns ONLY this authenticated participant's assigned recipient details.
  if(path==='/api/ward'&&req.method==='GET'){
  if(!await registered(env,id))return reply({error:'Register first'},403,origin);
   if(Date.now()<DRAW_AT)return reply({status:'pending',scheduled_at:'2026-12-06T20:59:00Z'},200,origin);
   const row=await env.DB.prepare(`
     SELECT p.name,p.weplay_id,w.wish_text,a.wb,a.ozon,a.comment
     FROM draw_results d
     JOIN participants p ON p.telegram_id=d.recipient_id
     LEFT JOIN wishes w ON w.telegram_id=p.telegram_id
     LEFT JOIN addresses a ON a.telegram_id=p.telegram_id
     WHERE d.giver_id=?`).bind(id).first();
   if(!row)return reply({status:'pending',reason:'Draw not completed'},200,origin);
   return reply({status:'assigned',recipient:row},200,origin);
  }
  if(!await registered(env,id))return reply({error:'Register first'},403,origin);
  if(!await registered(env,id))return reply({error:'Register first'},403,origin);
  if(path==='/api/addresses'){
   if(req.method==='GET'){
    const a=await env.DB.prepare('SELECT wb,ozon,comment FROM addresses WHERE telegram_id=?').bind(id).first();
    return reply({addresses:a||{wb:'',ozon:'',comment:''}},200,origin);
   }
   if(req.method==='POST'){
    const v=await input(req),wb=str(v?.wb,2000),ozon=str(v?.ozon,2000),comment=str(v?.comment,2000);
    if(wb===null||ozon===null||comment===null)return reply({error:'Invalid address fields'},400,origin);
    await env.DB.prepare('INSERT INTO addresses(telegram_id,wb,ozon,comment) VALUES(?,?,?,?) ON CONFLICT(telegram_id) DO UPDATE SET wb=excluded.wb,ozon=excluded.ozon,comment=excluded.comment,updated_at=CURRENT_TIMESTAMP').bind(id,wb,ozon,comment).run();
    return reply({success:true},200,origin);
   }
  }
  if(path==='/api/wishes'){
   if(req.method==='GET'){
    const w=await env.DB.prepare('SELECT wish_text FROM wishes WHERE telegram_id=?').bind(id).first();
    return reply({wishes:w||{wish_text:''}},200,origin);
   }
   if(req.method==='POST'){
    const v=await input(req),wish=str(v?.wish_text,5000);
    if(wish===null)return reply({error:'Invalid wish'},400,origin);
    await env.DB.prepare('INSERT INTO wishes(telegram_id,wish_text) VALUES(?,?) ON CONFLICT(telegram_id) DO UPDATE SET wish_text=excluded.wish_text,updated_at=CURRENT_TIMESTAMP').bind(id,wish).run();
    return reply({success:true},200,origin);
   }
  }
  return reply({error:'Endpoint not found'},404,origin);
 }catch(e){if(e instanceof SyntaxError)return reply({error:'Invalid JSON'},400,origin);if(e.message==='TOO_LARGE')return reply({error:'Too large'},413,origin);console.error('API error:',e.message);return reply({error:'Server error'},500,origin)}
 },
 async scheduled(controller,env,ctx){
   // Cloudflare Cron uses UTC; guard the exact 2026 event and ignore future years.
   const now=Date.now();
   if(now<DRAW_AT||now>=DRAW_END){console.log('Draw outside allowed window');return}
   const result=await drawOnce(env);
   console.log('BAD COMPANY draw:',result.status,'count:',result.count);
 }
};
