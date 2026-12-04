// BAD COMPANY | Cloudflare Worker. Requires DB D1 binding and BOT_TOKEN secret.
const ORIGIN='https://geeknelya.github.io', enc=new TextEncoder();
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
export default {async fetch(req,env){
 const path=new URL(req.url).pathname,origin=req.headers.get('Origin')||'';
 if(req.method==='OPTIONS')return origin===ORIGIN?new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Vary':'Origin'}}):new Response(null,{status:403});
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
}};
