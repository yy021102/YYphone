import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { activePersonaRecordSpace, clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { isPersonaRecordKey } from './personaStorage';
import { createIdentityProfile, deleteIdentitySession, IDENTITY_KEY, identityChatPrompt, identityModePrompt, isIdentityProfile, isIdentitySessions, readIdentitySessions, replyToIdentity, saveIdentitySession, type IdentitySession } from './identitySimulator';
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
