import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { activePersonaRecordSpace, clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { isPersonaRecordKey } from './personaStorage';
import { createIdentityProfile, deleteIdentitySession, IDENTITY_ARCHIVE_PRIORITY, IDENTITY_KEY, identityChatPrompt, identityModePrompt, isIdentityProfile, isIdentitySessions, readIdentitySessions, replyToIdentity, saveIdentityArchive, saveIdentitySession, type IdentitySession } from './identitySimulator';
import { CHAT_COMMUNICATION_RULES, WECHAT_REMOTE_SCENE_RULES, WECHAT_TEXT_STYLE_RULES } from './chatCommunication';
import { requestConfiguredAiText } from './aiApi';
import { getAutomaticWorldBookIdsForContacts } from './worldBookPrompt';
const values = new Map<string,string>();
Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: { getItem: (k:string) => values.get(k) ?? null, setItem: (k:string,v:string) => values.set(k,v), removeItem: (k:string) => values.delete(k), clear: () => values.clear(), key: (i:number) => [...values.keys()][i] ?? null, get length() { return values.size; } } } });
const setup = { title: '长安雨', world: '架空古代，无现代科技', playerIdentity: '游医', characterIdentity: '书院先生', relation: '初次相遇' };
const cast = { characterName: '林渡', originalPersona: '现代律师，独立，克制，不愿讨好别人', playerName: '小夏', playerPersonality: '开朗' };
const profile = { core: '独立克制，有自己的判断', characterBackground: '书院先生，出身寒门', playerBackground: '初到长安的游医', relationship: '檐下初见的陌生人', opening: '他收起书卷。“进来避雨吧。”' };
const session = (): IdentitySession => ({ id: 'au-a', createdAt: '2026-12-23T00:00:00Z', setup, cast, profile, messages: [{ role: 'assistant', content: profile.opening }] });
beforeEach(async () => { await clearDbStorage(); writeStoredValue('yyphone:api-presets', [{ id:'api', name:'test', endpoint:'https://test.invalid/v1', apiKey:'test', model:'test' }]); });
afterEach(() => mock.restoreAll());
test('identity adaptation uses selected AU and core personality without importing real chat or global world books', async () => {
  writeStoredValue('yyphone:wechat-chats', [{ secret: 'REAL_CHAT_SECRET' }]);
  mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.match(body.messages[0].content, /核心保持不变/);
    assert.match(body.messages[0].content, /原世界记忆/);
    assert.deepEqual(JSON.parse(body.messages.at(-1).content), { setup, cast });
    assert(!String(init.body).includes('REAL_CHAT_SECRET'));
    return Response.json({ choices: [{ message: { content: JSON.stringify(profile) } }] });
  });
  assert.deepEqual(await createIdentityProfile(setup, cast, new AbortController().signal), profile);
});
test('chat receives only this AU history, its fixed identities and the current message', async () => {
  const current = session();
  current.messages.push({ role: 'user', content: '先生在读什么？' }, { role: 'assistant', content: '一卷旧书。' });
  mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.match(body.messages[0].content, /不替玩家说话/);
    assert(body.messages[0].content.includes(profile.characterBackground));
    assert.deepEqual(body.messages.slice(1,-1), current.messages);
    assert.equal(body.messages.at(-1).content, '可以一起看吗？');
    return Response.json({ choices: [{ message: { content: '他把书向你推近了一些。' } }] });
  });
  assert.equal(await replyToIdentity(current, '可以一起看吗？', new AbortController().signal), '他把书向你推近了一些。');
});
test('sessions remain separate, updates preserve other worlds, deletion affects only its own AU', async () => {
  const space = activePersonaRecordSpace();
  await saveIdentitySession(session(), space);
  await saveIdentitySession({ ...session(), id:'au-b', setup: { ...setup, title:'星际' } }, space);
  await saveIdentitySession({ ...session(), messages:[...session().messages, { role:'user', content:'雨停了吗？' }] }, space);
  assert.equal(readIdentitySessions().length, 2);
  assert.equal(readIdentitySessions().find(s => s.id === 'au-b')?.messages.length, 1);
  await deleteIdentitySession('au-a');
  assert.deepEqual(readIdentitySessions().map(s => s.id), ['au-b']);
  assert(isPersonaRecordKey(IDENTITY_KEY));
  await assert.rejects(saveIdentitySession(session(), 'different-persona'), /人设已切换/);
});
test('invalid and cancelled generations never create partial archives', async () => {
  assert(!isIdentityProfile({ ...profile, core:'' }));
  assert(!isIdentitySessions([{ ...session(), messages: [{ role:'system', content:'bad' }] }]));
  mock.method(globalThis, 'fetch', async () => Response.json({ choices:[{message:{content:'{}'}}] }));
  await assert.rejects(createIdentityProfile(setup, cast, new AbortController().signal), /没有生成完整/);
  const active = new AbortController(); active.abort();
  await assert.rejects(createIdentityProfile(setup, cast, active.signal));
  assert.deepEqual(readIdentitySessions(), []);
});

