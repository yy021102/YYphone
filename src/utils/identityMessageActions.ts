import { activePersonaRecordSpace } from './dbStorage';
import { activeIdentityHistory, generateIdentityText, identityMode, readIdentitySessions, updateIdentitySession, type IdentityMessage, type IdentitySession, type IdentityVersion } from './identitySimulator';

function messageAt(world: IdentitySession, index: number) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= world.messages.length) throw new Error('这条消息已不存在，请刷新后重试。');
  return world.messages[index];
}
export function identityMessageVersions(message: IdentityMessage): IdentityVersion[] {
  return message.versions ?? [{ content: message.content, mode: message.mode }];
}
function versionsWithCurrentTail(world: IdentitySession, index: number) {
  const message = messageAt(world,index), versions = [...identityMessageVersions(message)];
  versions[message.versionIndex ?? 0] = { content: message.content, mode: message.mode, following: world.messages.slice(index + 1) };
  return versions;
}
function changedTimeline(world: IdentitySession, messages: IdentityMessage[], index: number): IdentitySession {
  return { ...world, messages, pendingReply: messages.at(-1)?.role === 'user', historyRevision: crypto.randomUUID(), updatedAt: new Date().toISOString(), summaries: (world.summaries ?? []).filter(s => s.endLayer <= index), summaryError: '' };
}
const timelineKey = (world:IdentitySession) => JSON.stringify([world.historyRevision,activeIdentityHistory(world.messages)]);
export async function beginIdentityReply(world:IdentitySession,text:string,space=activePersonaRecordSpace()) {
  const content=text.trim();if(!content)throw new Error('消息内容不能为空。');
  const saved=await updateIdentitySession(world.id,space,live=>{
    if(timelineKey(live)!==timelineKey(world))throw new Error('对话已变化，请重新发送。');
    return {...live,messages:[...live.messages,{role:'user',content,mode:identityMode(live)}],draft:'',pendingReply:true,updatedAt:new Date().toISOString()};
  });
  if(!saved)throw new Error('这个世界已不存在。');return saved;
}
export async function finishIdentityReply(world:IdentitySession,content:string,signal:AbortSignal,space=activePersonaRecordSpace()) {
  const saved=await updateIdentitySession(world.id,space,live=>{
    signal.throwIfAborted();
    if(!live.pendingReply || timelineKey(live)!==timelineKey(world) || JSON.stringify([live.setup,live.profile,live.mode,live.worldBookIds,live.offlinePresetId])!==JSON.stringify([world.setup,world.profile,world.mode,world.worldBookIds,world.offlinePresetId]))throw new Error('生成期间对话或档案已变化，未保存旧回复。');
    return {...live,messages:[...live.messages,{role:'assistant',content,mode:identityMode(world)}],pendingReply:false,updatedAt:new Date().toISOString()};
  });
  if(!saved)throw new Error('这个世界已不存在。');return saved;
}
async function mutate(id: string, index: number, expected: IdentityMessage, work: (live: IdentitySession) => IdentitySession, space: string) {
  const saved = await updateIdentitySession(id,space,live => {
    if (JSON.stringify(messageAt(live,index)) !== JSON.stringify(expected)) throw new Error('这条消息已变化，请按当前版本重试。');
    return work(live);
  });
  if (!saved) throw new Error('这个世界已不存在。');
  return saved;
}
export function editIdentityMessage(id: string, index: number, expected: IdentityMessage, text: string, space = activePersonaRecordSpace()) {
  const content=text.trim();if(!content) return Promise.reject(new Error('消息内容不能为空。'));
  return mutate(id,index,expected,live => {
    const message=messageAt(live,index);
    if (message.content === content) return live;
    let edited: IdentityMessage = { ...message, content };
    if(message.role==='assistant'){
      const versions=versionsWithCurrentTail(live,index);versions.push({content,mode:message.mode,following:live.messages.slice(index+1)});
      edited={...edited,versions,versionIndex:versions.length-1};
    }
    return changedTimeline(live,live.messages.map((m,i)=>i===index?edited:m),index);
  },space);
}
export const deleteIdentityMessage = (id:string,index:number,expected:IdentityMessage,space=activePersonaRecordSpace()) =>
  mutate(id,index,expected,live => changedTimeline(live,live.messages.filter((_,i)=>i!==index),index),space);

