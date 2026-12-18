import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.js';

const TOKEN = 'test-token';
function authorization(id) {
 const params = new URLSearchParams({
  auth_date: String(Math.floor(Date.now()/1000)),
  user: JSON.stringify({id, first_name:'Test'})
 });
 const checked = [...params.entries()].sort(([a],[b])=>a.localeCompare(b))
   .map(([k,v])=>k+'='+v).join('\n');
 const secret = createHmac('sha256','WebAppData').update(TOKEN).digest();
 params.set('hash',createHmac('sha256',secret).update(checked).digest('hex'));
 return 'tma '+params.toString();
}
function fixture(t) {
 const sqlite = new DatabaseSync(':memory:');
 sqlite.exec(`
   CREATE TABLE participants (telegram_id INTEGER PRIMARY KEY);
   CREATE TABLE draw_results (giver_id INTEGER PRIMARY KEY, recipient_id INTEGER UNIQUE);
   CREATE TABLE santa_messages (id INTEGER PRIMARY KEY, giver_id INTEGER,
     sender_id INTEGER, body TEXT, created_at INTEGER DEFAULT (unixepoch()));
   INSERT INTO participants VALUES (101),(202),(303),(404);
   INSERT INTO draw_results VALUES (101,202),(202,303),(303,101);
 `);
 t.after(()=>sqlite.close());
 const calls=[], tasks=[];
 let denyDB=false;
 const DB = {prepare(sql){if(denyDB)throw Error('Unexpected database access');return {bind(...args){const stmt=sqlite.prepare(sql);return {
   first:async()=>stmt.get(...args),
   all:async()=>({results:stmt.all(...args)}),
   run:async()=>({meta:stmt.run(...args)})
 };}};}};
 const env={BOT_TOKEN:TOKEN,ADMIN_TELEGRAM_ID:' 404 ',DB};
 const ctx={waitUntil(task){tasks.push(task);}};
 let rejectTelegram=false;
 t.mock.method(Date,'now',()=>Math.max(new Date().getTime(),Date.parse('2026-12-08T00:00:00Z')));
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls.push({url,payload:JSON.parse(options.body),saved:sqlite.prepare('SELECT COUNT(*) AS n FROM santa_messages').get().n});
  if(rejectTelegram===true||rejectTelegram===calls.length)return Response.json({ok:false,description:'Forbidden'},{status:403});
  return Response.json({ok:true,result:{}});
 });
 async function request(id,withWhom,body='private message',method='POST',valid=true,path='/api/chat?with='+withWhom){
  const res=await worker.fetch(new Request('https://worker.test'+path,{
   method,headers:{Authorization:valid?authorization(id):'invalid'},
   ...(method==='POST'?{body:JSON.stringify({with:withWhom,body,chat_id:999})}:{})
  }),env,ctx);
  await Promise.all(tasks.splice(0));
  return {status:res.status,data:await res.json()};
 }
 return {sqlite,calls,request,failTelegram(onCall=true){rejectTelegram=onCall;},denyDatabase(){denyDB=true;}};
}
test('Santa sends only to their ward, without disclosing identity or message',async t=>{
 const f=fixture(t);
 assert.deepEqual(await f.request(101,'ward'),{status:200,data:{success:true}});
 assert.equal(f.calls.length,1);
 const {url,payload,saved}=f.calls[0];
 assert.equal(url,'https://api.telegram.org/bot'+TOKEN+'/sendMessage');
 assert.equal(saved,1);
 assert.equal(payload.chat_id,202);
 assert.match(payload.text,/Тайного Санты/);
 assert.doesNotMatch(payload.text,/Тестовое уведомление/);
 assert.doesNotMatch(JSON.stringify(payload),/private message|101|999/);
});
test('Ward replies only to their Santa',async t=>{
 const f=fixture(t);
 assert.equal((await f.request(202,'santa')).status,200);
 assert.equal(f.calls[0].payload.chat_id,101);
 assert.match(f.calls[0].payload.text,/подопечного/);
});
test('Unauthorized, invalid, unpaired, read and rate-limited requests do not notify',async t=>{
 const f=fixture(t);
 assert.equal((await f.request(101,'ward','x','POST',false)).status,401);
 assert.equal((await f.request(101,'ward','')).status,400);
 assert.equal((await f.request(101,'other')).status,400);
 assert.equal((await f.request(404,'ward')).status,409);
 assert.equal((await f.request(101,'ward','','GET')).status,200);
 assert.equal(f.calls.length,0);
 assert.equal((await f.request(101,'ward')).status,200);
 assert.equal((await f.request(101,'ward')).status,429);
 assert.equal(f.calls.length,1);
});
test('Telegram failure does not invalidate saved chat message',async t=>{
 const f=fixture(t);
 f.failTelegram();
 assert.deepEqual(await f.request(101,'ward'),{status:200,data:{success:true}});
 assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM santa_messages').get().n,1);
 assert.equal(f.calls.length,1);
});

test('Only authenticated administrator may run the notification test; no D1 access',async t=>{
 const f=fixture(t);
 f.denyDatabase();
 const path='/api/admin/test-notifications';
 assert.equal((await f.request(101,'ward','ignored','POST',true,path)).status,403);
 assert.equal((await f.request(404,'ward','ignored','POST',false,path)).status,401);
 assert.equal(f.calls.length,0);
 const result=await f.request(404,'ward','ignored','POST',true,path);
 assert.deepEqual(result,{status:200,data:{success:true,from_santa:true,from_ward:true}});
 assert.equal(f.calls.length,2);
 for(const call of f.calls){
  assert.equal(call.payload.chat_id,404);
  assert.equal(call.saved,0);
  assert.match(call.payload.text,/Тестовое уведомление/);
  assert.doesNotMatch(JSON.stringify(call.payload),/ignored|999/);
 }
 assert.match(f.calls[0].payload.text,/Тайного Санты/);
 assert.match(f.calls[1].payload.text,/подопечного/);
 assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM santa_messages').get().n,0);
});
test('Test endpoint reports partial Telegram failure accurately',async t=>{
 const f=fixture(t);
 f.denyDatabase();
 f.failTelegram(2);
 assert.deepEqual(await f.request(404,'santa','ignored','POST',true,'/api/admin/test-notifications'),
  {status:200,data:{success:false,from_santa:true,from_ward:false}});
 assert.equal(f.calls.length,2);
});
