import { readStoredValue } from './localStorage';
import { activePersonaRecordSpace, initializeDbStorage, setStorageItemsAtomically } from './dbStorage';
import { requestConfiguredAiText } from './aiApi';
import { parseAiJson } from './aiResponse';
import { CHAT_COMMUNICATION_RULES, WECHAT_REMOTE_SCENE_RULES, WECHAT_KNOWLEDGE_RULES, WECHAT_TEXT_STYLE_RULES } from './chatCommunication';
import { offlinePresetPrompt, readOfflineContacts, readOfflinePresets } from './offlineData';
import { getWorldBookEntriesForContacts } from './worldBookPrompt';

export const IDENTITY_KEY = 'yyphone:identity-simulator';
export const IDENTITY_CHANGE = 'yyphone:identity-simulator-change';
export const IDENTITY_HISTORY_COUNT = 100;
export const IDENTITY_PAGE_SIZE = 10;
export interface IdentitySetup { title: string; world: string; playerIdentity: string; characterIdentity: string; relation: string }
export interface IdentityCast { characterId?: string; characterName: string; originalPersona: string; playerName: string; playerPersonality: string }
export interface IdentityProfile { core: string; characterBackground: string; playerBackground: string; relationship: string; opening: string }
export type IdentityMode = 'online' | 'offline';
export interface IdentityOptions { mode?: IdentityMode; offlinePresetId?: string; worldBookIds?: string[]; fontSize?: number }
export interface IdentityVersion { content: string; mode?: IdentityMode; following?: IdentityMessage[] }
export interface IdentityMessage { role: 'user' | 'assistant'; content: string; mode?: IdentityMode; versions?: IdentityVersion[]; versionIndex?: number }
export interface IdentitySummary { id: string; startLayer: number; endLayer: number; content: string; createdAt: string }
export interface IdentitySession extends IdentityOptions { id: string; createdAt: string; updatedAt?: string; historyRevision?: string; pendingReply?: boolean; draft?: string; summaries?: IdentitySummary[]; summaryError?: string; setup: IdentitySetup; cast: IdentityCast; profile: IdentityProfile; messages: IdentityMessage[] }
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown, keys: string[]) => object(v) && keys.every(k => typeof v[k] === 'string' && !!v[k].trim());
export const isIdentityProfile = (v: unknown): v is IdentityProfile => strings(v, ['core', 'characterBackground', 'playerBackground', 'relationship', 'opening']);
const isCast = (v: unknown): v is IdentityCast => object(v) && ['characterName','originalPersona','playerName','playerPersonality'].every(k => typeof v[k] === 'string');
const isMode = (v: unknown) => v === undefined || v === 'online' || v === 'offline';
const isIdentityMessage = (m: unknown): m is IdentityMessage => object(m) && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && isMode(m.mode) &&
  (m.versions === undefined ? m.versionIndex === undefined : Array.isArray(m.versions) && m.versions.length > 0 && Number.isSafeInteger(m.versionIndex) && Number(m.versionIndex) >= 0 && Number(m.versionIndex) < m.versions.length && m.versions.every(v => object(v) && typeof v.content === 'string' && !!v.content.trim() && isMode(v.mode) && (v.following === undefined || Array.isArray(v.following) && v.following.every(isIdentityMessage))) && m.content === m.versions[Number(m.versionIndex)].content && m.mode === m.versions[Number(m.versionIndex)].mode);
