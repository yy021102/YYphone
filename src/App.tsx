/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import './components/listenTogetherApp.css';
import { MusicApp } from './components/ListenTogetherWidget';
import { AppId, BeautySettings, CustomWallpapers, UserProfile } from './types';
import {
  INITIAL_USER_PROFILE,
  MAIN_GRID_APPS,
  DOCK_APPS,
  THEMES,
  WALLPAPERS,
} from './data/mockData';
import { readSetting, saveSetting, SETTINGS_KEYS } from './utils/settings';
import { StatusBar } from './components/StatusBar';
import { PhoneOpening } from './components/PhoneOpening';
import { readOpeningStyle, type OpeningStyle } from './utils/phoneOpening';
import { setStorageItemsAtomically } from './utils/dbStorage';
import { CoupleBellNotice } from './components/CoupleBellNotice';
import { CoupleLetterRuntime } from './components/CoupleLetterRuntime';
import { findCouponUse, type CouponGiftTarget } from './utils/coupleRewards';
import { LockScreen } from './components/LockScreen';
import { BirthdayRuntime } from './components/BirthdayRuntime';
import { HalloweenRuntime } from './components/HalloweenRuntime';
import { ChristmasRuntime } from './components/ChristmasRuntime';
import { canChooseChristmasTheme } from './utils/christmas';
import { readWinterGifts, WINTER_GIFTS_CHANGE } from './utils/christmasDecorations';
import { HomeSnowfall } from './components/HomeSnowfall';
import { birthdayIsDue, readBirthdaySettings, readBirthdaySeen } from './utils/birthday';
import { HomeScreen } from './components/HomeScreen';
import { EdgeSwipeBack } from './components/EdgeSwipeBack';
import { isDesktopActivity, type DesktopPage } from './utils/desktopNavigation';
import { isFreeDesktopLayout } from './utils/freeDesktop';
import { AppLoading } from './components/EveryAppLoading';
import { LittlePPanel } from './components/LittlePPanel';
import { LittlePLauncher } from './components/LittlePLauncher';
import { LITTLE_P_VISIBLE_KEY } from './utils/littleP';
import { processPomodoroDeadline } from './utils/pomodoroRuntime';
import { ErrorDialogHost, showYyError } from './components/ErrorDialog';
import { CALENDAR_APPEARANCE_KEY, MUSIC_APPEARANCE_KEY, captureHomeAppearance, isHomeAppearance, isDesktopAppearance } from './utils/homeAppearance';
import { FONT_FAMILIES, FontSettings, readFontSettings } from './utils/fontSettings';
import { isLockScreenAppearance } from './utils/lockAppearance';
import { ChatNotification, ChatRuntimeSettings, isKeepAlivePlaying, readChatRuntimeSettings, startKeepAlive, stopKeepAlive } from './utils/chatRuntime';
import {
  generateBlockedPeriodBacklog,
  processBlockedContactSchedules,
  readBlockedInteractions,
  respondToBlockedPaper,
  storePaperInDrawer,
  type BlockedInteraction,
} from './utils/blockedContact';

const WeChatApp = lazy(() => import('./apps/WeChatApp').then((module) => ({ default: module.WeChatApp })));
const PhoneExplorerApp = lazy(() => import('./apps/PhoneExplorerApp').then((module) => ({ default: module.CheckPhoneApp })));
const AlipayApp = lazy(() => import('./apps/AlipayApp').then((module) => ({ default: module.AlipayApp })));
const TaobaoApp = lazy(() => import('./apps/TaobaoApp').then((module) => ({ default: module.TaobaoApp })));
const ForumApp = lazy(() => import('./apps/ForumApp').then((module) => ({ default: module.ForumApp })));
const PomodoroApp = lazy(() => import('./apps/PomodoroApp').then((module) => ({ default: module.PomodoroApp })));
const OfflineModeApp = lazy(() => import('./apps/OfflineModeApp').then((module) => ({ default: module.OfflineModeApp })));
const IdentitySimulatorApp = lazy(() => import('./apps/IdentitySimulatorApp').then(module => ({ default: module.IdentitySimulatorApp })));
const CoupleSpaceApp = lazy(() => import('./apps/CoupleSpaceApp').then((module) => ({ default: module.CoupleSpaceApp })));
const SettingsApp = lazy(() => import('./apps/SettingsApp').then((module) => ({ default: module.SettingsApp })));
const ThemeCustomizerApp = lazy(() => import('./apps/ThemeCustomizerApp').then((module) => ({ default: module.ThemeCustomizerApp })));
const WorldBookApp = lazy(() => import('./apps/WorldBookApp').then((module) => ({ default: module.WorldBookApp })));
const MemoryApp = lazy(() => import('./apps/MemoryApp').then((module) => ({ default: module.MemoryApp })));
const InventoryApp = lazy(() => import('./apps/InventoryApp').then((module) => ({ default: module.InventoryApp })));
const CalendarApp = lazy(() => import('./components/CalendarPanel').then((module) => ({ default: module.CalendarPanel })));
const Ao3App = lazy(() => import('./apps/Ao3App').then((module) => ({ default: module.Ao3App })));
const AnthologyApp = lazy(() => import('./apps/AnthologyApp').then((module) => ({ default: module.AnthologyApp })));
const NurtureApp = lazy(() => import('./apps/NurtureApp').then((module) => ({ default: module.NurtureApp })));

