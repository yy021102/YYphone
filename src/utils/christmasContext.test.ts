import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { clearDbStorage } from './dbStorage';
import { readStorageString, writeStoredValue } from './localStorage';
import { CHRISTMAS_KEY, prepareChristmasGift, readChristmasYears, resetChristmasContent, updateChristmasYear } from './christmas';
import { CABIN_DEMO } from './christmasCabin';
import { buildPrompt } from './buildPrompt';
import { readDirectMessages } from './journalData';
import { claimWinterGifts, readWinterGifts } from './christmasDecorations';

const values = new Map<string, string>();
let failKey = '';
Object.defineProperty(globalThis, 'window', { configurable: true, value: { setTimeout, clearTimeout, dispatchEvent: () => true, localStorage: {
  getItem: (k: string) => values.get(k) ?? null,
  setItem: (k: string, v: string) => { if (failKey === k) { failKey = ''; throw new Error('QUOTA_TEST'); } values.set(k, v); },
  removeItem: (k: string) => values.delete(k), clear: () => values.clear(), key: (i: number) => [...values.keys()][i] ?? null, get length() { return values.size; },
} } });
const read = (key: string) => JSON.parse(readStorageString(key) || 'null');
const answer = () => Response.json({ choices: [{ message: { content: JSON.stringify({ name: '礼物', description: '为你挑选的灯', blessing: 'ONLY_CHRISTMAS_LETTER\n\n留给你的信。', cabin: CABIN_DEMO }) } }] });
const note = () => read('yyphone:wechat-chats')[0].messages.find((m: any) => m.source === 'christmas-gift');
beforeEach(async () => {
  failKey = ''; await clearDbStorage();
  writeStoredValue('pocketos:wechat-contacts', [{ id: 'a', name: '林渡', persona: '独立、克制', worldBooks: [] }]);
  writeStoredValue('yyphone:api-presets', [{ id: 'api', name: 'test', endpoint: 'https://test.invalid/v1', apiKey: 'test', model: 'test' }]);
  writeStoredValue('yyphone:wechat-chats', [{ id: 'a-chat', type: 'direct', participantIds: ['a'], noteName: '', context: '', avatars: {}, messages: [{ id: 'm', senderId: 'user', text: '想要一盏灯', createdAt: '2026-12-22T10:00:00Z' }], updatedAt: '2026-12-22T10:00:00Z' }, { id: 'b-chat', type: 'direct', participantIds: ['b'], messages: [] }]);
  await updateChristmasYear(2026, { wish: { text: '一盏灯', characterId: 'a' } });
});
afterEach(() => mock.restoreAll());

test('generated gift and one removable context note are saved together; no long-term memory is written', async () => {
  mock.method(globalThis, 'fetch', async () => answer());
  const unrelated = read('yyphone:wechat-chats')[1];
  await Promise.all([prepareChristmasGift(2026, new AbortController().signal), prepareChristmasGift(2026, new AbortController().signal)]);
  const chats = read('yyphone:wechat-chats');
  assert.equal(chats[0].messages.filter((m: any) => m.source === 'christmas-gift').length, 1);
  assert.equal(note().title, '圣诞'); assert.equal(note().senderId, 'narrator'); assert.equal(note().kind, 'context-note');
  assert(note().aiContext.includes(CABIN_DEMO.secret));
  assert.deepEqual(chats[1], unrelated);
  assert(!readDirectMessages('a').some(m => m.id === note().id));
  assert.equal(readStorageString('yyphone:memory-items'), null);
  assert.equal(readStorageString('yyphone:memory-journal'), null);
  assert(JSON.stringify(buildPrompt({ chatId: 'a-chat', timeAwarenessEnabled: false })).includes('ONLY_CHRISTMAS_LETTER'));
  const id = note().id;
  chats[0].messages = chats[0].messages.filter((m: any) => m.id !== id);
  writeStoredValue('yyphone:wechat-chats', chats);
  assert(!JSON.stringify(buildPrompt({ chatId: 'a-chat', timeAwarenessEnabled: false })).includes('ONLY_CHRISTMAS_LETTER'));
  await prepareChristmasGift(2026, new AbortController().signal);
  assert(!note(), 'reopening a saved gift must not resurrect a deleted context note');
  assert(readChristmasYears()[2026].gift);
});

test('reset removes every Christmas year and its notes from live and archived chats, preserving other data and decorations', async () => {
  mock.method(globalThis, 'fetch', async () => answer());
  await prepareChristmasGift(2026, new AbortController().signal);
  await updateChristmasYear(2025, { wish: { text: '旧愿望', characterId: 'a' } });
  await claimWinterGifts(); const decorations = readWinterGifts();
  const chats = read('yyphone:wechat-chats');
  const other = { id: 'other', kind: 'context-note', source: 'character-perspective', text: 'KEEP_ME' };
  chats[0].messages.push(other);
  chats[0].archives = [{ id: 'old', messages: [note(), other] }];
  writeStoredValue('yyphone:wechat-chats', chats);
  await resetChristmasContent();
  assert.deepEqual(readChristmasYears(), {});
  const after = read('yyphone:wechat-chats');
  assert(!JSON.stringify(after).includes('ONLY_CHRISTMAS_LETTER'));
  assert.deepEqual(after[0].messages, [chats[0].messages[0], other]);
  assert.deepEqual(after[0].archives[0].messages, [other]);
  assert.deepEqual(after[1], chats[1]);
  assert.deepEqual(readWinterGifts(), decorations);
});

test('reset invalidates an in-flight gift even if the same wish is written again', async () => {
  mock.method(globalThis, 'fetch', async () => {
    await resetChristmasContent();
    await updateChristmasYear(2026, { wish: { text: '一盏灯', characterId: 'a' } });
    return answer();
  });
  await assert.rejects(prepareChristmasGift(2026, new AbortController().signal), /变化/);
  assert(!readChristmasYears()[2026].gift); assert(!note());
});

test('failed chat write rolls back the gift too, and retry leaves exactly one note', async () => {
  mock.method(globalThis, 'fetch', async () => answer());
  const before = readStorageString(CHRISTMAS_KEY), chats = readStorageString('yyphone:wechat-chats');
  failKey = 'yyphone:wechat-chats';
  await assert.rejects(prepareChristmasGift(2026, new AbortController().signal), /QUOTA_TEST/);
  assert.equal(readStorageString(CHRISTMAS_KEY), before);
  assert.equal(readStorageString('yyphone:wechat-chats'), chats);
  await prepareChristmasGift(2026, new AbortController().signal);
  assert.equal(read('yyphone:wechat-chats')[0].messages.filter((m: any) => m.source === 'christmas-gift').length, 1);
});