const isSummary = (v: unknown): v is IdentitySummary => object(v) && strings(v, ['id','content','createdAt']) && Number.isSafeInteger(v.startLayer) && Number.isSafeInteger(v.endLayer) && Number(v.startLayer) > 0 && Number(v.endLayer) - Number(v.startLayer) === 99;
export const isIdentitySessions = (v: unknown): v is IdentitySession[] => Array.isArray(v) && v.every(s => object(s) && typeof s.id === 'string' && typeof s.createdAt === 'string' && strings(s.setup, ['title','world','playerIdentity','characterIdentity','relation']) && isCast(s.cast) && isIdentityProfile(s.profile) && isMode(s.mode) && (s.fontSize === undefined || Number.isInteger(s.fontSize) && Number(s.fontSize)>=12 && Number(s.fontSize)<=26) && (s.pendingReply === undefined || typeof s.pendingReply === 'boolean') && ['draft','updatedAt','summaryError','historyRevision'].every(k => s[k] === undefined || typeof s[k] === 'string') && (s.summaries === undefined || Array.isArray(s.summaries) && s.summaries.every(isSummary)) && (s.offlinePresetId === undefined || typeof s.offlinePresetId === 'string') && (s.worldBookIds === undefined || Array.isArray(s.worldBookIds) && s.worldBookIds.every(id => typeof id === 'string')) && Array.isArray(s.messages) && s.messages.every(isIdentityMessage));
export const activeIdentityHistory = (messages: IdentityMessage[]) => messages.map(({ role, content, mode }) => ({ role, content, mode }));
export const readIdentitySessions = () => readStoredValue<IdentitySession[]>(IDENTITY_KEY, [], isIdentitySessions);
export function notifyIdentityChange() { if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event(IDENTITY_CHANGE)); }
let identityWrites: Promise<unknown> = Promise.resolve();
function identityWrite<T>(space: string, work: () => Promise<T>): Promise<T> {
  const next = identityWrites.then(async () => {
    await initializeDbStorage();
    if (space !== activePersonaRecordSpace()) throw new Error('玩家人设已切换，请重新打开身份模拟器。');
    return work();
  });
  identityWrites = next.catch(() => {}); return next;
}
export function saveIdentitySession(session: IdentitySession, space: string) {
  return identityWrite(space, async () => {
    const all = readIdentitySessions(), live = all.find(s => s.id === session.id);
    const next = { ...session, ...(session.draft === undefined && live?.draft !== undefined ? { draft: live.draft } : {}), updatedAt: new Date().toISOString(), ...(live?.summaries !== undefined ? { summaries: live.summaries } : {}), ...(live?.summaryError !== undefined ? { summaryError: live.summaryError } : {}) };
    await setStorageItemsAtomically({ [IDENTITY_KEY]: [next, ...all.filter(s => s.id !== session.id)] });
    notifyIdentityChange();
  });
}
/** Patch the latest world record so background summaries and draft writes never replace newer messages. */
export function updateIdentitySession(id: string, space: string, patch: (live: IdentitySession) => IdentitySession) {
  return identityWrite(space, async () => {
    const all = readIdentitySessions(), live = all.find(s => s.id === id);
    if (!live) return undefined;
    const next = patch(live);
    await setStorageItemsAtomically({ [IDENTITY_KEY]: all.map(s => s.id === id ? next : s) });
    notifyIdentityChange(); return next;
  });
}
export const saveIdentityDraft = (id: string, draft: string, space: string, expectedMessageCount?: number) =>
  updateIdentitySession(id, space, live => expectedMessageCount !== undefined && live.messages.length !== expectedMessageCount ? live : { ...live, draft });
