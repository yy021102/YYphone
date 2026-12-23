import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { clearDbStorage } from './dbStorage';
import { writeStoredValue } from './localStorage';
import { isPersonaRecordKey } from './personaStorage';
import { WINTER_GIFTS_CHANGE, WINTER_GIFTS_KEY, claimWinterGifts, readWinterGifts, setWinterGiftEnabled } from './christmasDecorations';

const values = new Map<string, string>();
let changes = 0;
Object.defineProperty(globalThis, 'window', { configurable: true, value: {
  dispatchEvent: (event: Event) => { if (event.type === WINTER_GIFTS_CHANGE) changes++; return true; },
  localStorage: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k,v), removeItem: (k: string) => values.delete(k), clear: () => values.clear(), key: (i: number) => [...values.keys()][i] ?? null, get length() { return values.size; } },
} });
beforeEach(async () => { await clearDbStorage(); changes = 0; });

test('claim enables both independent gifts without modifying desktop appearance', async () => {
  writeStoredValue('yyphone:beauty-settings', { homeStyle: 'moonlit', wallpapers: { homeScreen: 'my-wallpaper' } });
  assert.deepEqual(readWinterGifts(), { claimed: false, snowman: false, snowfall: false, wallpaper: false });
  await assert.rejects(setWinterGiftEnabled('snowfall', true));
  await claimWinterGifts();
  assert.deepEqual(readWinterGifts(), { claimed: true, snowman: true, snowfall: true, wallpaper: false });
  assert.equal(changes, 1);
  assert.equal(JSON.parse(values.get('yyphone:beauty-settings')!).homeStyle, 'moonlit');
  assert(!isPersonaRecordKey(WINTER_GIFTS_KEY));
});
test('concurrent changes preserve each toggle, and repeat claims do not overwrite preferences', async () => {
  await claimWinterGifts();
  await Promise.all([setWinterGiftEnabled('snowman', false), setWinterGiftEnabled('snowfall', false)]);
  await claimWinterGifts();
  assert.deepEqual(readWinterGifts(), { claimed: true, snowman: false, snowfall: false, wallpaper: false });
  await setWinterGiftEnabled('snowfall', true);
  assert.deepEqual(readWinterGifts(), { claimed: true, snowman: false, snowfall: true, wallpaper: false });
});
test('old claimed gifts receive replacements and saved toggles take precedence over legacy data', async () => {
  writeStoredValue('yyphone:christmas-reward', true);
  assert.deepEqual(readWinterGifts(), { claimed: true, snowman: true, snowfall: true, wallpaper: false });
  await setWinterGiftEnabled('snowfall', false);
  assert.deepEqual(readWinterGifts(), { claimed: true, snowman: true, snowfall: false, wallpaper: false });
});

test('wallpaper toggle preserves original appearance and old saved gift toggles', async () => {
 writeStoredValue(WINTER_GIFTS_KEY, { claimed: true, snowman: false, snowfall: true });
 writeStoredValue('yyphone:beauty-settings', { wallpapers: { homeScreen: 'original' } });
 assert.equal(readWinterGifts().wallpaper, false);
 await setWinterGiftEnabled('wallpaper', true);
 assert.equal(readWinterGifts().wallpaper, true);
 await setWinterGiftEnabled('wallpaper', false);
 assert.equal(readWinterGifts().wallpaper, false);
 assert.equal(readWinterGifts().snowman, false);
 assert.equal(JSON.parse(values.get('yyphone:beauty-settings')!).wallpapers.homeScreen, 'original');
});
