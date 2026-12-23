import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { compressJournal, maybeAutoJournal } from './journalAi';
import { buildJournalInjection, deleteJournalEntry, entriesOf, readJournalEntries, unmergedOf, writeJournalEntries, type JournalEntry } from './journalData';
import { JOURNAL_MERGED_REVIEW_RULES } from './journalPolicy';

const values = new Map<string,string>();
Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k),clear:()=>values.clear(),key:(i:number)=>[...values.keys()][i]??null,get length(){return values.size}}}});
const stage = (i: number): JournalEntry => ({ id:`stage-${i}`,charId:'a',level:2,from:new Date(Date.UTC(2026,11,i*3-2)).toISOString(),to:new Date(Date.UTC(2026,11,i*3)).toISOString(),fromMessageId:`from-${i}`,toMessageId:`to-${i}`,messageCount:90,content:`STAGE_${i}_EVENT`,createdAt:new Date(Date.UTC(2026,11,i*3)).toISOString(),source:'merge' });
const answer = (content = '12月1日—12月9日：林渡与小夏讨论了借书和归还的安排，约定次日交接，尚待履行。') => Response.json({choices:[{message:{content}}]});
beforeEach(async()=>{
  await clearDbStorage();
  writeStoredValue('yyphone:api-presets',[{id:'test',name:'test',endpoint:'https://test.invalid/v1',apiKey:'test',model:'test'}]);
  writeStoredValue('pocketos:wechat-contacts',[{id:'a',name:'林渡',persona:'独立克制',worldBooks:[]}]);
  writeStoredValue('yyphone:wechat-profile',{name:'小夏'});
});
afterEach(()=>mock.restoreAll());

test('fourth and seventh stage reviews merge only their preceding three, retaining each independent merged review',async()=>{
  const requests: any[]=[];
  mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{requests.push(JSON.parse(String(init.body)));return answer(`合并回顾${requests.length}`);});
  for(let i=1;i<=7;i++){
    writeJournalEntries([...readJournalEntries(),stage(i)]);
    const before=requests.length;await compressJournal('a');
    assert.equal(requests.length-before,i===4||i===7?1:0);
    if(i===3)assert.equal(unmergedOf('a',2).length,3);
    if(i===4){assert.equal(unmergedOf('a',3).length,1);assert.deepEqual(unmergedOf('a',2).map(e=>e.id),['stage-4']);}
  }
  const merged=unmergedOf('a',3);assert.equal(merged.length,2);
  assert.deepEqual(unmergedOf('a',2).map(e=>e.id),['stage-7']);
  assert.equal(merged[0].from,stage(1).from);assert.equal(merged[0].to,stage(3).to);
  assert.equal(merged[0].fromMessageId,'from-1');assert.equal(merged[0].toMessageId,'to-3');assert.equal(merged[0].messageCount,270);
  assert.equal(merged[1].from,stage(4).from);assert.equal(merged[1].to,stage(6).to);
  for(let i=1;i<=6;i++)assert.equal(entriesOf('a').find(e=>e.id===`stage-${i}`)?.mergedInto,merged[i<=3?0:1].id);
  for(const i of [1,2,3])assert(requests[0].messages[1].content.includes(`STAGE_${i}_EVENT`));
  assert(!requests[0].messages[1].content.includes('STAGE_4_EVENT'));
  for(const i of [4,5,6])assert(requests[1].messages[1].content.includes(`STAGE_${i}_EVENT`));
  assert(!requests[1].messages[1].content.includes('STAGE_7_EVENT'));
  await compressJournal('a');assert.equal(requests.length,2);
});