type LockMode = 'none' | 'lock' | 'password';
interface LockSettings {
  mode: LockMode;
  password: string;
}

const DEFAULT_BEAUTY_SETTINGS: BeautySettings = {
  themeId: 'ocean-dawn',
  wallpaperId: 'dreamy-sky',
  wallpapers: {
    lockScreen: '',
    homeScreen: '',
  },
  appIcons: {},
  transparentAppIcons: false,
};

const DEFAULT_LOCK_SETTINGS: LockSettings = { mode: 'none', password: '' };
const isLockSettings = (value: unknown): value is LockSettings => {
  if (!value || typeof value !== 'object') return false;
  const settings = value as Partial<LockSettings>;
  return (
    (settings.mode === 'none' || settings.mode === 'lock' || settings.mode === 'password') &&
    typeof settings.password === 'string' &&
    (settings.mode !== 'password' || /^\d{4}$/.test(settings.password))
  );
};

const isBeautySettings = (value: unknown): value is BeautySettings => {
  if (!value || typeof value !== 'object') return false;
  const settings = value as Partial<BeautySettings>;
  return (
    (settings.desktopAppearance === undefined || isDesktopAppearance(settings.desktopAppearance)) &&
    typeof settings.themeId === 'string' &&
    (settings.homeStyle === undefined || settings.homeStyle === 'classic' || settings.homeStyle === 'minimal' || settings.homeStyle === 'moonlit' || settings.homeStyle === 'halloween' || settings.homeStyle === 'christmas' || settings.homeStyle === 'free') &&
    (settings.freeDesktop === undefined || isFreeDesktopLayout(settings.freeDesktop)) &&
    typeof settings.wallpaperId === 'string' &&
    !!settings.wallpapers &&
    typeof settings.wallpapers.lockScreen === 'string' &&
    typeof settings.wallpapers.homeScreen === 'string' &&
    !!settings.appIcons &&
    typeof settings.appIcons === 'object' &&
    Object.values(settings.appIcons).every((url) => typeof url === 'string') &&
    (settings.transparentAppIcons === undefined || typeof settings.transparentAppIcons === 'boolean') &&
    (settings.homeAppearance === undefined || isHomeAppearance(settings.homeAppearance)) &&
    (settings.lockScreenAppearance === undefined || isLockScreenAppearance(settings.lockScreenAppearance))
  );
};

const isUserProfile = (value: unknown): value is UserProfile => {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<UserProfile>;
  return (
    typeof profile.name === 'string' &&
    typeof profile.handle === 'string' &&
    typeof profile.avatarSeed === 'string' &&
    typeof profile.signature === 'string' &&
    typeof profile.level === 'string' &&
    Array.isArray(profile.tags) &&
    typeof profile.battery === 'number' &&
    typeof profile.location === 'string' &&
    typeof profile.mood === 'string' &&
    !!profile.stats &&
    typeof profile.stats.friends === 'number' &&
    typeof profile.stats.moments === 'number' &&
    typeof profile.stats.notes === 'number' &&
    typeof profile.stats.coins === 'number' &&
    (profile.avatarUrl === undefined || typeof profile.avatarUrl === 'string') &&
    (profile.avatarFrameEnabled === undefined || typeof profile.avatarFrameEnabled === 'boolean') &&
    (profile.coverImageUrl === undefined || typeof profile.coverImageUrl === 'string')
  );
};

function BlockedContactRuntime({ enabled }: { enabled: boolean }) {
  const [interaction, setInteraction] = useState<BlockedInteraction | null>(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const refresh = () => {
      const pending = readBlockedInteractions().find((item) => item.type === 'paper' && item.status === 'pending');
      setInteraction(pending ?? null);
    };
    const process = () => {
      void import('./utils/aliasAi').then(module => module.processCharacterAliases()).catch(error => console.warn('Alias request scheduling failed.', error));
      void processBlockedContactSchedules().catch((error: unknown) => {
        console.error('Blocked-contact scheduling failed.', error);
        showYyError(error instanceof Error ? error.message : '拉黑后的联系调度失败。');
      });
      void generateBlockedPeriodBacklog().catch((error: unknown) => {
        console.error('Blocked-period message generation failed.', error);
        showYyError(error instanceof Error ? error.message : '拉黑期间消息生成失败。');
      });
    };
    refresh();
    process();
    const timer = window.setInterval(process, 15_000);
    window.addEventListener('focus', process);
    window.addEventListener('pageshow', process);
    document.addEventListener('visibilitychange', process);
    window.addEventListener('yyphone:blocked-interactions', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', process);
      window.removeEventListener('pageshow', process);
      document.removeEventListener('visibilitychange', process);
      window.removeEventListener('yyphone:blocked-interactions', refresh);
    };
  }, []);

  const sendAnswer = async () => {
    if (!interaction || busy) return;
    setBusy(true);
    try {
      await respondToBlockedPaper(interaction.id, answer);
      setAnswer('');
    } catch (error) {
      console.error('Could not reply to blocked-contact paper.', error);
      showYyError(error instanceof Error ? error.message : '回复纸条失败，请重试。');
    } finally {
      setBusy(false);
    }
  };

  if (!enabled || !interaction) return null;
  return (
    <div className="absolute inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-5">
      <section role="dialog" aria-modal="true" aria-label="匿名小纸条" className="w-full max-w-sm rounded-3xl bg-[#fffdf8] p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#2C4A5C]">收到一张匿名小纸条</h2>
        </div>
        <div className="max-h-56 space-y-2 overflow-y-auto rounded-2xl bg-amber-50/80 p-3 text-xs leading-relaxed text-slate-700">
          {(interaction.thread ?? [{ role: 'character' as const, text: interaction.message, createdAt: interaction.createdAt }]).map((line, index) => (
            <p key={`${line.createdAt}-${index}`} className={line.role === 'user' ? 'text-right text-teal-800' : ''}>
              {line.text}
            </p>
          ))}
        </div>
        <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={2000}
          placeholder="写下你的回复…" className="mt-3 min-h-20 w-full resize-none rounded-xl border border-amber-100 bg-white p-3 text-xs outline-none" />
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={busy} onClick={() => {
            storePaperInDrawer(interaction.id);
            setInteraction(null);
          }} className="flex-1 rounded-xl bg-slate-100 py-2.5 text-xs font-semibold text-slate-600">放进抽屉</button>
          <button type="button" disabled={busy || !answer.trim()} onClick={() => void sendAnswer()}
            className="flex-1 rounded-xl bg-teal-600 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy ? '发送中…' : '回复'}</button>
        </div>
      </section>
    </div>
  );
}

