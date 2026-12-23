import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { activePersonaRecordSpace, clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { beginIdentityReply, deleteIdentityMessage, editIdentityMessage, finishIdentityReply, regenerateIdentityMessage, selectIdentityVersion } from './identityMessageActions';
import { isIdentitySessions, readIdentitySessions, replyToIdentity, saveIdentitySession, type IdentitySession } from './identitySimulator';
import { summarizeIdentityWorld } from './identitySummary';

const values=new Map<string,string>();
Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k),clear:()=>values.clear(),key:(i:number)=>[...values.keys()][i]??null,get length(){return values.size}}}});
const fixture=():IdentitySession=>({id:'world-a',createdAt:'2026-12-23',setup:{title:'古城',world:'江南',playerIdentity:'游医',characterIdentity:'先生',relation:'旧识'},cast:{characterName:'林渡',originalPersona:'独立',playerName:'小夏',playerPersonality:'开朗'},profile:{core:'独立',characterBackground:'书院先生',playerBackground:'游医',relationship:'旧识',opening:'档案的开场参考'},mode:'offline',messages:[{role:'assistant',content:'开场',mode:'offline'},{role:'user',content:'先前的问题',mode:'offline'},{role:'assistant',content:'OLD_REPLY',mode:'offline'},{role:'user',content:'OLD_FUTURE_USER',mode:'offline'},{role:'assistant',content:'OLD_FUTURE_REPLY',mode:'offline'}]});
const current=()=>readIdentitySessions().find(s=>s.id==='world-a')!;
const answer=(content:string)=>Response.json({choices:[{message:{content}}]});
const signal=()=>new AbortController().signal;
beforeEach(async()=>{await clearDbStorage();writeStoredValue('yyphone:api-presets',[{id:'api',name:'test',endpoint:'https://test.invalid/v1',apiKey:'test',model:'test',maxTokens:10}]);await saveIdentitySession(fixture(),activePersonaRecordSpace());});
afterEach(()=>mock.restoreAll());

test('another version retains the current reply and future, and switching restores each version own continuation',async()=>{
  mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));assert(!Object.hasOwn(body,'max_tokens'));assert(!String(init.body).includes('OLD_REPLY'));assert(!String(init.body).includes('OLD_FUTURE'));assert.equal(body.messages.at(-1).content,'先前的问题');return answer('NEW_REPLY');
  });
  let saved=await regenerateIdentityMessage('world-a',2,current().messages[2],true,signal());
  assert.equal(saved.messages.length,5);assert.equal(saved.messages[2].content,'OLD_REPLY');assert.equal(saved.messages[2].versions?.length,2);assert.equal(saved.messages[2].versionIndex,0);assert(isIdentitySessions([saved]));
  saved=await selectIdentityVersion('world-a',2,saved.messages[2],1);assert.equal(saved.messages.length,3);assert.equal(saved.messages[2].content,'NEW_REPLY');
  await saveIdentitySession({...saved,messages:[...saved.messages,{role:'user',content:'NEW_FUTURE_USER'},{role:'assistant',content:'NEW_FUTURE_REPLY'}]},activePersonaRecordSpace());saved=current();
  saved=await selectIdentityVersion('world-a',2,saved.messages[2],0);assert.deepEqual(saved.messages.slice(3).map(m=>m.content),['OLD_FUTURE_USER','OLD_FUTURE_REPLY']);
  saved=await selectIdentityVersion('world-a',2,saved.messages[2],1);assert.deepEqual(saved.messages.slice(3).map(m=>m.content),['NEW_FUTURE_USER','NEW_FUTURE_REPLY']);assert(isIdentitySessions(JSON.parse(JSON.stringify([saved]))));
});

test('regenerate selects a new reply but retains the old one, including the opening',async()=>{
  let calls=0;mock.method(globalThis,'fetch',async()=>answer(`重写${++calls}`));
  let saved=await regenerateIdentityMessage('world-a',4,current().messages[4],false,signal());assert.equal(saved.messages[4].content,'重写1');assert.equal(saved.messages[4].versions?.[0].content,'OLD_FUTURE_REPLY');
  saved=await regenerateIdentityMessage('world-a',0,saved.messages[0],false,signal());assert.equal(saved.messages.length,1);assert.equal(saved.messages[0].content,'重写2');
  saved=await selectIdentityVersion('world-a',0,saved.messages[0],0);assert.equal(saved.messages.length,5);assert.equal(saved.messages[4].content,'重写1');
});