test('large existing backlogs keep three-stage groups separate instead of recursively merging completed summaries',async()=>{
  writeJournalEntries(Array.from({length:25},(_,i)=>stage(i+1)));let calls=0;
  mock.method(globalThis,'fetch',async()=>answer(`独立合并回顾${++calls}`));
  assert.equal(await compressJournal('a'),8);assert.equal(calls,8);
  assert.equal(unmergedOf('a',3).length,8);assert.deepEqual(unmergedOf('a',2).map(e=>e.id),['stage-25']);
  assert.equal(entriesOf('a').filter(e=>e.level===2).length,25);
  const injection=buildJournalInjection(['a'],'direct',undefined);
  for(let i=1;i<=8;i++)assert(injection.includes(`独立合并回顾${i}`));
  assert(!injection.includes('STAGE_1_EVENT'));
});

test('an automatically generated fourth stage immediately triggers the three-stage merge in the same run',async()=>{
  const messages=Array.from({length:30},(_,i)=>({id:`m-${i}`,senderId:i%2?'a':'user',text:`新的对话${i}`,createdAt:new Date(Date.UTC(2026,11,20,0,i)).toISOString()}));
  writeStoredValue('yyphone:wechat-chats',[{id:'chat-a',type:'direct',participantIds:['a'],messages}]);
  writeStoredValue('yyphone:memory-journal-settings',{journalAuto:true,journalEvery:30,journalMaxChars:400,journalCursors:{}});
  const lower=Array.from({length:8},(_,i):JournalEntry=>({...stage(i+1),id:`journal-${i}`,level:1,from:new Date(Date.UTC(2026,11,10,0,i)).toISOString(),to:new Date(Date.UTC(2026,11,10,0,i,30)).toISOString(),content:`JOURNAL_${i}`}));
  writeJournalEntries([stage(1),stage(2),stage(3),...lower]);const requests:string[]=[];
  mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{requests.push(String(init.body));return answer('重要经历与有效约定。');});
  await maybeAutoJournal(['a'],'direct');
  assert.equal(requests.length,3);assert.equal(unmergedOf('a',3).length,1);assert.equal(unmergedOf('a',2).length,1);
  assert(requests[2].includes('STAGE_1_EVENT'));assert(requests[2].includes('STAGE_3_EVENT'));assert(!requests[2].includes('JOURNAL_0'));
});

test('merged-review prompts organize factual event date ranges while retaining custom style and source timestamps',async()=>{
  writeStoredValue('yyphone:memory-journal-settings',{journalPrompt:'使用平实简洁的语气',journalMaxChars:400});
  writeJournalEntries([stage(1),stage(2),stage(3),stage(4)]);
  mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
    const body=JSON.parse(String(init.body)),system=body.messages[0].content;
    assert(system.includes(JOURNAL_MERGED_REVIEW_RULES));assert.match(system,/不按每天逐日罗列/);assert.match(system,/计划日期与实际发生日期分清/);assert.match(system,/使用平实简洁的语气/);
    assert.match(system,/800 字/);assert.match(body.messages[1].content,/2026年12月/);
    return answer();
  });
  await compressJournal('a');assert.equal(unmergedOf('a',3)[0].to,stage(3).to);
});

test('failure or changed source records never mark stages as merged; deleting a merged review restores its originals',async()=>{
  writeJournalEntries([stage(1),stage(2),stage(3),stage(4)]);let calls=0;
  mock.method(globalThis,'fetch',async()=>{
    calls++;
    if(calls===1)throw new Error('网络异常');
    if(calls===2)writeJournalEntries(readJournalEntries().map(e=>e.id==='stage-1'?{...e,content:'修改后的经历'}:e));
    return answer();
  });
  await assert.rejects(compressJournal('a'),/网络异常/);assert.equal(unmergedOf('a',2).length,4);
  await assert.rejects(compressJournal('a'),/已修改或删除/);assert.equal(unmergedOf('a',3).length,0);
  await compressJournal('a');const merged=unmergedOf('a',3)[0];deleteJournalEntry(merged.id);
  assert.equal(unmergedOf('a',3).length,0);assert.equal(unmergedOf('a',2).length,4);
});
