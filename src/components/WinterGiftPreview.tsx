import { LittlePSnowman } from './ChristmasSnowArt';
import './winterGifts.css';

export function WinterGiftPreview() {
  return <div className="winter-gift-preview" aria-label="雪人小P与桌面飘雪礼物预览"><span className="winter-gift-stamp">A LITTLE WINTER MAGIC</span><div className="winter-gift-flakes" aria-hidden="true">❄<i>✧</i><b>❄</b><em>·</em></div><div className="winter-gift-snowman"><LittlePSnowman/></div><div className="winter-gift-copy"><strong>把冬天<br/>装进口袋</strong><span>雪人小 P ＋ 桌面飘雪</span></div><div className="winter-gift-hill"/></div>;
}