export function selectIdentityVersion(id:string,index:number,expected:IdentityMessage,versionIndex:number,space=activePersonaRecordSpace()) {
  return mutate(id,index,expected,live=>{
    const message=messageAt(live,index);if(message.role!=='assistant')throw new Error('只有角色回复可以切换版本。');
    const versions=versionsWithCurrentTail(live,index);
    if(!Number.isSafeInteger(versionIndex)||versionIndex<0||versionIndex>=versions.length)throw new Error('这个版本已不存在。');
    if(versionIndex===(message.versionIndex??0))return live;
    const selected=versions[versionIndex];
    const next={...message,content:selected.content,mode:selected.mode,versions,versionIndex};
    return changedTimeline(live,[...live.messages.slice(0,index),next,...(selected.following??[])],index);
  },space);
}

export async function regenerateIdentityMessage(id:string,index:number,expected:IdentityMessage,keepCurrent:boolean,signal:AbortSignal,space=activePersonaRecordSpace()) {
  if(space!==activePersonaRecordSpace())throw new Error('玩家人设已切换，请重新打开。');
  const world=readIdentitySessions().find(s=>s.id===id);if(!world)throw new Error('这个世界已不存在。');
  const message=messageAt(world,index);
  if(message.role!=='assistant')throw new Error('只有角色回复可以重新生成。');
  if(JSON.stringify(message)!==JSON.stringify(expected))throw new Error('这条消息已变化，请重试。');
  const snapshot=JSON.stringify([world.setup,world.cast,world.profile,world.mode,world.offlinePresetId,world.worldBookIds,world.historyRevision,activeIdentityHistory(world.messages)]);
  let prefix=world.messages.slice(0,index);
  const last=prefix.at(-1),input=last?.role==='user'?last.content:index===0?'根据本世界档案和初始关系，重新书写开场。':'承接此前已经发生的剧情，继续角色的回应。';
  if(last?.role==='user')prefix=prefix.slice(0,-1);
  const context={...world,messages:prefix,summaries:(world.summaries??[]).filter(s=>s.endLayer<=prefix.length)};
  const content=await generateIdentityText(context,input,signal,'【本轮任务：生成候选版本】仅根据当前档案、模式及本次提供的历史，为目标位置生成另一种自然的角色回复或开场。未提供的旧回复、候选版本与后续剧情不属于此分支已发生事实，不复述、预知或承接那些内容。上面的任务性输入不代表玩家新发了一条消息；若含此前玩家原话，回应这条原话。');
  signal.throwIfAborted();
  const saved=await updateIdentitySession(id,space,live=>{
    signal.throwIfAborted();
    if(JSON.stringify([live.setup,live.cast,live.profile,live.mode,live.offlinePresetId,live.worldBookIds,live.historyRevision,activeIdentityHistory(live.messages)])!==snapshot || JSON.stringify(messageAt(live,index))!==JSON.stringify(expected))throw new Error('生成期间档案、模式或对话已变化，未保存旧结果。');
    const versions=versionsWithCurrentTail(live,index);versions.push({content,mode:identityMode(live),following:[]});
    if(keepCurrent)return {...live,messages:live.messages.map((m,i)=>i===index?{...m,versions,versionIndex:m.versionIndex??0}:m),updatedAt:new Date().toISOString()};
    const next={...messageAt(live,index),content,mode:identityMode(live),versions,versionIndex:versions.length-1};
    return changedTimeline(live,[...live.messages.slice(0,index),next],index);
  });
  if(!saved)throw new Error('这个世界已删除，未保存生成结果。');
  return saved;
}
