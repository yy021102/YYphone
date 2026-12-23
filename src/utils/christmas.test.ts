import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { CHRISTMAS_KEY, christmasDue, prepareChristmasGift, readChristmasYears, readChristmasUnlocked, saveChristmasWish, unlockChristmasTheme, updateChristmasYear } from './christmas';
import { isPersonaRecordKey } from './personaStorage';
import { CABIN_DEMO, isCabinContent } from './christmasCabin';
import { CHRISTMAS_LETTER_PROMPT } from './christmasLetterPrompt';
const values = new Map<string,string>();
Object.defineProperty(globalThis,'window',{configurable:true,value:{dispatchEvent:()=>true,localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k),clear:()=>values.clear(),key:(i:number)=>[...values.keys()][i]??null,get length(){return values.size}}}});
beforeEach(async()=>{await clearDbStorage();writeStoredValue('pocketos:wechat-contacts',[{id:'a',name:'林渡',persona:'安静、独立思考',avatarUrl:'PHOTO_NOT_CONTEXT',worldBooks:[]}]);writeStoredValue('yyphone:api-presets',[{id:'api',name:'test',endpoint:'https://test.invalid/v1',apiKey:'test',model:'test'}]);});
afterEach(()=>mock.restoreAll());
test('Christmas opens on December 24 and saved wishes can receive gifts immediately',()=>{
 assert.equal(christmasDue({},new Date(2026,11,21)),null);
 assert.equal(christmasDue({},new Date(2026,11,23,23,59)),null);
 assert.deepEqual(christmasDue({},new Date(2026,11,24,23,59)),{year:2026,phase:'wish'});
 assert.deepEqual(christmasDue({'2026':{eveSeen:true}},new Date(2026,11,24)),{year:2026,phase:'wish'});
 assert.deepEqual(christmasDue({'2026':{eveSeen:true,wish:{text:'愿望',characterId:'a'}}},new Date(2026,11,24)),{year:2026,phase:'gifts'});
 assert.deepEqual(christmasDue({'2026':{giftSeen:true}},new Date(2026,11,25)),{year:2026,phase:'wish'});
 assert.equal(christmasDue({'2026':{wish:{text:'愿望',characterId:'a'},gift:{name:'礼物',description:'描述',blessing:'祝福',characterName:'林渡'}}},new Date(2026,11,25)),null);
 assert.deepEqual(christmasDue({'2026':{wish:{text:'愿望',characterId:'a'}}},new Date(2027,0,3)),{year:2026,phase:'gifts'});
 assert.deepEqual(christmasDue({'2026':{giftSeen:true}},new Date(2027,11,24)),{year:2027,phase:'wish'});
});
test('wishes validate character and remain writable until a gift has been prepared',async()=>{
 await saveChristmasWish(2026,{text:'多一点自由',characterId:'a'},new Date(2026,11,24));
 await saveChristmasWish(2026,{text:'new',characterId:'a'},new Date(2026,11,25));
 await assert.rejects(saveChristmasWish(2026,{text:'wrong',characterId:'missing'},new Date(2026,11,24)));
 assert.equal(readChristmasYears()[2026].wish?.text,'new');
 await updateChristmasYear(2026,{gift:{name:'礼物',description:'描述',blessing:'祝福',characterName:'林渡'}});
 await assert.rejects(saveChristmasWish(2026,{text:'再次修改',characterId:'a'},new Date(2026,11,22)));
});
test('serialized year patches preserve wishes, gifts and seen flags; reward is shared, wishes are persona scoped',async()=>{
 await Promise.all([updateChristmasYear(2026,{eveSeen:true}),updateChristmasYear(2026,{wish:{text:'愿望',characterId:'a'}})]);
 assert(readChristmasYears()[2026].eveSeen);assert(readChristmasYears()[2026].wish);
 await unlockChristmasTheme();await unlockChristmasTheme();assert(readChristmasUnlocked());
 assert(isPersonaRecordKey(CHRISTMAS_KEY));assert(!isPersonaRecordKey('yyphone:christmas-reward'));
});
const answer=()=>Response.json({choices:[{message:{content:JSON.stringify({name:'一盏阅读灯',description:CABIN_DEMO.objects[0].text,blessing:CABIN_DEMO.memories.map(m=>m.text).join('\n\n'),cabin:CABIN_DEMO})}}]});
test('gift request uses the selected wish, stores complete results, and reopens without another API call',async()=>{
 await updateChristmasYear(2026,{wish:{text:'多一点自由',characterId:'a'}});let calls=0;
 mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{calls++;assert(String(init.body).includes('多一点自由'));assert(!String(init.body).includes('PHOTO_NOT_CONTEXT'));assert(!Object.hasOwn(JSON.parse(String(init.body)), 'max_tokens'));return answer()});
 const gift=await prepareChristmasGift(2026,new AbortController().signal);assert.equal(gift.characterName,'林渡');assert.equal(readChristmasYears()[2026].gift?.name,'一盏阅读灯');
 assert.deepEqual(readChristmasYears()[2026].gift?.cabin, CABIN_DEMO);
 await prepareChristmasGift(2026,new AbortController().signal);assert.equal(calls,1);
});
test('cabin requires full content and four distinct matching pairs',()=>{
 assert(isCabinContent(CABIN_DEMO));
 assert(!isCabinContent({...CABIN_DEMO,objects:CABIN_DEMO.objects.slice(1)}));
 assert(!isCabinContent({...CABIN_DEMO,memories:[{title:'空',text:'短',note:'短'}]}));
 assert(!isCabinContent({...CABIN_DEMO,game:{...CABIN_DEMO.game,pairs:Array(4).fill(CABIN_DEMO.game.pairs[0])}}));
});
test('cabin allows brief character remarks and long letters without length quotas',()=>{
 assert(isCabinContent({...CABIN_DEMO,invitation:'进来。',secret:'看什么，给你的。',objects:CABIN_DEMO.objects.map(o=>({...o,text:'拿着。'}))}));
 assert(isCabinContent({...CABIN_DEMO,invitation:'话'.repeat(6000)}));
 assert(!isCabinContent({...CABIN_DEMO,secret:'   '}));
});
test('gift request includes the latest 200 complete visible messages and active user persona',async()=>{
 writeStoredValue('pocketos:personas',{activeProfileId:'p',profiles:[{id:'p',name:'测试玩家',personality:'爱看星星',background:'住在海边',speakingStyle:'简短直接'}]});
 writeStoredValue('yyphone:wechat-chats',[{id:'chat',type:'direct',participantIds:['a'],context:'相识多年的朋友',messages:Array.from({length:205},(_,i)=>({id:`c${i}`,senderId:i%2?'user':'a',text:`CHAT_${String(i).padStart(3,'0')}_`+'长'.repeat(220),createdAt:new Date(2026,11,20,0,i).toISOString()}))}]);
 await updateChristmasYear(2026,{wish:{text:'一场冬日旅行',characterId:'a'}});
 mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{const body=JSON.parse(String(init.body));const task=JSON.parse(body.messages.at(-1).content);assert(body.messages[0].content.includes(CHRISTMAS_LETTER_PROMPT));assert(!Object.hasOwn(body,'max_tokens'));assert.equal(task.material.filter((s:any)=>s.kind==='chat').length,200);assert(task.material[0].text.startsWith('CHAT_005_'));assert(task.material[199].text.endsWith('长'.repeat(220)));assert.equal(task.user.personality,'爱看星星');assert.equal(task.user.speakingStyle,'简短直接');assert(task.character.relation.some((s:string)=>s.includes('相识多年的朋友')));assert.equal(task.materialSpeakers.character,'林渡');return answer()});
 await prepareChristmasGift(2026,new AbortController().signal);
});
test('failed or aborted generation leaves the wish available and never records an incomplete gift',async()=>{
 await updateChristmasYear(2026,{wish:{text:'愿望',characterId:'a'}});
 mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:'{}'}}]}));
 await assert.rejects(prepareChristmasGift(2026,new AbortController().signal));assert(!readChristmasYears()[2026].gift);
 const controller=new AbortController();controller.abort();await assert.rejects(prepareChristmasGift(2026,controller.signal));assert(readChristmasYears()[2026].wish);
});
test('a changed wish during generation rejects the stale gift and preserves the new wish',async()=>{
 await updateChristmasYear(2026,{wish:{text:'原来的愿望',characterId:'a'}});
 mock.method(globalThis,'fetch',async()=>{await updateChristmasYear(2026,{wish:{text:'修改后的愿望',characterId:'a'}});return answer()});
 await assert.rejects(prepareChristmasGift(2026,new AbortController().signal));
 assert.equal(readChristmasYears()[2026].wish?.text,'修改后的愿望');assert(!readChristmasYears()[2026].gift);
});
