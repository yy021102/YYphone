import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { activePersonaRecordSpace, clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { deleteIdentitySession, identityChatPrompt, readIdentitySessions, saveIdentityDraft, saveIdentitySession, updateIdentitySession, type IdentitySession, type IdentitySummary } from './identitySimulator';
import { identitySummaryRunning, nextIdentitySummaryRange, summarizeIdentityWorld } from './identitySummary';
import { journalNarrativeRules } from './journalData';

const values = new Map<string,string>();
Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k),clear:()=>values.clear(),key:(i:number)=>[...values.keys()][i]??null,get length(){return values.size}}}});
function world(count: number, id = 'world-a'): IdentitySession {
  return { id,createdAt:'2026-12-23T00:00:00Z',setup:{title:id,world:'古代江南',playerIdentity:'游医',characterIdentity:'先生',relation:'旧识'},cast:{characterName:'林渡',originalPersona:'独立克制',playerName:'小夏',playerPersonality:'开朗'},profile:{core:'独立',characterBackground:'书院先生',playerBackground:'游医',relationship:'旧识',opening:'开场'},mode:'offline',messages:Array.from({length:count},(_,i)=>({role:i%2?'user':'assistant',mode:i<50?'offline':'online',content:`${id}_LAYER_${i+1}_FULL_TEXT`})) };
}
const entry = (start = 1): IdentitySummary => ({id:`summary-${start}`,startLayer:start,endLayer:start+99,content:`SUMMARY_${start}`,createdAt:'2026-12-23T00:00:00Z'});
const answer = (text='林渡与小夏在书院相遇，随后通过书信约定次日还书。') => Response.json({choices:[{message:{content:text}}]});
beforeEach(async()=>{await clearDbStorage();writeStoredValue('yyphone:api-presets',[{id:'api',name:'test',endpoint:'https://test.invalid/v1',apiKey:'test',model:'test',maxTokens:10}]);});
afterEach(()=>mock.restoreAll());

test('100 individual messages make one batch, and each world resumes from its first missing complete batch',()=>{
  assert.equal(nextIdentitySummaryRange(world(99)),null);
  assert.deepEqual(nextIdentitySummaryRange(world(100)),{start:1,end:100});
  assert.equal(nextIdentitySummaryRange({...world(199),summaries:[entry()]}),null);
  assert.deepEqual(nextIdentitySummaryRange({...world(200),summaries:[entry()]}),{start:101,end:200});
  assert.deepEqual(nextIdentitySummaryRange({...world(350),summaries:[entry(),entry(201)]}),{start:101,end:200});
});

test('auto summaries use journal writing rules and exact full 100-layer batches, with deduplicated requests and no token cap',async()=>{
  const original=world(250),space=activePersonaRecordSpace();await saveIdentitySession(original,space);let calls=0;
  mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
    const body=JSON.parse(String(init.body)),start=calls++===0?1:101;
    assert(body.messages[0].content.includes(journalNarrativeRules('林渡','小夏')));
    assert.match(body.messages[0].content,/不能将远程谈话记成已经见面/);
    assert(!Object.hasOwn(body,'max_tokens'));assert.equal(body.messages.length,2);
    const transcript=body.messages[1].content;
    assert(transcript.includes(`world-a_LAYER_${start}_FULL_TEXT`));assert(transcript.includes(`world-a_LAYER_${start+99}_FULL_TEXT`));
    assert(!transcript.includes(`world-a_LAYER_${start+100}_FULL_TEXT`));assert(!transcript.includes('world-b'));
    return answer(`SUMMARY_${start}`);
  });
  const first=summarizeIdentityWorld(original.id,space),second=summarizeIdentityWorld(original.id,space);
  assert.equal(first,second);assert(identitySummaryRunning(original.id,space));await first;
  const saved=readIdentitySessions()[0];assert.equal(calls,2);assert.equal(saved.summaries?.length,2);assert.deepEqual(saved.messages,original.messages);assert(!identitySummaryRunning(original.id,space));
  await summarizeIdentityWorld(original.id,space);assert.equal(calls,2);
});

