import { readStoredValue } from './localStorage';
import { setStorageItemsAtomically } from './dbStorage';

export const WINTER_GIFTS_KEY = 'yyphone:christmas-decorations';
export const WINTER_GIFTS_CHANGE = 'yyphone:christmas-decorations-change';
export interface WinterGifts { claimed: boolean; snowman: boolean; snowfall: boolean; wallpaper: boolean }
const valid = (v: unknown): v is Omit<WinterGifts, 'wallpaper'> & { wallpaper?: boolean } => !!v && typeof v === 'object' &&
  ['claimed', 'snowman', 'snowfall'].every(k => typeof (v as Record<string, unknown>)[k] === 'boolean') && ((v as Record<string, unknown>).wallpaper === undefined || typeof (v as Record<string, unknown>).wallpaper === 'boolean');
export function readWinterGifts(): WinterGifts {
  const legacy = readStoredValue('yyphone:christmas-reward', false, (v): v is boolean => typeof v === 'boolean');
  const saved = readStoredValue(WINTER_GIFTS_KEY, { claimed: legacy, snowman: legacy, snowfall: legacy, wallpaper: false }, valid);
  return { ...saved, wallpaper: saved.wallpaper ?? false };
}
let writes: Promise<unknown> = Promise.resolve();
function update(patch: Partial<WinterGifts>) {
  const work = async () => {
    await setStorageItemsAtomically({ [WINTER_GIFTS_KEY]: { ...readWinterGifts(), ...patch } });
    window.dispatchEvent(new Event(WINTER_GIFTS_CHANGE));
  };
  const next = writes.then(work, work); writes = next.catch(() => {}); return next;
}
export function claimWinterGifts() {
  if (readWinterGifts().claimed) return Promise.resolve();
  return update({ claimed: true, snowman: true, snowfall: true });
}
export function setWinterGiftEnabled(kind: 'snowman' | 'snowfall' | 'wallpaper', enabled: boolean) {
  if (!readWinterGifts().claimed) return Promise.reject(new Error('请先收下冬日礼物。'));
  return update({ [kind]: enabled });
}