test('online mode shares WeChat prompts; offline mode follows only the selected enabled preset requirements', () => {
  writeStoredValue('yyphone:offline-presets', [
    { id:'long', name:'长文本', targetWords:2500, temperature:0.7, entries:[{id:'e1',title:'文风',content:'CUSTOM_LONG_STYLE',enabled:true},{id:'e2',title:'关闭',content:'DISABLED_STYLE',enabled:false}] },
    { id:'short', name:'其他', targetWords:400, temperature:0.5, entries:[{id:'e3',title:'其他',content:'OTHER_STYLE',enabled:true}] },
  ]);
  const online = identityModePrompt({ mode:'online', offlinePresetId:'long' });
  assert(online.includes(CHAT_COMMUNICATION_RULES)); assert(online.includes(WECHAT_REMOTE_SCENE_RULES)); assert(online.includes(WECHAT_TEXT_STYLE_RULES));
  assert(!online.includes('CUSTOM_LONG_STYLE')); assert.match(online, /当前模式：线上对话/);
  const offline = identityModePrompt({ mode:'offline', offlinePresetId:'long' });
  assert.match(offline, /当前模式：线下剧情/); assert.match(offline, /CUSTOM_LONG_STYLE/); assert.match(offline, /2500/);
  assert(!offline.includes('DISABLED_STYLE')); assert(!offline.includes('OTHER_STYLE')); assert(!offline.includes(WECHAT_REMOTE_SCENE_RULES));
  assert.match(offline, /切换本身不代表瞬移/);
});

test('role and global books are defaults, explicit unchecking is honored in both profile and chat requests', async () => {
  writeStoredValue('yyphone:world-books', [
    {id:'global',name:'全局',isGlobal:true,entries:[{id:'g',title:'全局条目',content:'GLOBAL_LORE',depth:'front'}]},
    {id:'role',name:'角色',entries:[{id:'r',title:'角色条目',content:'ROLE_LORE',depth:'middle'}]},
    {id:'other',name:'其他',entries:[{id:'o',title:'其他条目',content:'OTHER_LORE',depth:'back'}]},
  ]);
  writeStoredValue('pocketos:wechat-contacts', [{id:'a',name:'林渡',persona:'独立',worldBooks:[{bookId:'role'}]}]);
  assert.deepEqual(getAutomaticWorldBookIdsForContacts(['a']), ['global','role']);
  const selected = identityChatPrompt({ ...session(), mode:'online', worldBookIds:['role'] });
  assert.match(selected, /ROLE_LORE/); assert(!selected.includes('GLOBAL_LORE')); assert(!selected.includes('OTHER_LORE'));
  const none = identityChatPrompt({ ...session(), worldBookIds:[] });
  assert(!none.includes('GLOBAL_LORE')); assert(!none.includes('ROLE_LORE'));
  mock.method(globalThis, 'fetch', async (_url:unknown, init:RequestInit) => {
    assert(String(init.body).includes('OTHER_LORE')); assert(!String(init.body).includes('GLOBAL_LORE')); assert(!String(init.body).includes('ROLE_LORE'));
    return Response.json({choices:[{message:{content:JSON.stringify(profile)}}]});
  });
  await createIdentityProfile(setup, cast, new AbortController().signal, {mode:'offline',worldBookIds:['other']});
});