export default function App() {
  const [tabletLayout] = useState(() => typeof navigator !== 'undefined' && (
    (navigator.maxTouchPoints > 0 && /Android|iPad|Macintosh/i.test(navigator.userAgent)) ||
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  ));
  useEffect(() => {
    const checkPomodoroDeadline = () => {
      try {
        processPomodoroDeadline();
      } catch (error) {
        console.error('Could not update the persistent Pomodoro timer.', error);
      }
    };
    checkPomodoroDeadline();
    const timer = window.setInterval(checkPomodoroDeadline, 1000);
    window.addEventListener('focus', checkPomodoroDeadline);
    window.addEventListener('pageshow', checkPomodoroDeadline);
    document.addEventListener('visibilitychange', checkPomodoroDeadline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkPomodoroDeadline);
      window.removeEventListener('pageshow', checkPomodoroDeadline);
      document.removeEventListener('visibilitychange', checkPomodoroDeadline);
    };
  }, []);

  const [lockSettings, setLockSettings] = useState<LockSettings>(() =>
    readSetting(SETTINGS_KEYS.lock, DEFAULT_LOCK_SETTINGS, isLockSettings)
  );
  const [isLocked, setIsLocked] = useState(() => lockSettings.mode !== 'none');
  const [openingEnabled, setOpeningEnabled] = useState(() =>
    readSetting(SETTINGS_KEYS.openingAnimation, true, (value): value is boolean => typeof value === 'boolean')
  );
  const [openingVisible, setOpeningVisible] = useState(openingEnabled);
  const [openingStyle, setOpeningStyle] = useState(readOpeningStyle);
  const openingReturnFocus = useRef<HTMLElement | null>(null);
  const [phoneReady, setPhoneReady] = useState(false);
  useEffect(() => {
    if (!openingVisible) {
      if (openingReturnFocus.current?.isConnected) openingReturnFocus.current.focus({ preventScroll: true });
      openingReturnFocus.current = null;
    }
  }, [openingVisible]);
  const handlePreviewOpening = () => {
    openingReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpeningVisible(true);
  };
  useEffect(() => {
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => setPhoneReady(true));
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const handleSaveOpening = async (enabled: boolean): Promise<boolean> => {
    try {
      await setStorageItemsAtomically({ [SETTINGS_KEYS.openingAnimation]: enabled });
      setOpeningEnabled(enabled);
      return true;
    } catch (error) {
      console.error('Could not save phone opening preference.', error);
      return false;
    }
  };
  const handleSaveOpeningStyle = async (style: OpeningStyle): Promise<boolean> => {
    try {
      await setStorageItemsAtomically({ [SETTINGS_KEYS.openingStyle]: style });
      setOpeningStyle(style);
      return true;
    } catch (error) {
      console.error('Could not save phone opening style.', error);
      return false;
    }
  };
  const [activeApp, setActiveApp] = useState<AppId | null>(null);
  const [desktopPage, setDesktopPage] = useState<DesktopPage>(0);
  const isActivityOpen = isDesktopActivity(activeApp);
  const isWeChatSurface = activeApp === 'wechat' || isActivityOpen;
  const [phoneExplorerOpened, setPhoneExplorerOpened] = useState(false);
  useEffect(() => { if (activeApp === 'phone_explorer') setPhoneExplorerOpened(true); }, [activeApp]);
  const [birthdayOpen, setBirthdayOpen] = useState(false);
  const [littlePOpen, setLittlePOpen] = useState(false);
  const [winterGifts, setWinterGifts] = useState(readWinterGifts);
  useEffect(() => {
    const refresh = () => setWinterGifts(readWinterGifts());
    window.addEventListener(WINTER_GIFTS_CHANGE, refresh);
    return () => window.removeEventListener(WINTER_GIFTS_CHANGE, refresh);
  }, []);
  const [littlePVisible, setLittlePVisible] = useState(() =>
    readSetting(LITTLE_P_VISIBLE_KEY, true, (value): value is boolean => typeof value === 'boolean')
  );
  const handleLittlePVisible = (visible: boolean) => {
    try {
      saveSetting(LITTLE_P_VISIBLE_KEY, visible);
      setLittlePVisible(visible);
      if (!visible) setLittlePOpen(false);
      return true;
    } catch (error) {
      console.error('Could not save Little P visibility.', error);
      showYyError('小P入口设置保存失败，请重试。');
      return false;
    }
  };
  useEffect(() => { if (isLocked || activeApp) setLittlePOpen(false); }, [isLocked, activeApp]);
  const [showStatusBar, setShowStatusBar] = useState(() =>
    readSetting(SETTINGS_KEYS.statusBarVisible, true, (value): value is boolean => typeof value === 'boolean')
  );
  const [followSystemDark, setFollowSystemDark] = useState(() =>
    readSetting(SETTINGS_KEYS.followSystemDark, false, (value): value is boolean => typeof value === 'boolean')
  );
  useEffect(() => {
    document.documentElement.dataset.followSystemDark = String(followSystemDark);
    return () => { delete document.documentElement.dataset.followSystemDark; };
  }, [followSystemDark]);
  const handleToggleFollowSystemDark = (): boolean => {
    const nextValue = !followSystemDark;
    try {
      saveSetting(SETTINGS_KEYS.followSystemDark, nextValue);
      setFollowSystemDark(nextValue);
      return true;
    } catch (error) {
      console.error('Could not save system dark appearance preference.', error);
      return false;
    }
  };
  const [userProfile, setUserProfile] = useState<UserProfile>(() =>
    readSetting(SETTINGS_KEYS.userProfile, INITIAL_USER_PROFILE, isUserProfile)
  );
  const [fontSettings, setFontSettings] = useState(readFontSettings);
  const [runtimeSettings, setRuntimeSettings] = useState(readChatRuntimeSettings);
  const [keepAliveStatus, setKeepAliveStatus] = useState('');
  const [notification, setNotification] = useState<ChatNotification | null>(null);
  const [requestedChat, setRequestedChat] = useState<{ id: string; at: number } | null>(null);
  const [couponGift, setCouponGift] = useState<CouponGiftTarget | null>(null);

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontSettings.scale));
  }, [fontSettings.scale]);

  useEffect(() => {
    const fallback = FONT_FAMILIES[fontSettings.family].value;
    document.documentElement.style.setProperty('--app-font-family', fallback);
    const source = fontSettings.file?.dataUrl || fontSettings.url;
    if (!source) return;
    let disposed = false;
    const face = new FontFace('YYphoneCustom', `url(${JSON.stringify(source)})`);
    void face.load().then((loaded) => {
      if (disposed) return;
      document.fonts.add(loaded);
      document.documentElement.style.setProperty('--app-font-family', `"YYphoneCustom", ${fallback}`);
    }).catch((error: unknown) => {
      if (disposed) return;
      console.error('Could not load custom font.', error);
      showYyError(fontSettings.file ? '字体文件加载失败，请重新导入。已暂用系统字体。' : '字体加载失败，请检查字体直链、文件格式和跨域权限。已暂用系统字体。');
    });
    return () => {
      disposed = true;
      document.fonts.delete(face);
    };
  }, [fontSettings.url, fontSettings.file?.dataUrl, fontSettings.family]);

  useEffect(() => {
    if (!runtimeSettings.keepAlive) {
      stopKeepAlive();
      setKeepAliveStatus('未开启');
      return;
    }
    let disposed = false;
    void startKeepAlive().then(() => {
      if (!disposed) setKeepAliveStatus('静默音频循环播放中');
    }).catch((error: unknown) => {
      console.error('Could not resume keepalive audio.', error);
      if (!disposed) setKeepAliveStatus('播放被浏览器暂停，请点击“恢复保活”');
    });
    return () => { disposed = true; stopKeepAlive(); };
  }, [runtimeSettings.keepAlive]);

  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => setNotification(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notification]);

  useEffect(() => {
    if (!runtimeSettings.keepAlive) return;
    const check = () => setKeepAliveStatus(isKeepAlivePlaying() ? '静默音频循环播放中' : '播放已暂停，请点击“恢复保活”');
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [runtimeSettings.keepAlive]);

  const openNotifiedChat = (chatId: string) => {
    setRequestedChat({ id: chatId, at: Date.now() });
    setActiveApp('wechat');
    setNotification(null);
  };

  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (!event.data || typeof event.data !== 'object') return;
      const data = event.data as { type?: unknown; chatId?: unknown };
      if (data.type === 'yyphone:open-chat' && typeof data.chatId === 'string') openNotifiedChat(data.chatId);
    };
    navigator.serviceWorker?.addEventListener('message', receive);
    const chatId = new URL(location.href).searchParams.get('chat');
    if (chatId) openNotifiedChat(chatId);
    return () => navigator.serviceWorker?.removeEventListener('message', receive);
  }, []);

  const handleChatNotification = (message: ChatNotification) => {
    if (runtimeSettings.banners) setNotification(message);
    if (!runtimeSettings.systemNotifications || document.visibilityState === 'visible') return;
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      console.warn('System chat notifications are enabled but permission is unavailable.');
      return;
    }
    void (async () => {
      try {
        const options: NotificationOptions = {
          body: message.text,
          icon: new URL('pwa-192x192.png', document.baseURI).href,
          tag: `chat-${message.chatId}`,
          data: { chatId: message.chatId },
        };
        const registration = await navigator.serviceWorker?.getRegistration();
        if (registration) {
          await registration.showNotification(message.name, options);
        } else {
          const popup = new Notification(message.name, options);
          popup.onclick = () => { window.focus(); openNotifiedChat(message.chatId); popup.close(); };
        }
      } catch (error) {
        console.error('Could not show system chat notification.', error);
        showYyError('系统通知发送失败，请检查浏览器通知权限。');
      }
    })();
  };

  const handleRuntimeSettings = async (next: ChatRuntimeSettings, resumeKeepAlive = false): Promise<boolean> => {
    try {
      if (next.keepAlive && (!runtimeSettings.keepAlive || resumeKeepAlive)) {
        await startKeepAlive();
        setKeepAliveStatus('静默音频循环播放中');
      } else if (!next.keepAlive) {
        stopKeepAlive();
      }
      saveSetting(SETTINGS_KEYS.chatRuntime, next);
      setRuntimeSettings(next);
      return true;
    } catch (error) {
      console.error('Could not update chat runtime settings.', error);
      setKeepAliveStatus('保活启动失败，请点击恢复保活重试');
      showYyError(error instanceof Error ? error.message : '后台与通知设置保存失败。');
      return false;
    }
  };

  const handleSaveFontSettings = (settings: FontSettings): boolean => {
    try {
      saveSetting(SETTINGS_KEYS.font, settings);
      setFontSettings(settings);
      return true;
    } catch (error) {
      console.error('Could not save global font settings.', error);
      return false;
    }
  };

  const [beautySettings, setBeautySettings] = useState<BeautySettings>(() => {
    const legacyWallpapers = readSetting<CustomWallpapers>(
      'pocketos:wallpapers',
      { lockScreen: '', homeScreen: '' },
      (value): value is CustomWallpapers =>
        !!value &&
        typeof value === 'object' &&
        typeof (value as CustomWallpapers).lockScreen === 'string' &&
        typeof (value as CustomWallpapers).homeScreen === 'string'
    );
    return readSetting(SETTINGS_KEYS.beauty, {
      ...DEFAULT_BEAUTY_SETTINGS,
      wallpapers: legacyWallpapers,
    }, isBeautySettings);
  });
  // Clock
  const [timeString, setTimeString] = useState('09:41');
  const [dateString, setDateString] = useState('10月13日 星期二');

  useEffect(() => {
    if (navigator.storage?.persist) {
      void navigator.storage.persist().then((granted) => {
        if (!granted) {
          console.info('Persistent browser storage was not granted.');
        }
      }).catch((error: unknown) => {
        console.warn('Could not request persistent browser storage.', error);
      });
    }
  }, []);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      setTimeString(`${hours}:${minutes}`);

      const month = now.getMonth() + 1;
      const day = now.getDate();
      const weekDays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
      const weekDay = weekDays[now.getDay()];
      setDateString(`${month}月${day}日 ${weekDay}`);
    };

    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  const activeHomeStyle = beautySettings.homeStyle === 'christmas' && !canChooseChristmasTheme() ? 'classic' : beautySettings.homeStyle;
  const currentTheme = THEMES.find((t) => t.id === beautySettings.themeId) || THEMES[0];
  const currentWallpaper =
    WALLPAPERS.find((w) => w.id === beautySettings.wallpaperId) || WALLPAPERS[0];
  const homeWallpaper = winterGifts.claimed && winterGifts.wallpaper
    ? `${import.meta.env.BASE_URL}openings/christmas.webp`
    : beautySettings.wallpapers.homeScreen;

  // 让 html/body 的底色和小手机壁纸一致：即使浏览器栏、安全区或动态视口让页面露出一条边，
  // 看到的也是壁纸而不是别的颜色。
  useEffect(() => {
    const homeImage = homeWallpaper;
    const background = homeImage
      ? `url("${homeImage}") center / cover no-repeat`
      : !activeApp && !isLocked && activeHomeStyle === 'christmas' ? 'var(--christmas-desktop-background)'
      : !activeApp && !isLocked && activeHomeStyle === 'halloween' ? '#2b263e' : currentWallpaper.style;
    document.documentElement.style.background = background;
    document.body.style.background = background;
  }, [homeWallpaper, activeHomeStyle, activeApp, isLocked, currentWallpaper.style]);

  const handleOpenApp = (appId: AppId) => {
    setCouponGift(null);
    setActiveApp(appId);
  };

  const handleBackToHome = () => {
    setCouponGift(null);
    setActiveApp(null);
  };

  const handleUnlock = () => {
    setIsLocked(false);
  };

  const handleLock = () => {
    if (lockSettings.mode !== 'none') {
      setIsLocked(true);
      setActiveApp(null);
    }
  };

  const handleSaveLockSettings = (settings: LockSettings): boolean => {
    const normalizedSettings = {
      ...settings,
      password: settings.mode === 'password' ? settings.password : '',
    };
    try {
      saveSetting(SETTINGS_KEYS.lock, normalizedSettings);
      setLockSettings(normalizedSettings);
      if (normalizedSettings.mode === 'none') setIsLocked(false);
      return true;
    } catch (error) {
      console.error('Could not save lock settings.', error);
      return false;
    }
  };

  const handleSaveUserProfile = (profile: UserProfile): boolean => {
    try {
      saveSetting(SETTINGS_KEYS.userProfile, profile);
      setUserProfile(profile);
      return true;
    } catch (error) {
      console.error('Could not save the player profile.', error);
      return false;
    }
  };

  const handleSaveBeautySettings = (settings: BeautySettings): boolean => {
    try {
      saveSetting(SETTINGS_KEYS.beauty, settings);
      setBeautySettings(settings);
      return true;
    } catch (error) {
      console.error('Could not save beauty settings.', error);
      return false;
    }
  };

  const handleSaveCustomWallpapers = (wallpapers: CustomWallpapers): boolean =>
    handleSaveBeautySettings({ ...beautySettings, wallpapers });

  const handleSaveAppIcons = (appIcons: BeautySettings['appIcons'], transparentAppIcons: boolean): boolean =>
    handleSaveBeautySettings({ ...beautySettings, appIcons, transparentAppIcons });

  const handleSelectTheme = (themeId: string): boolean => {
    return handleSaveBeautySettings({ ...beautySettings, themeId });
  };

  const handleSelectPresetWallpaper = (wallpaperId: string): boolean => {
    return handleSaveBeautySettings({
      ...beautySettings,
      wallpaperId,
      wallpapers: { lockScreen: '', homeScreen: '' },
    });
  };

  const handleSelectPresetSettings = (settings: BeautySettings): boolean => {
    try {
      if (settings.homeAppearance) {
        const { calendar, music, profile } = settings.homeAppearance;
        saveSetting(CALENDAR_APPEARANCE_KEY, calendar);
        saveSetting(MUSIC_APPEARANCE_KEY, music);
        const nextProfile = { ...userProfile, ...profile, avatarFrame: profile.avatarFrame };
        saveSetting(SETTINGS_KEYS.userProfile, nextProfile);
        setUserProfile(nextProfile);
      }
      return handleSaveBeautySettings({ ...settings, freeDesktop: settings.freeDesktop ?? beautySettings.freeDesktop });
    } catch (error) {
      console.error('Could not apply the complete home beauty preset.', error);
      return false;
    }
  };

  const handleToggleStatusBar = (): boolean => {
    const nextValue = !showStatusBar;
    try {
      saveSetting(SETTINGS_KEYS.statusBarVisible, nextValue);
      setShowStatusBar(nextValue);
      return true;
    } catch (error) {
      console.error('Could not save status bar preference.', error);
      return false;
    }
  };

  return (
    <div data-tablet-layout={tabletLayout ? 'true' : undefined} className="phone-viewport h-[100vh] w-full md:h-auto md:static md:w-full md:min-h-[100vh] md:bg-[#080D14] flex items-center justify-center p-0 md:p-3 overflow-hidden select-none">
      {/* 
        Phone Canvas Container:
        - Exact height: 100dvh (dynamic viewport height) on mobile devices
        - Gradient background bleeds 100% to the absolute top and bottom (no black gaps)
        - pt: env(safe-area-inset-top) keeps status bar & sub-page back buttons safely below notch/island
        - pb: env(safe-area-inset-bottom) keeps dock above iPhone Home indicator bar
      */}
      <div
        data-phone-canvas
        data-transparent-app-icons={beautySettings.transparentAppIcons ? '' : undefined}
        data-home-wallpaper={homeWallpaper ? '' : undefined}
        data-desktop-color={!activeApp && !isLocked && beautySettings.desktopAppearance?.textColor ? '' : undefined}
        data-desktop-panels={!activeApp && !isLocked && beautySettings.desktopAppearance?.panelOpacity !== undefined ? '' : undefined}
        data-desktop-icons={!activeApp && !isLocked && beautySettings.desktopAppearance?.iconOpacity !== undefined ? '' : undefined}
        data-home-style={!activeApp && !isLocked ? activeHomeStyle : undefined}
        data-home-page={!activeApp && !isLocked ? desktopPage : undefined}
        className={`w-full md:w-[min(412px,calc(93vh*9/19.5))] h-full md:h-[min(850px,93vh)] md:rounded-[44px] overflow-hidden relative flex flex-col shadow-[0_25px_80px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.14)] transition-all ${
          activeApp || isLocked
            ? 'p-0'
            : 'pt-[max(env(safe-area-inset-top,0px),0px)] pb-0'
        }`}
        style={
          homeWallpaper
            ? {
                backgroundImage: `url("${homeWallpaper}")`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : !activeApp && !isLocked && activeHomeStyle === 'christmas' ? { background: 'var(--christmas-desktop-background)' } : !activeApp && !isLocked && activeHomeStyle === 'halloween' ? { background: '#2b263e' } : !activeApp && !isLocked && activeHomeStyle === 'minimal' ? { background: '#f4f2ee' } : !activeApp && !isLocked && activeHomeStyle === 'moonlit' ? { background: '#ede9f4' } : { background: currentWallpaper.style }
        }
      >
        <EdgeSwipeBack enabled={!isLocked && !openingVisible}/>
        <div className="contents" inert={openingVisible} aria-hidden={openingVisible || undefined}>
        {/* Dynamic theme backdrop wash */}
        {!homeWallpaper && (activeApp || isLocked || !['minimal', 'moonlit', 'halloween', 'christmas'].includes(activeHomeStyle ?? 'classic')) && (
          <div
            className={`absolute inset-0 bg-gradient-to-b ${currentTheme.gradient} opacity-90 pointer-events-none transition-all duration-700`}
          />
        )}

        {/* Ambient aesthetic glow patches */}
        {!homeWallpaper && (activeApp || isLocked || !['minimal', 'moonlit', 'halloween', 'christmas'].includes(activeHomeStyle ?? 'classic')) && (
          <>
            <div className="absolute -top-32 -right-32 w-80 h-80 rounded-full bg-[#DFF1FA] blur-3xl pointer-events-none opacity-70" />
            <div className="absolute top-1/2 -left-32 w-80 h-80 rounded-full bg-[#FAD4E0] blur-3xl pointer-events-none opacity-50" />
            <div className="absolute -bottom-32 right-0 w-80 h-80 rounded-full bg-[#DFF1FA] blur-3xl pointer-events-none opacity-60" />
          </>
        )}

        {/* Top Status Bar (Only on Desktop / Lockscreen or when enabled, with safe top breathing space) */}
        {showStatusBar && !activeApp && !isLocked && (
          <div className="relative z-40 pt-1 shrink-0">
            <StatusBar
              time={timeString}
              onLockClick={isLocked || lockSettings.mode === 'none' ? undefined : handleLock}
            />
          </div>
        )}

        {/* Screen View Body (Strict flex-1 & min-h-0, overflow-hidden) */}
        <div style={{ '--desktop-text': beautySettings.desktopAppearance?.textColor, '--desktop-icons': beautySettings.desktopAppearance?.iconOpacity, '--desktop-panels': beautySettings.desktopAppearance?.panelOpacity, '--desktop-widgets': beautySettings.desktopAppearance?.widgetOpacity } as React.CSSProperties} className="flex-1 min-h-0 w-full relative overflow-hidden flex flex-col z-20">
          {isLocked ? (
            /* Lock Screen */
            <LockScreen
              onUnlock={handleUnlock}
              timeString={timeString}
              dateString={dateString}
              wallpaperStyle={currentWallpaper.style}
              wallpaperImage={beautySettings.wallpapers.lockScreen}
              appearance={beautySettings.lockScreenAppearance}
              password={lockSettings.mode === 'password' ? lockSettings.password : undefined}
            />
          ) : isWeChatSurface || activeApp === 'phone_explorer' ? null : activeApp ? (
            /* Active Sub-App View: Header is safely padded below the notch, back arrow always clickable */
            <div className="w-full h-full flex flex-col overflow-hidden animate-fadeIn">
              <Suspense
                fallback={<AppLoading app={activeApp} onBack={handleBackToHome}/>}
              >
              {activeApp === 'alipay' && <AlipayApp onBack={handleBackToHome} />}
              {activeApp === 'taobao' && <TaobaoApp giftCoupon={couponGift} onBack={() => {
                const use = couponGift && findCouponUse(couponGift.charId, couponGift.useId);
                setCouponGift(null); if (use) openNotifiedChat(use.chatId); else handleBackToHome();
              }} onCouponGiftComplete={chatId => { setCouponGift(null); openNotifiedChat(chatId); }} />}
              {activeApp === 'forum' && <ForumApp onBack={handleBackToHome} />}
              {activeApp === 'ao3' && <Ao3App onBack={handleBackToHome} userName={userProfile.name} />}
              {activeApp === 'anthology' && <AnthologyApp onBack={handleBackToHome} />}
              {activeApp === 'nurture' && <NurtureApp onBack={handleBackToHome} />}
              {activeApp === 'pomodoro' && <PomodoroApp onBack={handleBackToHome} />}
              {activeApp === 'offline_mode' && (
                <OfflineModeApp onBack={handleBackToHome} />
              )}
              {activeApp === 'identity-simulator' && <IdentitySimulatorApp onBack={handleBackToHome}/>}
              {activeApp === 'couple_space' && (
                <CoupleSpaceApp onBack={handleBackToHome} />
              )}
              {activeApp === 'settings' && (
                <SettingsApp
                  littlePVisible={littlePVisible}
                  onSaveLittlePVisible={handleLittlePVisible}
                  runtimeSettings={runtimeSettings}
                  onSaveRuntimeSettings={handleRuntimeSettings}
                  keepAliveStatus={keepAliveStatus}
                  onBack={handleBackToHome}
                  showStatusBar={showStatusBar}
                  onToggleStatusBar={handleToggleStatusBar}
                  followSystemDark={followSystemDark}
                  onToggleFollowSystemDark={handleToggleFollowSystemDark}
                  openingEnabled={openingEnabled}
                  onSaveOpening={handleSaveOpening}
                  openingStyle={openingStyle}
                  onSaveOpeningStyle={handleSaveOpeningStyle}
                  onPreviewOpening={handlePreviewOpening}
                  onLockScreen={handleLock}
                  lockSettings={lockSettings}
                  onSaveLockSettings={handleSaveLockSettings}
                />
              )}
              {activeApp === 'customizer' && (
                <ThemeCustomizerApp
                  fontSettings={fontSettings}
                  onSaveFontSettings={handleSaveFontSettings}
                  onBack={handleBackToHome}
                  activeThemeId={beautySettings.themeId}
                  onSelectTheme={handleSelectTheme}
                  activeWallpaperId={beautySettings.wallpaperId}
                  onSelectWallpaper={handleSelectPresetWallpaper}
                  customWallpapers={beautySettings.wallpapers}
                  onSaveCustomWallpapers={handleSaveCustomWallpapers}
                  appIcons={beautySettings.appIcons}
                  onSaveAppIcons={handleSaveAppIcons}
                  onApplyPreset={handleSelectPresetSettings}
                  currentSettings={{ ...beautySettings, homeAppearance: captureHomeAppearance(userProfile) }}
                />
              )}
              {activeApp === 'world_book' && (
                <WorldBookApp onBack={handleBackToHome} />
              )}
              {activeApp === 'memory' && (
                <MemoryApp onBack={handleBackToHome} />
              )}
              {activeApp === 'calendar' && <CalendarApp onClose={handleBackToHome} />}
              {activeApp === 'music' && <MusicApp onBack={handleBackToHome}/>}
              {activeApp === 'inventory' && (
                <InventoryApp onBack={handleBackToHome} />
              )}
              </Suspense>
            </div>
          ) : (
            <HomeScreen
              page={desktopPage}
              onPageChange={setDesktopPage}
              homeStyle={activeHomeStyle}
              freeDesktop={beautySettings.freeDesktop}
              onSaveFreeDesktop={layout => handleSaveBeautySettings({ ...beautySettings, freeDesktop: layout })}
              wallpaperUrl={homeWallpaper}
              userProfile={userProfile}
              apps={MAIN_GRID_APPS}
              dockApps={DOCK_APPS}
              onOpenApp={handleOpenApp}
              onSaveUserProfile={handleSaveUserProfile}
              appIcons={beautySettings.appIcons}
            />
          )}
          {(phoneExplorerOpened || activeApp === 'phone_explorer') && <div
            className={activeApp === 'phone_explorer' && !isLocked ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}
            aria-hidden={activeApp !== 'phone_explorer' || isLocked}
            inert={activeApp !== 'phone_explorer' || isLocked}
          >
            <Suspense fallback={activeApp === 'phone_explorer' && !isLocked ? <AppLoading app="phone_explorer" onBack={handleBackToHome}/> : null}>
              <PhoneExplorerApp onBack={handleBackToHome} isVisible={activeApp === 'phone_explorer' && !isLocked} />
            </Suspense>
          </div>}
          <div
            className={isWeChatSurface && !isLocked ? 'flex min-h-0 flex-1 flex-col bg-white' : 'hidden'}
            aria-hidden={!isWeChatSurface || isLocked}
          >
            <Suspense fallback={isWeChatSurface && !isLocked ? <AppLoading app={activeApp ?? 'wechat'} onBack={handleBackToHome}/> : null}>
              <WeChatApp
                activityPage={isActivityOpen ? activeApp : undefined}
                onBack={handleBackToHome}
                isVisible={activeApp === 'wechat' && !isLocked}
                followSystemDark={followSystemDark}
                runtimeSettings={runtimeSettings}
                requestedChat={requestedChat}
                onMessage={handleChatNotification}
                onIncomingCall={() => setActiveApp('wechat')}
                onOpenCouponGift={(charId, useId) => { setCouponGift({ charId, useId }); setActiveApp('taobao'); }}
              />
            </Suspense>
          </div>
        </div>
        {!isLocked && !activeApp && littlePVisible && (
          <LittlePLauncher ghost={activeHomeStyle === 'halloween'} snowman={winterGifts.claimed && winterGifts.snowman} imageUrl={beautySettings.appIcons['little-p']} onOpen={() => setLittlePOpen(true)}/>
        )}
        {!isLocked && !activeApp && !openingVisible && winterGifts.claimed && winterGifts.snowfall && <HomeSnowfall/>}
        <LittlePPanel open={littlePOpen && littlePVisible && !isLocked && !activeApp}
          onClose={() => setLittlePOpen(false)} onHide={() => handleLittlePVisible(false)} />
        <BlockedContactRuntime enabled={!isLocked} />
        <CoupleBellNotice enabled={!isLocked} />
        <CoupleLetterRuntime />
        <BirthdayRuntime unlocked={!isLocked && !openingVisible} atHome={!isLocked && !activeApp && !openingVisible} onOpenChat={openNotifiedChat} onOpenChange={setBirthdayOpen} />
        <HalloweenRuntime unlocked={!isLocked && !openingVisible} atHome={!isLocked && !activeApp && !openingVisible} onOpenBeauty={() => handleOpenApp('customizer')}
          blocked={birthdayOpen || !activeApp && birthdayIsDue(readBirthdaySettings(), readBirthdaySeen())} />
        <ChristmasRuntime unlocked={!isLocked && !openingVisible} atHome={!isLocked && !activeApp && !openingVisible}
          blocked={birthdayOpen || !activeApp && birthdayIsDue(readBirthdaySettings(), readBirthdaySeen())} onOpenBeauty={() => handleOpenApp('customizer')}/>
        {notification && (
          <div className="absolute left-3 right-3 top-[max(env(safe-area-inset-top,0px),12px)] z-[100] flex items-center gap-3 rounded-3xl border border-white bg-white/95 p-3 shadow-xl backdrop-blur-xl" role="status">
            <button type="button" onClick={() => openNotifiedChat(notification.chatId)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`查看${notification.name}的新消息`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-teal-100 text-teal-700">
                {notification.avatar ? <img src={notification.avatar} alt="" className="h-full w-full object-cover" /> : notification.name.charAt(0)}
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-xs text-slate-700">{notification.name}</strong>
                <span className="block truncate text-xs text-slate-500">{notification.text}</span>
              </span>
            </button>
            <button type="button" aria-label="关闭消息提醒" onClick={() => setNotification(null)} className="p-2 text-sm text-slate-400">×</button>
          </div>
        )}

        </div>
        {openingVisible && <PhoneOpening key={openingStyle} ready={phoneReady} openingStyle={openingStyle} onComplete={() => setOpeningVisible(false)} />}
        <ErrorDialogHost />
      </div>
    </div>
  );
}