test('editing and deleting affect only the selected world and invalidate summaries from the changed layer onward',async()=>{
  const original=fixture();original.messages=Array.from({length:205},(_,i)=>({role:i%2?'user':'assistant',content:`层${i}`}));original.summaries=[{id:'s1',startLayer:1,endLayer:100,content:'第一段',createdAt:'2026-12-23'},{id:'s2',startLayer:101,endLayer:200,content:'第二段',createdAt:'2026-12-23'}];await saveIdentitySession(original,activePersonaRecordSpace());await saveIdentitySession({...fixture(),id:'other'},activePersonaRecordSpace());
  let saved=await editIdentityMessage('world-a',100,current().messages[100],'编辑后的回复');assert.equal(saved.messages.length,205);assert.deepEqual(saved.summaries?.map(s=>s.id),['s1']);assert.equal(saved.messages[100].versions?.[0].content,'层100');
  saved=await editIdentityMessage('world-a',101,saved.messages[101],'编辑后的玩家消息');assert.equal(saved.messages[101].content,'编辑后的玩家消息');
  saved=await deleteIdentityMessage('world-a',100,saved.messages[100]);assert.equal(saved.messages.length,204);assert.equal(saved.messages[100].content,'编辑后的玩家消息');assert.equal(readIdentitySessions().find(s=>s.id==='other')?.messages[2].content,'OLD_REPLY');
});

test('failed, aborted or stale alternate requests leave the original and future intact',async()=>{
  mock.method(globalThis,'fetch',async()=>{throw new Error('网络错误');});
  await assert.rejects(regenerateIdentityMessage('world-a',2,current().messages[2],false,signal()),/网络错误/);assert.equal(current().messages.length,5);assert.equal(current().messages[2].versions,undefined);
  mock.restoreAll();mock.method(globalThis,'fetch',async()=>{const saved=current();await editIdentityMessage(saved.id,1,saved.messages[1],'已修改的问题');return answer('旧结果');});
  await assert.rejects(regenerateIdentityMessage('world-a',2,current().messages[2],false,signal()),/已变化/);assert.equal(current().messages[2].content,'OLD_REPLY');assert.equal(current().messages.length,5);
});

test('user messages persist before generating, are sent once to AI, and can retry without duplicate bubbles',async()=>{
  const pending=await beginIdentityReply(current(),'新消息');assert.equal(pending.messages.at(-1)?.content,'新消息');assert.equal(pending.pendingReply,true);assert.equal(pending.draft,'');
  mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{const body=JSON.parse(String(init.body));assert.equal(body.messages.filter((m:any)=>m.content==='新消息').length,1);return answer('新回复');});
  const reply=await replyToIdentity(pending,'新消息',signal());assert.equal(current().messages.length,6);
  const completed=await finishIdentityReply(pending,reply,signal());assert.equal(completed.messages.length,7);assert.equal(completed.pendingReply,false);assert.equal(completed.messages.at(-1)?.content,'新回复');
  await assert.rejects(finishIdentityReply(pending,reply,signal()),/已变化/);
});

test('failed or stopped replies retain the sent message; font size and pending state survive storage validation',async()=>{
  let pending=await beginIdentityReply(current(),'等待回复的消息');mock.method(globalThis,'fetch',async()=>{throw new Error('网络错误');});
  await assert.rejects(replyToIdentity(pending,'等待回复的消息',signal()),/网络错误/);assert.equal(current().pendingReply,true);assert.equal(current().messages.at(-1)?.content,'等待回复的消息');
  const active=new AbortController();active.abort();await assert.rejects(finishIdentityReply(pending,'不应保存的回复',active.signal));assert.equal(current().messages.length,6);
  await saveIdentitySession({...current(),fontSize:22},activePersonaRecordSpace());pending=current();assert(isIdentitySessions([pending]));assert.equal(pending.fontSize,22);assert(!isIdentitySessions([{...pending,fontSize:99}]));
});

test('summaries ignore alternate metadata and automatically discard an in-flight result when selected history changes',async()=>{
  const original=fixture();original.messages=Array.from({length:100},(_,i)=>({role:i%2?'user':'assistant',content:`层${i}`}));await saveIdentitySession(original,activePersonaRecordSpace());let calls=0;
  mock.method(globalThis,'fetch',async()=>{calls++;if(calls===1){const saved=current();await editIdentityMessage(saved.id,2,saved.messages[2],'新事实');return answer('旧摘要');}return answer('新事实的摘要');});
  await summarizeIdentityWorld('world-a');assert.equal(calls,2);assert.equal(current().summaries?.[0].content,'新事实的摘要');
});