test('AU requests omit configured token limits and mount the latest 100 messages with mode transitions; other apps retain their limits', async () => {
  writeStoredValue('yyphone:api-presets', [{id:'api',name:'test',endpoint:'https://test.invalid/v1',apiKey:'test',model:'test',maxTokens:12}]);
  const longSession: IdentitySession = { ...session(), mode:'online', messages:Array.from({length:300},(_,i) => ({role:i%2 ? 'assistant' : 'user',content:`AU_HISTORY_${i}`,mode:i<200 ? 'offline' : 'online'})) };
  let calls = 0;
  mock.method(globalThis, 'fetch', async (_url:unknown, init:RequestInit) => {
    const body = JSON.parse(String(init.body)); calls++;
    if (calls <= 3) assert(!Object.hasOwn(body,'max_tokens'));
    else assert.equal(body.max_tokens,12);
    if (calls === 2) {
      assert.equal(body.messages.length,102);
      assert.equal(body.messages[1].content,'【当时模式：线上】\nAU_HISTORY_200');
      assert.equal(body.messages[100].content,'【当时模式：线上】\nAU_HISTORY_299');
      assert.match(body.messages[0].content,/当前模式：线上对话/);
    }
    if (calls === 3) assert.match(body.messages[0].content,/当前模式：线下剧情/);
    return Response.json({choices:[{message:{content:calls===1 ? JSON.stringify(profile) : '回复正文'}}]});
  });
  await createIdentityProfile(setup,cast,new AbortController().signal,{mode:'online'});
  await replyToIdentity(longSession,'继续远程交流',new AbortController().signal);
  await replyToIdentity({...longSession,mode:'offline'},'来到书院门口',new AbortController().signal);
  await requestConfiguredAiText('普通任务','正文');
  assert.equal(calls,4);
});

test('Google AU requests omit maxOutputTokens even when an API preset has a cap', async () => {
  writeStoredValue('yyphone:api-presets', [{id:'api',name:'test',endpoint:'https://generativelanguage.googleapis.com/v1beta',apiKey:'test',model:'gemini-test',maxTokens:10}]);
  mock.method(globalThis, 'fetch', async (_url:unknown, init:RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert(!Object.hasOwn(body.generationConfig ?? {},'maxOutputTokens'));
    return Response.json({candidates:[{content:{parts:[{text:'角色回复'}]}}]});
  });
  await replyToIdentity({...session(),mode:'online'},'你好',new AbortController().signal);
  await replyToIdentity({...session(),mode:'offline'},'叩门',new AbortController().signal);
});

test('settings and per-message modes persist, and legacy AU archives remain readable', async () => {
  assert(isIdentitySessions([session()]));
  const updated: IdentitySession = {...session(),mode:'online',offlinePresetId:'long',worldBookIds:[],messages:[...session().messages,{role:'user',content:'书已收到',mode:'online'}]};
  await saveIdentitySession(updated,activePersonaRecordSpace());
  const { updatedAt, ...stored } = readIdentitySessions()[0];
  assert(updatedAt); assert.deepEqual(stored,updated);
  assert(!isIdentitySessions([{...updated,mode:'wrong'}]));
  assert(!isIdentitySessions([{...updated,worldBookIds:[42]}]));
});

