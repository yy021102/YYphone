import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { buildPrompt } from './buildPrompt';
import { CHAT_NARRATION_RULES } from './chatNarration';

const values=new Map<string,string>();
Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k),clear:()=>values.clear(),key:(i:number)=>[...values.keys()][i]??null,get length(){return values.size}}}});
const at='2026-12-23T10:00:00Z';
const narration=(id:string,text:string,source='user-narration')=>({id,text,senderId:'narrator',source,createdAt:at});
const spoken=(id:string,text:string,senderId='user')=>({id,text,senderId,createdAt:at});
const chat=(messages:unknown[],patch={})=>({id:'main',type:'direct',participantIds:['a'],noteName:'',context:'',narratorEnabled:false,currentChatHistoryCount:100,messages,...patch});
beforeEach(async()=>{await clearDbStorage();writeStoredValue('pocketos:wechat-contacts',[{id:'a',name:'林渡',persona:'独立克制',worldBooks:[]},{id:'b',name:'时予',persona:'爽朗',worldBooks:[]}]);});

test('character narration remains mounted even with AI narration disabled, in plain and structured histories',()=>{
  writeStoredValue('yyphone:wechat-chats',[chat([spoken('u1','在读什么'),{...narration('n1','CHAR_SIDE_窗边的雨滴打湿了林渡的书页','character-narration'),speakerId:'a',replyBatchId:'old'},spoken('a1','一本旧书','a'),spoken('u2','后来呢')])]);
  for(const structuredHistory of [false,true]){
    const prompt=buildPrompt({chatId:'main',structuredHistory,timeAwarenessEnabled:false});
    assert(prompt[0].content.includes(CHAT_NARRATION_RULES));
    const record=prompt.find(m=>m.content.includes('CHAR_SIDE_'))!;assert(record);assert.equal(record.role,'system');assert(record.content.includes('角色侧旁白'));assert(record.content.includes('林渡一侧的旁白'));
  }
});

test('player narration carries objective events, time passage, private environment and psychology without becoming spoken dialogue',()=>{
  writeStoredValue('yyphone:wechat-chats',[chat([spoken('u1','我出门了'),narration('n1','两周过去了 小城发生了停电事件'),narration('n2','玩家躲在安静的房间里 心里有些失落')])]);
  const prompt=buildPrompt({chatId:'main',timeAwarenessEnabled:false}),body=prompt.map(m=>m.content).join('\n');
  assert(body.includes('两周过去了 小城发生了停电事件'));assert(body.includes('玩家躲在安静的房间里 心里有些失落'));
  assert(prompt.at(-1)!.content.includes('不是玩家发出的聊天台词'));assert.equal(prompt.filter(m=>m.content.includes('玩家躲在安静的房间里 心里有些失落')).length,1);
  assert(body.includes('模型必须理解并使用这些信息'));assert(body.includes('模型知道描述，不等于角色自动全知'));
});

test('mounted narration retains its source chat and speaker rather than becoming the current role environment',()=>{
  writeStoredValue('yyphone:wechat-chats',[chat([spoken('current','你好')],{attachHistory:true,attachedHistoryChatIds:['group'],attachedHistoryCounts:{group:10}}),chat([{...narration('gn','OTHER_ROLE_时予走进了车站','character-narration'),speakerId:'b',replyBatchId:'group-batch'}],{id:'group',type:'group',participantIds:['a','b'],groupTitle:'读书群'})]);
  const prompt=buildPrompt({chatId:'main',timeAwarenessEnabled:false});
  const mounted=prompt.find(m=>m.content.includes('OTHER_ROLE_'))!;assert(mounted);assert.equal(mounted.tokenCategory,'mountedHistory');assert(mounted.content.includes('挂载群聊'));assert(mounted.content.includes('时予一侧的旁白'));
});

test('regeneration drops only the replaced batch narration and retains earlier confirmed scene facts',()=>{
  writeStoredValue('yyphone:wechat-chats',[chat([spoken('u1','你好'),{...narration('old-n','CONFIRMED_林渡关上窗户','character-narration'),replyBatchId:'old'}, {...spoken('old-a','窗关上了','a'),replyBatchId:'old'},spoken('u2','下雨了吗'),{...spoken('new-a','REPLACED_REPLY','a'),replyBatchId:'new'},{...narration('new-n','REPLACED_SCENE','character-narration'),replyBatchId:'new'}])]);
  const body=buildPrompt({chatId:'main',regenerate:true,timeAwarenessEnabled:false}).map(m=>m.content).join('\n');
  assert(body.includes('CONFIRMED_林渡关上窗户'));assert(!body.includes('REPLACED_REPLY'));assert(!body.includes('REPLACED_SCENE'));
});

test('explicitly hidden narration is not mounted as scene context',()=>{
  writeStoredValue('yyphone:wechat-chats',[chat([{...narration('hidden','HIDDEN_SCENE','character-narration'),hidden:true},spoken('new','你好')])]);
  assert(!buildPrompt({chatId:'main',timeAwarenessEnabled:false}).some(m=>m.content.includes('HIDDEN_SCENE')));
});
