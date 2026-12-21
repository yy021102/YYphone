import { readStorageString } from './localStorage';
import { findOrCreateDirectChat } from './coupleSpaceData';
import type { ChristmasGift, ChristmasWish } from './christmas';

export const CHRISTMAS_CONTEXT_CHANGE = 'yyphone:christmas-context-change';
export const CHRISTMAS_CHATS_KEY = 'yyphone:wechat-chats';
type Row = Record<string, unknown>;
const record = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
function chats(): Row[] {
  let value: unknown;
  try { value = JSON.parse(readStorageString(CHRISTMAS_CHATS_KEY) ?? '[]'); }
  catch { throw new Error('聊天记录格式异常，圣诞内容未写入。'); }
  if (!Array.isArray(value) || !value.every(c => record(c) && Array.isArray(c.messages) && c.messages.every(record))) throw new Error('聊天记录格式异常，圣诞内容未写入。');
  return value;
}

/** Return a proposed chat update; the caller commits gift and note in one transaction. */
export function christmasContextUpdate(year: number, wish: ChristmasWish, gift: ChristmasGift): Record<string, unknown> {
  const all = chats();
  const chat = findOrCreateDirectChat(all, wish.characterId);
  const now = new Date().toISOString();
  const content = `以下是${year}年你为玩家准备的圣诞礼物及来信，保留角色自己的表达与视角。玩家的愿望不等于已经实现；页面里的回想、设想和邀请也不等于新发生的共同经历。\n\n${JSON.stringify({ wish: wish.text, gift }, null, 2)}`;
  chat.messages.push({ id: `christmas-note:${crypto.randomUUID()}`, senderId: 'narrator', kind: 'context-note', source: 'christmas-gift', title: '圣诞', text: content, aiContext: content, content, createdAt: now });
  chat.updatedAt = now;
  return { [CHRISTMAS_CHATS_KEY]: all };
}

/** A full Christmas reset removes its notes from current and stored chat timelines only. */
export function removeChristmasContextUpdate(): Record<string, unknown> {
  let changed = false;
  const strip = (messages: unknown[]) => messages.filter(m => {
    if (record(m) && m.kind === 'context-note' && m.source === 'christmas-gift') { changed = true; return false; }
    return true;
  });
  const all = chats().map(chat => ({ ...chat, messages: strip(chat.messages as unknown[]),
    ...(Array.isArray(chat.archives) ? { archives: chat.archives.map(slot => record(slot) && Array.isArray(slot.messages) ? { ...slot, messages: strip(slot.messages) } : slot) } : {}),
  }));
  return changed ? { [CHRISTMAS_CHATS_KEY]: all } : {};
}