test('editing an AU archive preserves its history, summaries, settings, draft and other worlds', async () => {
  const space = activePersonaRecordSpace();
  const original: IdentitySession = {...session(),draft:'未发送的信',worldBookIds:['book'],summaries:[{id:'summary',startLayer:1,endLayer:100,content:'已发生的经历',createdAt:'2026-12-23'}]};
  await saveIdentitySession(original,space);await saveIdentitySession({...session(),id:'other'},space);
  const edited = await saveIdentityArchive(original.id,{...setup,title:' 新名字 '},{...profile,characterBackground:' 已编辑的本世界身份 '},space);
  assert.equal(edited.setup.title,'新名字');assert.equal(edited.profile.characterBackground,'已编辑的本世界身份');
  assert.deepEqual(edited.messages,original.messages);assert.deepEqual(edited.summaries,original.summaries);assert.deepEqual(edited.worldBookIds,['book']);assert.equal(edited.draft,original.draft);
  assert.equal(readIdentitySessions().find(s=>s.id==='other')?.profile.characterBackground,profile.characterBackground);
  await assert.rejects(saveIdentityArchive(original.id,setup,{...profile,core:'  '},space),/填写完整/);
  await assert.rejects(saveIdentityArchive('missing',setup,profile,space),/已不存在/);
});

test('every round sends the latest saved full archive, current persona reference, selected lore and active mode rules', async () => {
  const space=activePersonaRecordSpace(),stale:IdentitySession={...session(),cast:{...cast,characterId:'a'},worldBookIds:['book'],mode:'offline',offlinePresetId:'long'};
  await saveIdentitySession(stale,space);
  writeStoredValue('pocketos:wechat-contacts',[{id:'a',name:'林渡',persona:'CURRENT_PERSONA_REFERENCE',worldBooks:[]}]);
  writeStoredValue('yyphone:world-books',[{id:'book',name:'绑定世界书',entries:[{id:'e',title:'条目',content:'BOUND_LORE_EVERY_ROUND',depth:'front'}]}]);
  writeStoredValue('yyphone:offline-presets',[{id:'long',name:'长篇',targetWords:1800,temperature:0.7,entries:[{id:'style',title:'文风',content:'SELECTED_PRESET_EVERY_ROUND',enabled:true}]}]);
  const editedProfile={...profile,core:'EDITED_CORE',characterBackground:'EDITED_CHARACTER',playerBackground:'EDITED_PLAYER',relationship:'EDITED_RELATION',opening:'EDITED_OPENING'};
  await saveIdentityArchive(stale.id,{...setup,world:'EDITED_WORLD'},editedProfile,space);let calls=0;
  mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
    const body=JSON.parse(String(init.body)),system=body.messages[0].content;calls++;
    assert(system.includes(IDENTITY_ARCHIVE_PRIORITY));assert(system.includes('这是另一个世界'));assert(system.includes('CURRENT_PERSONA_REFERENCE'));assert(system.includes('BOUND_LORE_EVERY_ROUND'));
    for(const value of Object.values(editedProfile))assert(system.includes(value));assert(system.includes('EDITED_WORLD'));
    if(calls===1)assert(system.includes('SELECTED_PRESET_EVERY_ROUND'));
    else {assert(system.includes('当前模式：线上对话'));assert(!system.includes('SELECTED_PRESET_EVERY_ROUND'));}
    return Response.json({choices:[{message:{content:'本世界的回复'}}]});
  });
  await replyToIdentity(stale,'第一轮',new AbortController().signal);
  const live=readIdentitySessions().find(s=>s.id===stale.id)!;await saveIdentitySession({...live,mode:'online'},space);
  await replyToIdentity(stale,'第二轮',new AbortController().signal);assert.equal(calls,2);
});

test('a profile changed during generation discards the stale reply', async () => {
  const space=activePersonaRecordSpace();await saveIdentitySession(session(),space);
  mock.method(globalThis,'fetch',async()=>{await saveIdentityArchive(session().id,setup,{...profile,core:'新性格档案'},space);return Response.json({choices:[{message:{content:'旧档案下的回复'}}]});});
  await assert.rejects(replyToIdentity(session(),'你好',new AbortController().signal),/身份档案已变化/);
  assert.equal(readIdentitySessions()[0].messages.length,1);
});
