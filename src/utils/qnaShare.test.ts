import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { buildQnaShareContext, buildShareText, type QnaRecord } from './qnaGame';
import { buildPrompt, toMessageContent } from './buildPrompt';

const values = new Map<string, string>();
Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: {
  getItem: (k: string) => values.get(k) ?? null, setItem: (k: string,v: string) => values.set(k,v), removeItem: (k: string) => values.delete(k), clear: () => values.clear(), key: (i: number) => [...values.keys()][i] ?? null, get length() { return values.size; },
} } });
const record: QnaRecord = { id: 'r', bankId: 'bank', bankTitle: '问卷', bankCategory: '日常', emoji: '', createdAt: '2026-12-22T10:00:00Z', updatedAt: '2026-12-22T10:00:00Z', userName: '同名', questions: [{ id: 'q', text: '最喜欢什么？', type: 'text', options: [] }], userAnswers: { q: 'USER_ANSWER' }, people: [{ id: 'a', name: '同名' }, { id: 'c', name: '另一位' }], results: { a: { status: 'done', answers: { q: 'SELF_ANSWER' } }, c: { status: 'done', answers: { q: 'OTHER_ANSWER' } } } };
beforeEach(async () => { await clearDbStorage(); writeStoredValue('pocketos:wechat-contacts', [{ id: 'a', name: '同名', persona: '克制', worldBooks: [] }]); });

test('questionnaire authorship is recipient-specific even when player and character names match', () => {
  const context = buildQnaShareContext(record, 'a');
  const material = JSON.parse(context.split('\n').at(-1)!);
  assert.deepEqual(material.respondents.map((r: any) => [r.identity, r.answers.q]), [['玩家填写', 'USER_ANSWER'], ['你本人填写', 'SELF_ANSWER'], ['其他参与者填写', 'OTHER_ANSWER']]);
  assert.match(context, /不是玩家替你编写/);
  const nonParticipant = buildQnaShareContext(record, 'b');
  assert.match(nonParticipant, /没有你的实际作答/);
  assert(!JSON.parse(nonParticipant.split('\n').at(-1)!).respondents.some((r: any) => r.identity === '你本人填写'));
});

test('share authorship reaches both latest input and historical card context intact', () => {
  const card = { id: 'share', senderId: 'user', kind: 'link' as const, source: '微信游戏 · 相性问答', title: '问卷结果', text: buildShareText(record), content: buildShareText(record), aiContext: buildQnaShareContext(record, 'a'), createdAt: record.createdAt };
  const chat = { id: 'chat', type: 'direct', participantIds: ['a'], avatars: {}, noteName: '', context: '', messages: [card], updatedAt: record.updatedAt };
  writeStoredValue('yyphone:wechat-chats', [chat]);
  assert.equal(buildPrompt({ chatId: 'chat', timeAwarenessEnabled: false }).at(-1)?.content, card.aiContext);
  writeStoredValue('yyphone:wechat-chats', [{ ...chat, messages: [card, { id: 'later', senderId: 'user', text: '你觉得呢', createdAt: record.updatedAt }] }]);
  assert(buildPrompt({ chatId: 'chat', timeAwarenessEnabled: false }).some(m => m.content.includes(card.aiContext)));
  assert.match(toMessageContent({ ...card, aiContext: undefined }), /玩家只是转发结果/);
});
