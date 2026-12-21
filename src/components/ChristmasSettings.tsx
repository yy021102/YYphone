import { useState } from 'react';
import { CHRISTMAS_OPEN, readChristmasEnabled, readChristmasYears, setChristmasEnabled } from '../utils/christmas';
import { ChristmasCabin } from './ChristmasCabin';
import { CABIN_DEMO } from '../utils/christmasCabin';
export function ChristmasSettings() {
  const [demo, setDemo] = useState(false);
  const [enabled, setEnabled] = useState(readChristmasEnabled), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const years = readChristmasYears();
  const open = (phase: 'wish' | 'gifts', preview: boolean, year = new Date().getFullYear()) => window.dispatchEvent(new CustomEvent(CHRISTMAS_OPEN, { detail: { year, phase, preview } }));
  return <details className="birthday-settings"><summary><span className="birthday-settings-icon">❄</span><span className="birthday-settings-title"><strong>圣诞开屏</strong><small>已开放 · 雪夜小屋与角色赠礼</small></span></summary><div className="birthday-settings-content">
    <label className="birthday-setting-row"><span>圣诞节来小屋<small>现在就能寄愿望、拆礼物</small></span><input type="checkbox" aria-label="开启圣诞开屏" checked={enabled} disabled={busy} onChange={async e => { const next = e.target.checked; setBusy(true); try { await setChristmasEnabled(next); setEnabled(next); } catch { setError('设置未保存，请重试。'); } finally { setBusy(false); } }}/></label>
    <div className="birthday-settings-actions"><button type="button" onClick={() => open(years[new Date().getFullYear()]?.wish ? 'gifts' : 'wish', false)}>进入圣诞小屋</button></div>
    <div className="birthday-settings-actions"><button type="button" onClick={() => open('wish', true)}>预览愿望单</button><button type="button" onClick={() => open('gifts', true)}>预览圣诞夜</button></div>
    {Object.keys(years).sort().reverse().map(y => <button type="button" key={y} onClick={() => open(years[y].wish || years[y].gift ? 'gifts' : 'wish', false, Number(y))}>{y} · {years[y].wish || years[y].gift ? '查看圣诞礼物' : '写下我的愿望'}</button>)}
    {error && <p role="alert">{error}</p>}
    <div className="birthday-settings-actions"><button type="button" onClick={() => setDemo(true)}>试玩圣诞互动小屋</button></div>
    {demo && <ChristmasCabin content={CABIN_DEMO} gift={{ name: '一盏可以带走的灯', description: '一盏小小的阅读灯，亮度可以调低，放在床头或书桌都合适。包装盒里留了足够长的线，也放了一张没有写满的卡片。这个示例里，它是冬夜小屋可以带走的一部分；正式礼物会由角色根据你的愿望和相处经历决定。', blessing: `${CABIN_DEMO.invitation}\n\n${CABIN_DEMO.memories.map(m => m.note).join('\n\n')}\n\n今晚可以在这里坐一会儿，也可以随时离开。灯会亮着。圣诞快乐。`, characterName: '示例作者' }} demo onClose={() => setDemo(false)}/>}
  </div></details>;
}