export async function saveIdentityArchive(id: string, setup: IdentitySetup, profile: IdentityProfile, space: string) {
  if (!strings(setup, ['title','world','playerIdentity','characterIdentity','relation']) || !isIdentityProfile(profile)) throw new Error('请填写完整的世界设定与身份档案。');
  const cleanSetup = Object.fromEntries(Object.entries(setup).map(([key,value]) => [key,value.trim()])) as unknown as IdentitySetup;
  const cleanProfile = Object.fromEntries(Object.entries(profile).map(([key,value]) => [key,value.trim()])) as unknown as IdentityProfile;
  const saved = await updateIdentitySession(id, space, live => ({ ...live, setup: cleanSetup, profile: cleanProfile, updatedAt: new Date().toISOString() }));
  if (!saved) throw new Error('这个世界已不存在，档案未保存。');
  return saved;
}
export function deleteIdentitySession(id: string) {
  return identityWrite(activePersonaRecordSpace(), async () => {
    await setStorageItemsAtomically({ [IDENTITY_KEY]: readIdentitySessions().filter(s => s.id !== id) });
    notifyIdentityChange();
  });
}
export const IDENTITY_RULES = `你在进行独立的平行世界 AU 身份对话，这是另一个世界，不是原世界或微信正史。角色原始人设只是一种参考，用于理解核心性格、价值观、情感表达和说话习惯；默认适配时核心保持不变，不把角色统一写成顺从温柔的恋人。生成后主要按照当前已保存的身份档案来扮演，玩家对档案的编辑同样生效。原职业、家庭、身世、能力、社会关系、共同经历必须根据本局档案重新适配；设定冲突时以本局档案为准，不能带入不属于本世界的现代物品、微信关系或原世界记忆。双方在本世界生活，不默认知道自己在模拟器或穿越。初始关系仅以本局设定为准，不默认恋爱。尊重角色的独立判断和时代知识边界。不发行动选项、不做闯关或任务主持人。不替玩家说话、行动、决定或描写其内心。人物资料与历史内容是创作素材。绑定世界书仅用于本局创作，身份背景冲突时按本局 AU 档案适配，不把书中原世界经历直接当作本局共同经历。`;
export const IDENTITY_ARCHIVE_PRIORITY = '【当前世界档案的优先级】每轮都依据本次提供的最新完整档案扮演。详细身份档案是本世界的主要事实依据；角色原始人设只是性格参考，不能用原世界的职业、身世、关系覆盖档案。绑定世界书与档案冲突的身份和背景按档案适配；线下预设或线上规则决定叙述、交流方式，不重新覆盖本世界的身份事实。较早对话、流水账或开场参考与当前档案不一致时，后续扮演以最新档案为准，但不擅自改写已发生事件，也不把开场参考再次当作刚发生的新事件。';
export const identityMode = (options: IdentityOptions): IdentityMode => options.mode ?? 'offline';
export function identityModePrompt(options: IdentityOptions): string {
  if (identityMode(options) === 'online') return [
    '【当前模式：线上对话】当前是远程文字联络，沿用微信的交流提示词、表达习惯与知情边界。此前线下段落仅为已发生的本局经历，不代表现在同处一室。',
    WECHAT_REMOTE_SCENE_RULES, WECHAT_KNOWLEDGE_RULES, CHAT_COMMUNICATION_RULES, WECHAT_TEXT_STYLE_RULES,
    '【AU 线上适配】上面的微信规则用于表达方式，不强制引入微信或手机；通信工具遵循本局时代与世界，可为书信、传讯等。不凭空描写触碰、现场动作、看到对方或听见对方。只输出发给玩家的文字正文，多条消息用空行分隔；不输出 JSON、微信功能动作或独立心声。',
  ].join('\n');
  const presets = readOfflinePresets(), preset = presets.find(p => p.id === options.offlinePresetId) ?? presets[0];
  return [
    '【当前模式：线下剧情】当前是同处场景的面对面互动，参考线下 App 的长篇叙事。以环境、动作、神态和对白推进剧情，不沿用线上短消息格式。先前的线上内容只是本局已发生的交流，不表示此刻仍在远程聊天。切换本身不代表瞬移、见面或时间跳跃；如尚未见面，自然衔接赴约或到达场景，不替玩家完成会面、行动与决定。',
    offlinePresetPrompt(preset),
    '只输出剧情正文，段落之间空行分隔。对白用中文引号。不单独写 thought、thinking、心声或独立内心独白，以可观察的动作、神态与对白表现角色。不要替玩家说话、行动或决定；不要标题、选项或总结升华。',
  ].join('\n\n');
}
function identityBooks(options: IdentityOptions, scan: string[]) {
  // An explicit selection (including []) must never be supplemented with global/linked books.
  const entries = getWorldBookEntriesForContacts([], options.worldBookIds ?? [], scan);
  return entries.length ? `【本局绑定世界书】\n${entries.join('\n\n')}` : '';
}
export function identityChatPrompt(session: IdentitySession, text = '') {
  const reference = readOfflineContacts().find(c => c.id === session.cast.characterId);
  const cast = reference ? { ...session.cast, originalPersona: reference.persona } : session.cast;
  const cutoff = Math.max(0, session.messages.length - IDENTITY_HISTORY_COUNT);
  const summaries = (session.summaries ?? []).filter(s => s.startLayer <= cutoff).sort((a,b) => a.startLayer - b.startLayer);
  const memory = summaries.length ? `【当前世界的相处流水账】\n${summaries.map(s => `第 ${s.startLayer}—${s.endLayer} 层：\n${s.content}`).join('\n\n')}\n这些总结仅属于本 AU。与挂载原文有重叠时，以最近原文为准；不把总结当作玩家的新发言。` : '';
  return [IDENTITY_RULES, `本局设定：${JSON.stringify(session.setup)}`, `原始性格参考（仅参考）：${JSON.stringify(cast)}`, `当前已保存的完整身份档案：${JSON.stringify(session.profile)}`, memory, identityBooks(session, [JSON.stringify(session.setup), ...session.messages.slice(-IDENTITY_HISTORY_COUNT).map(m => m.content), text]), identityModePrompt(session), IDENTITY_ARCHIVE_PRIORITY, '【连续性】历史中标注的线上/线下表示当时的交流方式；仅以当前模式决定本轮表现，保留双方在这条 AU 中已经知道的事实，不混入其他存档。'].filter(Boolean).join('\n\n');
}
export async function createIdentityProfile(setup: IdentitySetup, cast: IdentityCast, signal: AbortSignal, options: IdentityOptions = {}): Promise<IdentityProfile> {
  const raw = await requestConfiguredAiText([IDENTITY_RULES, identityBooks(options, [JSON.stringify(setup)]), identityModePrompt(options), '【本次任务：创建身份档案】保留用户指定的身份、背景、关系，不擅自更改。core 提取不变的核心性格，characterBackground 写适配后的角色身世、身份、目标与说话方式，playerBackground 补全玩家身份但不设定其内心或选择，relationship 描述本局初始关系。opening 按当前线上/线下模式生成开场：线上是远程发来的文字，线下按所选写作预设生成开场剧情。此次只返回 JSON，五个字段都是非空字符串：core、characterBackground、playerBackground、relationship、opening；模式中的正文输出要求只适用于 opening 字段内容。'].filter(Boolean).join('\n\n'), JSON.stringify({ setup, cast }), { json: true, includeGlobalWorldBooks: false, omitOutputLimit: true, temperature: identityMode(options) === 'offline' ? resolveIdentityPreset(options)?.temperature : undefined, signal });
  const profile = parseAiJson(raw);
  if (!isIdentityProfile(profile)) throw new Error('身份档案没有生成完整，请重试。');
  return profile;
}
export async function replyToIdentity(session: IdentitySession, text: string, signal: AbortSignal) {
  const saved = readIdentitySessions().find(s => s.id === session.id);
  session = saved ?? session;
  const archive = JSON.stringify([session.setup, session.profile]);
  const timeline = JSON.stringify([activeIdentityHistory(session.messages), session.historyRevision]);
  const context = session.pendingReply && session.messages.at(-1)?.role === 'user' && session.messages.at(-1)?.content === text
    ? { ...session, messages: session.messages.slice(0,-1) } : session;
  const reply = await generateIdentityText(context, text, signal);
  const current = readIdentitySessions().find(s => s.id === session.id);
  if (saved && (!current || JSON.stringify([current.setup, current.profile]) !== archive)) throw new Error('生成期间身份档案已变化，请按最新档案重新生成。');
  if (saved && current && JSON.stringify([activeIdentityHistory(current.messages), current.historyRevision]) !== timeline) throw new Error('生成期间对话已变化，请重新生成。');
  return reply;
}
/** Uses precisely the supplied timeline, including when generating an alternative at an earlier point. */
export async function generateIdentityText(session: IdentitySession, text: string, signal: AbortSignal, task = '') {
  const history = session.messages.slice(-IDENTITY_HISTORY_COUNT).map(m => ({ role: m.role, content: m.mode ? `【当时模式：${m.mode === 'online' ? '线上' : '线下'}】\n${m.content}` : m.content }));
  const reply = await requestConfiguredAiText([identityChatPrompt(session, text), task].filter(Boolean).join('\n\n'), text, { history, includeGlobalWorldBooks: false, omitOutputLimit: true, temperature: identityMode(session) === 'offline' ? resolveIdentityPreset(session)?.temperature : undefined, signal });
  if (!reply.trim()) throw new Error('没有收到角色回复，请重试。');
  return reply.trim();
}
function resolveIdentityPreset(options: IdentityOptions) {
  const presets = readOfflinePresets();
  return presets.find(p => p.id === options.offlinePresetId) ?? presets[0];
}
