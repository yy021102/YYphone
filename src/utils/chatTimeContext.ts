interface TimedMessage {
  id: string; senderId: string; createdAt: string; kind?: string; source?: string; hidden?: boolean;
}

export function actualTimedMessages<T extends TimedMessage>(messages: T[]): T[] {
  return messages.filter(m => !m.hidden && !['thought', 'thinking', 'context-note', 'recalled', 'system'].includes(m.kind ?? '') &&
    (m.senderId !== 'narrator' || m.source === 'user-narration'));
}

/** Calendar dates in the conversation's timezone, independent of daylight-saving day length. */
function calendarDay(time: number, timeZone?: string) {
  const date = new Date(time);
  if (!timeZone) return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date);
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / 86400000;
}

/** Locate the return to a conversation, even when several new user messages arrive before one reply.
 * This is about timestamps only: it does not infer what happened during the absence.
 */
export function conversationReturn(messages: TimedMessage[], inputId: string, timeZone?: string) {
  const actual = actualTimedMessages(messages);
  const inputIndex = actual.findIndex(m => m.id === inputId);
  // Re-generating an old, already answered input is not another return to the chat.
  if (inputIndex < 1 || inputIndex !== actual.length - 1) return undefined;
  const isPlayer = (m: TimedMessage) => m.senderId === 'user' || m.source === 'user-narration';
  if (!isPlayer(actual[inputIndex])) return undefined;
  let start = inputIndex;
  while (start > 0 && isPlayer(actual[start - 1])) start--;
  // A silence within an unanswered run also matters (e.g. goodnight, then next morning).
  for (let i = start + 1; i <= inputIndex; i++) {
    const previous = Date.parse(actual[i - 1].createdAt), current = Date.parse(actual[i].createdAt);
    if (!Number.isFinite(previous) || !Number.isFinite(current) || current < previous) continue;
    if (current - previous >= 30 * 60000 || calendarDay(current, timeZone) > calendarDay(previous, timeZone)) start = i;
  }
  if (start === 0) return undefined;
  const previousAt = Date.parse(actual[start - 1].createdAt), returnedAt = Date.parse(actual[start].createdAt);
  if (!Number.isFinite(previousAt) || !Number.isFinite(returnedAt) || previousAt <= 0 || returnedAt < previousAt) return undefined;
  return { previousAt, returnedAt, gapMs: returnedAt - previousAt, calendarDays: calendarDay(returnedAt, timeZone) - calendarDay(previousAt, timeZone) };
}
