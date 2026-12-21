import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Flame, Gift, LampDesk, Mail, Moon, Snowflake, Sparkles, Star, TreePine, X } from 'lucide-react';
import type { CabinContent } from '../utils/christmasCabin';
import './christmasCabin.css';

const spots = [Moon, LampDesk, BookOpen, TreePine, Flame];
const symbols = ['❧', '✧', '❄', '✉'];
const deck = [2, 0, 3, 1, 0, 2, 1, 3];
export function ChristmasCabin({ content, gift, demo = false, onClose }: {
  content: CabinContent; gift: { name: string; description: string; blessing: string; characterName: string }; demo?: boolean; onClose: () => void;
}) {
  const [entered, setEntered] = useState(false), [tab, setTab] = useState('room'), [lit, setLit] = useState(true);
  const [selected, setSelected] = useState<number | null>(null), [visited, setVisited] = useState<number[]>([]), [page, setPage] = useState(0);
  const [flipped, setFlipped] = useState<number[]>([]), [matched, setMatched] = useState<number[]>([]), [found, setFound] = useState<number | null>(null);
  const [wrap, setWrap] = useState(0), [secret, setSecret] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    closeButton.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); close.current(); }
      if (event.key === 'Tab') {
        const controls = Array.from(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled), summary') ?? []);
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('keydown', escape); if (previous instanceof HTMLElement) previous.focus(); };
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const flip = (index: number) => {
    if (flipped.length === 2 || flipped.includes(index) || matched.includes(deck[index])) return;
    const next = [...flipped, index]; setFlipped(next);
    if (next.length === 2) {
      if (deck[next[0]] === deck[next[1]]) { setMatched(v => [...v, deck[index]]); setFound(deck[index]); setFlipped([]); }
      else timer.current = setTimeout(() => { setFlipped([]); timer.current = null; }, 850);
    }
  };
  const scene = <section ref={root} className={`cabin cabin-${content.palette} ${lit ? 'cabin-lit' : ''}`} role="dialog" aria-modal="true" aria-label={demo ? '圣诞小屋示例试玩' : content.title}>
    <header className="cabin-bar"><span>WINTER ATELIER · {demo ? '示例试玩' : '私人赠礼'}</span><button ref={closeButton} type="button" aria-label="关闭互动小屋" onClick={onClose}><X size={19}/></button></header>
    <div className="cabin-body" key={entered ? tab : 'entrance'}>
      {!entered ? <div className="cabin-entrance"><div className="cabin-seal"><TreePine size={54} strokeWidth={1}/><Sparkles size={20}/></div><small>A PLACE PREPARED FOR YOU</small><h1>{content.title}</h1><p>{content.invitation}</p><button className="cabin-primary" onClick={() => setEntered(true)}>推门，走进冬夜 <span>→</span></button><small>{demo ? '虚构内容示例 · 不调用 API，不保存为角色礼物' : `由 ${gift.characterName} 留给你`}</small></div> : <>
        <div className="cabin-heading"><small>{({room:'01 / THE ROOM',book:'02 / LITTLE MOMENTS',game:'03 / FIND & KEEP',gift:'04 / THE PRESENT',letter:'05 / A LETTER'})[tab]}</small><h1>{{room:'雪夜里的小屋',book:'收藏一些小事',game:content.game.title,gift:'留给你的那一份',letter:'最后，想对你说'}[tab]}</h1></div>
        {tab === 'room' && <>
          <div className="cabin-room"><div className="cabin-window"><Snowflake/><i/><i/><i/></div><div className="cabin-moon"/><div className="cabin-tree"><TreePine size={156} strokeWidth={.8}/></div><div className="cabin-floor"/>
            <button className="cabin-hidden-star" aria-label="看看窗边的小星星" onClick={() => setSecret(v => !v)}><Star size={20}/></button>
            {content.objects.map((o,i) => { const Icon = spots[i]; return <button key={i} className={`cabin-spot cabin-spot-${i} ${visited.includes(i) ? 'is-visited' : ''}`} aria-pressed={selected === i} onClick={() => { setSelected(i); setVisited(v => v.includes(i) ? v : [...v,i]); }}><Icon size={23}/><span>{o.name}</span></button>; })}
          </div><div className="cabin-room-tools"><span>已发现 {visited.length} / 5 件小事</span><button aria-pressed={lit} onClick={() => setLit(v => !v)}><Flame size={14}/>{lit ? '调暗灯火' : '点亮灯火'}</button></div>
          {secret && <article className="cabin-paper"><small>YOU FOUND A SECRET</small><p>{content.secret}</p></article>}
          <article className="cabin-paper" aria-live="polite"><small>{selected === null ? 'TOUCH & EXPLORE' : `OBJECT / 0${selected+1}`}</small><h2>{selected === null ? '屋里藏着五件小事' : content.objects[selected].name}</h2><p>{selected === null ? '点一下场景里的物件，读读留给你的批注。窗边还有一颗小星星。' : content.objects[selected].text}</p></article>
        </>}
        {tab === 'book' && <article className="cabin-paper cabin-book"><small>DECEMBER COLLECTION · {page+1} / 4</small><span className="cabin-book-decoration">❧</span><h2>{content.memories[page].title}</h2><p>{content.memories[page].text}</p><blockquote>{content.memories[page].note}</blockquote><div className="cabin-page-controls"><button disabled={page===0} onClick={() => setPage(v=>v-1)}>← 上一页</button><span>{page+1} / 4</span><button disabled={page===3} onClick={() => setPage(v=>v+1)}>下一页 →</button></div></article>}
        {tab === 'game' && <><p className="cabin-intro">{content.game.intro}</p><div className="cabin-game-progress">已找回 {matched.length} / 4 组</div><div className="cabin-cards">{deck.map((pair,i) => { const open = flipped.includes(i) || matched.includes(pair); return <button key={i} disabled={matched.includes(pair)} aria-label={open ? content.game.pairs[pair].label : `翻开第${i+1}张卡片`} aria-pressed={open} className={open ? 'is-open' : ''} onClick={() => flip(i)}><span>{open ? symbols[pair] : '✦'}</span><small>{open ? content.game.pairs[pair].label : 'WINTER'}</small></button>; })}</div><article className="cabin-paper" aria-live="polite"><h2>{matched.length===4 ? '全部找到了' : found === null ? '把冬夜的碎片配成一对' : content.game.pairs[found].label}</h2><p>{matched.length===4 ? content.game.ending : found === null ? '每两张相同的卡片，藏着一段新的话。翻错的卡片会自动合上。' : content.game.pairs[found].text}</p></article>{matched.length > 0 && <details className="cabin-found"><summary>重读已找到的便笺</summary>{matched.map(i => <article key={i}><h3>{content.game.pairs[i].label}</h3><p>{content.game.pairs[i].text}</p></article>)}</details>}</>}
        {tab === 'gift' && <article className="cabin-paper cabin-present"><div className={`cabin-gift-box wrap-${wrap}`}><Gift size={78} strokeWidth={1}/><span>{wrap===0 ? 'FOR YOU' : wrap===1 ? 'ALMOST THERE' : 'WITH CARE'}</span></div>{wrap < 2 ? <><h2>{wrap===0 ? '丝带下面，藏着一份心意' : '还剩最后一层包装'}</h2><p>不用着急，按自己的节奏拆开。</p><button className="cabin-primary" onClick={() => setWrap(v=>v+1)}>{wrap===0 ? '解开丝带' : '打开礼物'}</button></> : <><small>YOUR CHRISTMAS PRESENT</small><h2>{gift.name}</h2><p>{gift.description}</p><button className="cabin-primary" onClick={() => setTab('letter')}>读附在里面的信 →</button></>}</article>}
        {tab === 'letter' && <article className="cabin-paper cabin-letter"><Mail size={27} strokeWidth={1}/><small>JUST BETWEEN US</small><h2>展信，圣诞快乐</h2><p>{gift.blessing}</p><footer>—— {gift.characterName}</footer><div className="cabin-letter-end">✧</div></article>}
      </>}
    </div>
    {entered && <nav className="cabin-nav" aria-label="小屋探索导航">{([{id:'room',name:'小屋',icon:TreePine},{id:'book',name:'手册',icon:BookOpen},{id:'game',name:'寻物',icon:Sparkles},{id:'gift',name:'礼物',icon:Gift},{id:'letter',name:'来信',icon:Mail}]).map(t => <button key={t.id} aria-current={tab===t.id ? 'page' : undefined} onClick={() => setTab(t.id)}><t.icon size={19}/><span>{t.name}</span></button>)}</nav>}
  </section>;
  const canvas = typeof document === 'undefined' ? null : document.querySelector('[data-phone-canvas]');
  return canvas ? createPortal(scene, canvas) : scene;
}
