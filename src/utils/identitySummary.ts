import { activePersonaRecordSpace } from './dbStorage';
import { requestConfiguredAiText } from './aiApi';
import { journalNarrativeRules } from './journalData';
import { activeIdentityHistory, notifyIdentityChange, readIdentitySessions, updateIdentitySession, type IdentitySession, type IdentitySummary } from './identitySimulator';

export const IDENTITY_SUMMARY_EVERY = 100;
export function nextIdentitySummaryRange(session: IdentitySession) {
  for (let end = IDENTITY_SUMMARY_EVERY; end <= session.messages.length; end += IDENTITY_SUMMARY_EVERY) {
    const start = end - IDENTITY_SUMMARY_EVERY + 1;
    if (!(session.summaries ?? []).some(s => s.startLayer === start && s.endLayer === end)) return { start, end };
  }
  return null;
}
const running = new Map<string, Promise<void>>();
const taskKey = (id: string, space: string) => JSON.stringify([space, id]);
export const identitySummaryRunning = (id: string, space = activePersonaRecordSpace()) => running.has(taskKey(id, space));

/** Continues across app navigation; interrupted page loads resume from the next missing batch. */
export function summarizeIdentityWorld(id: string, space = activePersonaRecordSpace()): Promise<void> {
  const key = taskKey(id, space), existing = running.get(key);
  if (existing) return existing;
  const task = Promise.resolve().then(async () => {
    try {
      while (true) {
        if (space !== activePersonaRecordSpace()) throw new Error('玩家人设已切换，本次总结未保存。');
        const session = readIdentitySessions().find(s => s.id === id);
        if (!session) return;
        const range = nextIdentitySummaryRange(session);
        if (!range) return;
        const batch = session.messages.slice(range.start - 1, range.end), fingerprint = JSON.stringify(activeIdentityHistory(batch));
        const setting = JSON.stringify([session.setup, session.cast, session.profile]);
        const system = [
          `你是平行世界《${session.setup.title}》的记忆整理助手。将下列第 ${range.start}—${range.end} 层记录，整理为一篇仅供这个世界回忆的流水账。`,
          journalNarrativeRules(session.cast.characterName, session.cast.playerName),
          '按事情发生的顺序组织，合并重复讨论，保留具体事件、重要对白的含义、双方立场、关系变化、承诺、已解决的结论和未完事项。区分线上远程消息与线下现场经历，不能将远程谈话记成已经见面。只记录材料确实发生的事，不补写动作、内心、情节或关系。',
          '本局身份档案仅帮助分辨人物，不作为已经发生的经历。不混入现实微信、其他平行世界或线下 App 的记忆。不把原始人设经历编入本段。用第三人称和姓名，语言具体、平实，不抒情、不评价、不总结升华，不逐条抄录聊天。不限制字数，按事实需要写完整，只输出流水账正文。',
        ].join('\n\n');
        const transcript = batch.map((m,i) => `第 ${range.start + i} 层 · ${(m.mode ?? 'offline') === 'online' ? '线上' : '线下'} · ${m.role === 'user' ? session.cast.playerName : session.cast.characterName}：\n${m.content}`).join('\n\n');
        const content = await requestConfiguredAiText(system, `【本局身份档案】\n${JSON.stringify(session.profile)}\n\n【本段原始记录】\n${transcript}`, { includeGlobalWorldBooks: false, omitOutputLimit: true });
        if (!content.trim()) throw new Error('流水账内容为空，请重试。');
        const summary: IdentitySummary = { id: crypto.randomUUID(), startLayer: range.start, endLayer: range.end, content: content.trim(), createdAt: new Date().toISOString() };
        let timelineChanged = false;
        const saved = await updateIdentitySession(id, space, live => {
          if (JSON.stringify(activeIdentityHistory(live.messages.slice(range.start - 1, range.end))) !== fingerprint || JSON.stringify([live.setup, live.cast, live.profile]) !== setting) {
            if (live.historyRevision !== session.historyRevision) { timelineChanged = true; return live; }
            throw new Error('总结期间本段记录已变化，未保存旧总结。');
          }
          const summaries = live.summaries ?? [];
          if (summaries.some(s => s.startLayer === range.start && s.endLayer === range.end)) return live;
          return { ...live, summaries: [...summaries, summary].sort((a,b) => a.startLayer - b.startLayer), summaryError: '' };
        });
        if (!saved) return;
        if (timelineChanged) continue;
      }
    } catch (e) {
      if (space === activePersonaRecordSpace()) await updateIdentitySession(id, space, live => ({ ...live, summaryError: e instanceof Error ? e.message : '流水账整理失败，请重试。' })).catch(() => {});
      throw e;
    }
  }).finally(() => { running.delete(key); notifyIdentityChange(); });
  running.set(key, task); notifyIdentityChange(); return task;
}
