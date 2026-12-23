import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Plus, Send, Sparkles, Trash2, FileText, BookOpenText } from 'lucide-react';
import { AppHeader } from '../components/AppHeader';
import { readBirthdayCharacters } from '../utils/birthday';
import { readAnthologyUser } from '../utils/anthologyUser';
import { activePersonaRecordSpace } from '../utils/dbStorage';
import { createIdentityProfile, deleteIdentitySession, IDENTITY_CHANGE, IDENTITY_PAGE_SIZE, identityMode, readIdentitySessions, replyToIdentity, saveIdentityDraft, saveIdentitySession, type IdentitySession, type IdentitySetup, type IdentityMode, type IdentityOptions } from '../utils/identitySimulator';
import { identitySummaryRunning, nextIdentitySummaryRange, summarizeIdentityWorld } from '../utils/identitySummary';
import { readOfflinePresets, type OfflinePreset } from '../utils/offlineData';
import { getAutomaticWorldBookIdsForContacts, readWorldBookOptions } from '../utils/worldBookPrompt';
import './identitySimulator.css';
import { createIdentityPreview, IDENTITY_PREVIEW_REPLIES, IDENTITY_PREVIEW_ONLINE_REPLIES } from '../utils/identitySimulatorPreview';

const presets: Array<{ name: string; setup: IdentitySetup }> = [
  { name: '古城烟雨', setup: { title: '古城烟雨', world: '架空古代，江南城池，书院与市井相邻；无现代科技。', playerIdentity: '初到城中的游医', characterIdentity: '隐去家世、暂居书院的先生', relation: '初次相遇，因一场避雨偶然同坐檐下' } },
  { name: '星际来客', setup: { title: '星际来客', world: '遥远未来，边境空间站，各个星球的旅客在此中转。', playerIdentity: '独立飞船的领航员', characterIdentity: '空间站的维修工程师', relation: '认识不久，因为飞船故障开始合作' } },
  { name: '校园重逢', setup: { title: '校园重逢', world: '现代大学校园，新学期的社团招新日。', playerIdentity: '刚转入的新同学', characterIdentity: '同一社团的学生', relation: '曾经的邻居，多年未见，尚不熟悉彼此的近况' } },
];
const empty: IdentitySetup = { title: '', world: '', playerIdentity: '', characterIdentity: '', relation: '' };
function ModeControls({ mode, presetId, presets, disabled, onChange }: { mode: IdentityMode; presetId?: string; presets: OfflinePreset[]; disabled: boolean; onChange: (patch: IdentityOptions) => void }) {
  const preset = presets.find(p => p.id === presetId) ?? presets[0];
  return <div className="identity-mode-controls"><div className="identity-mode-buttons" role="group" aria-label="互动模式">
    <button type="button" aria-pressed={mode === 'online'} disabled={disabled} onClick={() => onChange({ mode: 'online' })}>线上对话</button>
    <button type="button" aria-pressed={mode === 'offline'} disabled={disabled} onClick={() => onChange({ mode: 'offline' })}>线下剧情</button>
  </div>{mode === 'offline' ? <label className="identity-preset-picker">线下预设<select aria-label="线下写作预设" disabled={disabled} value={preset?.id ?? ''} onChange={e => onChange({ offlinePresetId: e.target.value })}>{presets.map(p => <option key={p.id} value={p.id}>{p.name} · 约 {p.targetWords} 字</option>)}</select><small>沿用线下 App 的文风、篇幅和已启用条目，可随时切换。</small></label> : <p className="identity-mode-description">沿用微信的交流规则，按这个世界的通信方式远程聊天。</p>}</div>;
}
export function IdentitySimulatorApp({ onBack }: { onBack: () => void }) {
  const [sessions, setSessions] = useState(readIdentitySessions);
  const [view, setView] = useState<'list' | 'create' | 'chat'>('list');
  const [session, setSession] = useState<IdentitySession | null>(null);
  const [preview, setPreview] = useState(false);
  const [writingPresets] = useState(readOfflinePresets);
  const [creationOptions, setCreationOptions] = useState<IdentityOptions>(() => ({ mode: 'offline', offlinePresetId: writingPresets[0]?.id, worldBookIds: getAutomaticWorldBookIdsForContacts([]) }));
  const [setup, setSetup] = useState(empty), [characterId, setCharacterId] = useState('');
  const [draft, setDraft] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [profileOpen, setProfileOpen] = useState(false), [deleting, setDeleting] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false), [visibleCount, setVisibleCount] = useState(IDENTITY_PAGE_SIZE);
  const [, setSummaryTick] = useState(0);
  const controller = useRef<AbortController | null>(null), bottom = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null), historyAnchor = useRef<{ height: number; top: number } | null>(null);
  const space = useRef(activePersonaRecordSpace());
  const characters = readBirthdayCharacters();
  const books = readWorldBookOptions();
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    const refreshWorld = () => {
      const all = readIdentitySessions(); setSessions(all); setSummaryTick(v => v + 1);
      setSession(current => current ? all.find(s => s.id === current.id) ?? current : current);
    };
    window.addEventListener(IDENTITY_CHANGE, refreshWorld);
    return () => window.removeEventListener(IDENTITY_CHANGE, refreshWorld);
  }, []);
  useEffect(() => { if (!summaryOpen) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); else if (scroll.current) scroll.current.scrollTop = 0; }, [session?.id, session?.messages.length, busy, summaryOpen]);
  useLayoutEffect(() => {
    if (scroll.current && historyAnchor.current) {
      scroll.current.scrollTop = historyAnchor.current.top + scroll.current.scrollHeight - historyAnchor.current.height;
      historyAnchor.current = null;
    }
  }, [visibleCount]);
  useEffect(() => {
    if (view === 'chat' && !preview && session && nextIdentitySummaryRange(session)) void summarizeIdentityWorld(session.id, space.current).catch(() => {});
  }, [view, preview, session?.id, session?.messages.length]);
  const refresh = () => setSessions(readIdentitySessions());
  const back = async () => {
    if (summaryOpen) { setSummaryOpen(false); return; }
    controller.current?.abort(); controller.current = null; setBusy(false); setError('');
    if (view === 'chat' && session && !preview) {
      try { await saveIdentityDraft(session.id, draft, space.current, session.messages.length); }
      catch { setError('草稿没有保存，请重试退出。'); return; }
    }
    setPreview(false); setVisibleCount(IDENTITY_PAGE_SIZE); historyAnchor.current = null;
    if (view === 'list') onBack(); else { setView('list'); setSession(null); refresh(); }
  };
  const openWorld = (item: IdentitySession) => { historyAnchor.current = null; setVisibleCount(IDENTITY_PAGE_SIZE); setSession(item); setPreview(false); setView('chat'); setSummaryOpen(false); setProfileOpen(false); setDraft(item.draft ?? ''); setError(''); };
  const openPreview = () => { openWorld(createIdentityPreview()); setPreview(true); };
  const loadHistory = () => {
    if (scroll.current) historyAnchor.current = { height: scroll.current.scrollHeight, top: scroll.current.scrollTop };
    setVisibleCount(count => count + IDENTITY_PAGE_SIZE);
  };
  const editDraft = (text: string) => {
    setDraft(text);
    if (session && !preview) void saveIdentityDraft(session.id, text, space.current, session.messages.length).catch(() => setError('草稿暂时没有保存，请重试。'));
  };
  const changeSettings = async (patch: IdentityOptions) => {
    if (!session || busy || controller.current) return;
    const next = { ...session, ...patch, draft };
    if (preview) { setSession(next); return; }
    setBusy(true); setError('');
    try { await saveIdentitySession(next, space.current); setSession(readIdentitySessions().find(s => s.id === next.id) ?? next); refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : '设置没有保存，请重试。'); }
    finally { setBusy(false); }
  };
  const start = async () => {
    if (controller.current) return;
    const character = characters.find(c => c.id === characterId);
    if (!character || Object.values(setup).some(s => !s.trim())) { setError('请选择角色，并填写完整的世界、双方身份与初始关系。'); return; }
    const active = new AbortController(); controller.current = active; setBusy(true); setError('');
    try {
      const user = readAnthologyUser();
      const cast = { characterId: character.id, characterName: character.name, originalPersona: character.persona, playerName: user.name, playerPersonality: user.personality };
      const normalized = Object.fromEntries(Object.entries(setup).map(([k,v]) => [k, v.trim()])) as unknown as IdentitySetup;
      const profile = await createIdentityProfile(normalized, cast, active.signal, creationOptions);
      active.signal.throwIfAborted();
      const next: IdentitySession = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), setup: normalized, cast, profile, ...creationOptions, messages: [{ role: 'assistant', content: profile.opening, mode: identityMode(creationOptions) }] };
      await saveIdentitySession(next, space.current);
      if (active.signal.aborted) return;
      openWorld(readIdentitySessions().find(s => s.id === next.id) ?? next); setProfileOpen(true); refresh();
    } catch (e) { if (!active.signal.aborted) setError(e instanceof Error ? e.message : '创建失败，请重试。'); }
    finally { if (controller.current === active) { controller.current = null; setBusy(false); } }
  };
  const send = async () => {
    const text = draft.trim();
    if (!session || !text || busy || controller.current) return;
    if (preview) {
      const turn = Math.max(0, (session.messages.length - 3) / 2);
      const mode = identityMode(session), replies = mode === 'online' ? IDENTITY_PREVIEW_ONLINE_REPLIES : IDENTITY_PREVIEW_REPLIES;
      setSession({ ...session, messages: [...session.messages, { role: 'user', content: text, mode }, { role: 'assistant', content: replies[turn % replies.length], mode }] });
      setDraft(''); setVisibleCount(IDENTITY_PAGE_SIZE); return;
    }
    const active = new AbortController(); controller.current = active; setBusy(true); setError('');
    try {
      const content = await replyToIdentity(session, text, active.signal);
      active.signal.throwIfAborted();
      const mode = identityMode(session);
      const next: IdentitySession = { ...session, draft: '', messages: [...session.messages, { role: 'user', content: text, mode }, { role: 'assistant', content, mode }] };
      await saveIdentitySession(next, space.current);
      if (active.signal.aborted) return;
      setSession(readIdentitySessions().find(s => s.id === next.id) ?? next); setDraft(''); setVisibleCount(IDENTITY_PAGE_SIZE); refresh();
    } catch (e) { if (!active.signal.aborted) setError(e instanceof Error ? e.message : '回复失败，请重试。'); }
    finally { if (controller.current === active) { controller.current = null; setBusy(false); } }
  };
  return <div className="identity-app">
    <AppHeader title={view === 'chat' ? session?.setup.title ?? '身份模拟器' : '身份模拟器'} subtitle={view === 'chat' ? `${session?.cast.characterName} · ${summaryOpen ? '相处流水账' : '平行世界对话'}` : 'ANOTHER LIFE, STILL YOU'} onBack={() => void back()} rightAction={view === 'chat' ? <button className="identity-summary-entry" aria-label="查看当前世界总结" aria-pressed={summaryOpen} onClick={() => setSummaryOpen(v => !v)}><BookOpenText size={19}/><small>总结</small></button> : view === 'list' ? <button aria-label="创建平行世界" onClick={() => { setSetup(empty); setView('create'); setError(''); }}><Plus size={21}/></button> : undefined}/>
    {view === 'chat' && preview && <div className="identity-preview-banner"><span>效果预览 · 示例角色与固定回复，不消耗 API</span><button onClick={back}>退出预览</button></div>}
    <div className="identity-content" ref={scroll}>
      {view === 'list' && <>
        <div className="identity-intro"><span>THE OTHER SIDE OF US</span><h2>如果，在另一个世界相遇。</h2><p>换一个时代，换一种身份。<br/>仍然是熟悉的 TA，与你聊一段不同的人生。</p><button className="identity-primary" onClick={() => { setSetup(empty); setView('create'); setError(''); }}><Plus size={16}/>新建平行世界</button></div>
        <button className="identity-preview-entry" onClick={openPreview}><span><Sparkles size={17}/>先看看对话效果</span><small>无需填写 API · 古代身份与对话预览 →</small></button>
        <div className="identity-section-title">我的平行世界 <span>{sessions.length.toString().padStart(2,'0')}</span></div>
        {!sessions.length && <p className="identity-empty">这里还没有故事。选一个角色，写下你们的另一种身份吧。</p>}
        {sessions.map(item => <article className="identity-world-card" key={item.id}><button className="identity-world-open" onClick={() => openWorld(item)}><span>{item.cast.characterName} · {new Date(item.createdAt).toLocaleDateString()}</span><h3>{item.setup.title}</h3><p>{item.setup.world}</p><small>{item.setup.playerIdentity} × {item.setup.characterIdentity}</small><small>已保存 · {item.messages.length} 层 · {(item.summaries ?? []).length} 篇流水账</small></button>{deleting === item.id ? <div className="identity-delete"><span>删除这条 AU 及全部对话？</span><button disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await deleteIdentitySession(item.id); refresh(); setDeleting(null); } catch { setError('删除失败，请重试。'); } finally { setBusy(false); } }}>删除</button><button onClick={() => setDeleting(null)}>取消</button></div> : <button className="identity-trash" aria-label={`删除${item.setup.title}`} onClick={() => setDeleting(item.id)}><Trash2 size={15}/></button>}</article>)}
      </>}
      {view === 'create' && <div className="identity-create"><span className="identity-eyebrow">CREATE A PARALLEL WORLD</span><h2>这一次，我们是谁？</h2><p className="identity-hint">填写身份和相遇关系，TA 会保留核心性格，拥有适合这个世界的身世。</p><div className="identity-presets">{presets.map(p => <button key={p.name} disabled={busy} onClick={() => setSetup({ ...p.setup })}>{p.name}</button>)}</div>
        <label>同行角色<select value={characterId} disabled={busy} onChange={e => { setCharacterId(e.target.value); setCreationOptions(previous => ({ ...previous, worldBookIds: getAutomaticWorldBookIdsForContacts(e.target.value ? [e.target.value] : []) })); }}><option value="">选择通讯录中的角色</option>{characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {!characters.length && <p className="identity-hint">先在微信通讯录中添加一位角色，再来创建平行世界。</p>}
        {([['title','这条 AU 的名字','例如：长安旧雨'],['world','世界与时代','时代、地点、社会规则、能力设定……'],['playerIdentity','我的新身份','身份、来历，以及想保留的设定'],['characterIdentity','TA 的新身份','职业、地位或背景；其余由 TA 的性格适配'],['relation','初始关系与相遇场景','陌生人、旧识、对手……此刻在哪里相遇？']] as const).map(([key,label,placeholder]) => <label key={key}>{label}{key === 'title' ? <input value={setup[key]} maxLength={80} placeholder={placeholder} disabled={busy} onChange={e => setSetup({ ...setup, [key]: e.target.value })}/> : <textarea rows={3} value={setup[key]} placeholder={placeholder} disabled={busy} onChange={e => setSetup({ ...setup, [key]: e.target.value })}/>}</label>)}
        <section className="identity-book-picker" aria-label="绑定世界书"><h3>绑定世界书</h3><p>角色绑定与全局世界书默认勾选；可以取消，或选择其他世界书。</p>{books.length ? books.map(book => <label key={book.id}><input type="checkbox" checked={(creationOptions.worldBookIds ?? []).includes(book.id)} disabled={busy} onChange={e => { const checked = e.target.checked; setCreationOptions(previous => ({ ...previous, worldBookIds: checked ? [...new Set([...(previous.worldBookIds ?? []), book.id])] : (previous.worldBookIds ?? []).filter(id => id !== book.id) })); }}/><span>{book.name}{book.isGlobal && <small>全局</small>}</span></label>) : <p>还没有世界书，可以先创建这个世界。</p>}</section>
        <ModeControls mode={identityMode(creationOptions)} presetId={creationOptions.offlinePresetId} presets={writingPresets} disabled={busy} onChange={patch => setCreationOptions(previous => ({ ...previous, ...patch }))}/>
        <button className="identity-primary" disabled={busy || !characters.length} onClick={() => void start()}><Sparkles size={16}/>{busy ? '正在适配身份与开场…' : '生成身份，开始对话'}</button><p className="identity-hint">使用设置中保存的 API。每条 AU 独立保存，随时回来继续。</p>
      </div>}
      {view === 'chat' && session && summaryOpen && <section className="identity-summary-panel" aria-label="当前世界流水账">
        <span className="identity-eyebrow">MEMORIES OF THIS WORLD</span><h2>把一起走过的日子，留下来。</h2>
        <p className="identity-hint">当前共 {session.messages.length} 层，每 100 层自动整理一篇。玩家消息和角色回复各算一层，只记录这个世界发生的事。</p>
        {identitySummaryRunning(session.id, space.current) && <p className="identity-summary-status" role="status">正在整理流水账，退出页面也会继续保存…</p>}
        {session.summaryError && <div className="identity-summary-failure"><p role="alert">{session.summaryError}</p><button disabled={identitySummaryRunning(session.id, space.current)} onClick={() => void summarizeIdentityWorld(session.id, space.current).catch(() => {})}>重试整理</button></div>}
        {!(session.summaries ?? []).length && <p className="identity-empty">{preview ? '正式游玩满 100 层后，会在这里留下第一篇流水账。' : session.messages.length < 100 ? `再积累 ${100 - session.messages.length} 层，就可以整理第一篇流水账。` : '这段经历正在等待整理。原始对话已自动保存。'}</p>}
        {(session.summaries ?? []).map(entry => <article className="identity-summary-card" key={entry.id}><header><strong>第 {entry.startLayer}—{entry.endLayer} 层</strong><time>{new Date(entry.createdAt).toLocaleDateString()}</time></header><p>{entry.content}</p></article>)}
        <button className="identity-primary" onClick={() => setSummaryOpen(false)}>回到这个世界</button>
      </section>}
      {view === 'chat' && session && !summaryOpen && <>
        <button className="identity-profile-toggle" aria-label="查看身份档案" onClick={() => setProfileOpen(v => !v)}><FileText size={15}/>身份档案</button>
        <ModeControls mode={identityMode(session)} presetId={session.offlinePresetId} presets={writingPresets} disabled={busy} onChange={patch => void changeSettings(patch)}/>
        {profileOpen && <section className="identity-profile"><span className="identity-eyebrow">IDENTITY ARCHIVE</span><h2>{session.setup.title}</h2>{[['世界', session.setup.world],['不变的 TA',session.profile.core],[`${session.cast.characterName}的新身份`,session.profile.characterBackground],['我的新身份',session.profile.playerBackground],['这一次的关系',session.profile.relationship]].map(([label,text]) => <div key={label}><h3>{label}</h3><p>{text}</p></div>)}<button onClick={() => setProfileOpen(false)}>收起档案，继续对话</button></section>}
        <p className="identity-chat-note">此处的相遇与经历，只属于这条平行世界。</p>
        {visibleCount < session.messages.length && <button className="identity-load-history" onClick={loadHistory}>向上加载更早的 {Math.min(IDENTITY_PAGE_SIZE, session.messages.length - visibleCount)} 条消息</button>}
        <p className="identity-layer-count">第 {Math.max(1, session.messages.length - visibleCount + 1)}—{session.messages.length} 层 · 共 {session.messages.length} 层</p>
        {session.messages.slice(-visibleCount).map((m,i) => <div key={Math.max(0, session.messages.length - visibleCount) + i} className={`identity-message is-${m.role} is-${m.mode ?? 'offline'}`}><small>{m.role === 'user' ? session.cast.playerName : session.cast.characterName} · {(m.mode ?? 'offline') === 'online' ? '线上' : '线下'}</small><div>{m.content}</div></div>)}
        {busy && <p className="identity-hint">{session.cast.characterName} 正在回应…</p>}<div ref={bottom}/>
      </>}
    </div>
    {error && <p role="alert" className="identity-error">{error}</p>}
    {busy && <button className="identity-cancel" onClick={() => { controller.current?.abort(); controller.current = null; setBusy(false); }}>停止生成</button>}
    {view === 'chat' && !summaryOpen && <form className="identity-composer" onSubmit={e => { e.preventDefault(); void send(); }}><button type="button" className="identity-quick-mode" disabled={busy} aria-label={session && identityMode(session) === 'online' ? '切换到线下剧情' : '切换到线上对话'} onClick={() => session && void changeSettings({ mode: identityMode(session) === 'online' ? 'offline' : 'online' })}>{session && identityMode(session) === 'online' ? '线上' : '线下'}</button><textarea aria-label="对角色说的话或行动" placeholder={session && identityMode(session) === 'online' ? '发送一条远程消息…' : '说些什么，或写下你的动作…'} rows={2} disabled={busy} value={draft} onChange={e => editDraft(e.target.value)}/><button type="submit" aria-label="发送" disabled={busy || !draft.trim()}><Send size={19}/></button></form>}
  </div>;
}
