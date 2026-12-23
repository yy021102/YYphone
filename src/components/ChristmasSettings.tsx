import { useEffect, useState } from 'react';
import { CHRISTMAS_CHANGE, CHRISTMAS_OPEN, readChristmasEnabled, readChristmasYears, resetChristmasContent, setChristmasEnabled } from '../utils/christmas';
import { claimWinterGifts, readWinterGifts, setWinterGiftEnabled, WINTER_GIFTS_CHANGE } from '../utils/christmasDecorations';
import './winterGifts.css';
export function ChristmasSettings() {
  const [years, setYears] = useState(readChristmasYears);
  const [status, setStatus] = useState('');
  useEffect(() => {
    const refresh = () => setYears(readChristmasYears());
    window.addEventListener(CHRISTMAS_CHANGE, refresh);
    return () => window.removeEventListener(CHRISTMAS_CHANGE, refresh);
  }, []);
  const [decorations, setDecorations] = useState(readWinterGifts);
  useEffect(() => {
    const refresh = () => setDecorations(readWinterGifts());
    window.addEventListener(WINTER_GIFTS_CHANGE, refresh);
    return () => window.removeEventListener(WINTER_GIFTS_CHANGE, refresh);
  }, []);
  const changeDecoration = async (kind: 'snowman' | 'snowfall' | 'wallpaper', enabled: boolean) => {
    setBusy(true); setError('');
    setDecorations(previous => ({ ...previous, [kind]: enabled }));
    try { await setWinterGiftEnabled(kind, enabled); }
    catch (e) { setDecorations(readWinterGifts()); setError(e instanceof Error ? e.message : '设置未保存，请重试。'); }
    finally { setBusy(false); }
  };
  const [enabled, setEnabled] = useState(readChristmasEnabled), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const open = (phase: 'wish' | 'gifts', preview: boolean, year = new Date().getFullYear()) => window.dispatchEvent(new CustomEvent(CHRISTMAS_OPEN, { detail: { year, phase, preview } }));
  return <details className="birthday-settings"><summary><span className="birthday-settings-icon">❄</span><span className="birthday-settings-title"><strong>圣诞开屏</strong><small>12 月 24 日起 · 雪夜小屋与角色赠礼</small></span></summary><div className="birthday-settings-content">
    <label className="birthday-setting-row"><span>圣诞节来小屋<small>24 日起首次打开时出现，成功生成角色礼物后不再自动弹出</small></span><input type="checkbox" aria-label="开启圣诞开屏" checked={enabled} disabled={busy} onChange={async e => { const next = e.target.checked; setBusy(true); try { await setChristmasEnabled(next); setEnabled(next); } catch { setError('设置未保存，请重试。'); } finally { setBusy(false); } }}/></label>
    <div className="birthday-settings-actions"><button type="button" disabled={busy} onClick={() => open(years[new Date().getFullYear()]?.wish ? 'gifts' : 'wish', false)}>进入圣诞小屋</button></div>
    {error && <p role="alert">{error}</p>}
    <div className="winter-gift-controls">{decorations.claimed ? <>
      <label><span>雪人小 P<small>为主页的小 P 换上冬日新衣</small></span><input type="checkbox" aria-label="启用雪人小P" checked={decorations.snowman} disabled={busy} onChange={e => void changeDecoration('snowman', e.target.checked)}/></label>
      <label><span>桌面飘雪<small>仅主页面显示，不遮挡点击</small></span><input type="checkbox" aria-label="启用桌面飘雪" checked={decorations.snowfall} disabled={busy} onChange={e => void changeDecoration('snowfall', e.target.checked)}/></label>
      <label><span>圣诞小屋壁纸<small>勾选覆盖桌面壁纸，取消恢复原壁纸</small></span><input type="checkbox" aria-label="启用圣诞小屋壁纸" checked={decorations.wallpaper} disabled={busy} onChange={e => void changeDecoration('wallpaper', e.target.checked)}/></label>
    </> : <button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await claimWinterGifts(); } catch { setError('礼物未收好，请重试。'); } finally { setBusy(false); } }}>收下冬日礼物与圣诞壁纸</button>}</div>
    <div className="christmas-reset"><button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(''); setStatus(''); try { await resetChristmasContent(); setStatus('圣诞内容已重置，可以重新写愿望。'); } catch (e) { setError(e instanceof Error ? e.message : '重置失败，请重试。'); } finally { setBusy(false); } }}>重置圣诞内容</button><small>清除当前人设的圣诞愿望、礼物和聊天里的圣诞同步提示，保留雪人小 P 与飘雪设置。</small></div>
    {status && <p role="status">{status}</p>}
  </div></details>;
}
