import './winterGifts.css';

/** Mounted only on the unlocked desktop. Decorative flakes never intercept touches. */
export function HomeSnowfall() {
  return <div className="winter-home-snow" aria-hidden="true">{Array.from({ length: 26 }, (_, i) =>
    <span key={i} className={i % 4 === 0 ? 'is-crystal' : ''} style={{ left: `${(i * 37 + 7) % 100}%`, animationDelay: `${-i * 1.3}s`, animationDuration: `${12 + i % 9}s`, fontSize: `${8 + i % 4 * 3}px`, opacity: .35 + i % 4 * .12 }}>{i % 4 === 0 ? '❄' : '•'}</span>
  )}</div>;
}