test('background summaries preserve newly saved messages and drafts and never replace another world',async()=>{
  const original=world(100),space=activePersonaRecordSpace();await saveIdentitySession(original,space);
  let release!:()=>void,started!:()=>void;const gate=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>started=r);
  mock.method(globalThis,'fetch',async()=>{started();await gate;return answer();});
  const task=summarizeIdentityWorld(original.id,space);await ready;
  await Promise.all([saveIdentitySession(world(101),space),saveIdentitySession(world(12,'world-b'),space),saveIdentityDraft(original.id,'尚未寄出的信',space)]);
  release();await task;
  let saved=readIdentitySessions().find(s=>s.id===original.id)!;
  assert.equal(saved.messages.length,101);assert.equal(saved.draft,'尚未寄出的信');assert.equal(saved.summaries?.length,1);
  assert.equal(readIdentitySessions().find(s=>s.id==='world-b')?.messages.length,12);
  // A reply prepared before the summary finished must not erase it on save.
  await saveIdentitySession({...world(102),draft:''},space);saved=readIdentitySessions().find(s=>s.id===original.id)!;
  assert.equal(saved.summaries?.length,1);assert.equal(saved.messages.length,102);assert.equal(saved.draft,'');
  await saveIdentityDraft(original.id,'已经发出的旧草稿',space,100);
  assert.equal(readIdentitySessions().find(s=>s.id===original.id)?.draft,'');
});

test('deleting a world during summarization does not resurrect it or save results into another world',async()=>{
  const original=world(100),space=activePersonaRecordSpace();await saveIdentitySession(original,space);
  let release!:()=>void,started!:()=>void;const gate=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>started=r);
  mock.method(globalThis,'fetch',async()=>{started();await gate;return answer();});
  const task=summarizeIdentityWorld(original.id,space);await ready;await deleteIdentitySession(original.id);await saveIdentitySession(world(5,'world-b'),space);release();await task;
  assert.deepEqual(readIdentitySessions().map(s=>s.id),['world-b']);assert.equal(readIdentitySessions()[0].summaries,undefined);
});

test('failed or stale summaries keep original history and retry the same batch without marking it complete',async()=>{
  const original=world(100),space=activePersonaRecordSpace();await saveIdentitySession(original,space);let calls=0;
  mock.method(globalThis,'fetch',async()=>{
    calls++;
    if(calls===1)throw new Error('网络暂时不可用');
    if(calls===2)await updateIdentitySession(original.id,space,live=>({...live,messages:live.messages.map((m,i)=>i===0?{...m,content:'修改过的第一层'}:m)}));
    return answer();
  });
  await assert.rejects(summarizeIdentityWorld(original.id,space),/网络暂时不可用/);
  let saved=readIdentitySessions()[0];assert.equal(saved.summaryError,'网络暂时不可用');assert.equal(saved.messages.length,100);assert.equal(saved.summaries,undefined);
  await assert.rejects(summarizeIdentityWorld(original.id,space),/记录已变化/);assert.equal(readIdentitySessions()[0].summaries,undefined);
  await summarizeIdentityWorld(original.id,space);saved=readIdentitySessions()[0];assert.equal(saved.summaries?.length,1);assert.equal(saved.summaryError,'');assert.equal(calls,3);
});

test('only the current world summaries supplement the recent window, while full originals remain in storage',async()=>{
  const first={...world(250),summaries:[entry(),entry(101)]},other={...world(101,'world-b'),summaries:[{...entry(),content:'OTHER_WORLD_SECRET'}]};
  const space=activePersonaRecordSpace();await saveIdentitySession(first,space);await saveIdentitySession(other,space);
  const prompt=identityChatPrompt(first);assert.match(prompt,/SUMMARY_1/);assert.match(prompt,/SUMMARY_101/);assert(!prompt.includes('OTHER_WORLD_SECRET'));assert.match(prompt,/以最近原文为准/);
  assert.equal(readIdentitySessions().find(s=>s.id===first.id)?.messages.length,250);
  const untouched=identityChatPrompt({...world(100),summaries:[entry()]});assert(!untouched.includes('SUMMARY_1'));
});
