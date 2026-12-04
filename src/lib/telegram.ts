export interface TelegramUserProfile {
  telegramId: number;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface TelegramBootInfo {
  isTelegram: boolean;
  user: TelegramUserProfile | null;
  startRoomCode: string | null;
  openLeaderboardOnBoot: boolean;
  startArenaOnBoot: boolean;
}

interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
  };
  ready?: () => void;
  expand?: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged?: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

function getWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  const tg = window.Telegram?.WebApp;
  if (!tg) return null;
  // Detect genuine Telegram Mini App session (initData or user or start_param present)
  if (tg.initData || tg.initDataUnsafe?.user || tg.initDataUnsafe?.start_param) {
    return tg;
  }
  return null;
}

export function extractRoomCodeFromParam(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^room[_-]/i, '').toUpperCase();
  if (/^[A-Z0-9]{4,8}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function initTelegramMiniApp(): TelegramBootInfo {
  const tg = getWebApp();
  const params = new URLSearchParams(window.location.search);

  let user: TelegramUserProfile | null = null;
  let startRoomCode: string | null =
    extractRoomCodeFromParam(params.get('room')) ??
    extractRoomCodeFromParam(params.get('tgWebAppStartParam'));

  if (tg) {
    try {
      tg.ready?.();
      tg.expand?.();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('#FAF6F0');
      tg.setBackgroundColor?.('#FAF6F0');
    } catch {
      // Ignore optional client method mismatches across Telegram versions
    }

    const tgUser = tg.initDataUnsafe?.user;
    if (tgUser?.id) {
      const fullName = [tgUser.first_name, tgUser.last_name]
        .filter(Boolean)
        .join(' ')
        .trim();
      user = {
        telegramId: tgUser.id,
        displayName: (fullName || tgUser.username || `TG-${tgUser.id}`).slice(0, 24),
        username: tgUser.username ?? null,
        avatarUrl: tgUser.photo_url ?? null,
      };
    }

    const fromStartParam = extractRoomCodeFromParam(tg.initDataUnsafe?.start_param);
    if (fromStartParam) {
      startRoomCode = fromStartParam;
    }
  }

  // Support forwarded Telegram identity when launched inside JorjiGame Hub iframe
  if (!user) {
    const hubTgIdRaw = params.get('hub_tg_id');
    const hubName = params.get('hub_name')?.trim();
    const parsedTgId = hubTgIdRaw && /^\d+$/.test(hubTgIdRaw) ? Number(hubTgIdRaw) : null;
    if (parsedTgId) {
      user = {
        telegramId: parsedTgId,
        displayName: (hubName || params.get('hub_user') || `TG-${parsedTgId}`).slice(0, 24),
        username: params.get('hub_user') || null,
        avatarUrl: params.get('hub_avatar') || null,
      };
    }
  }

  const startParamRaw = (
    tg?.initDataUnsafe?.start_param ||
    params.get('tgWebAppStartParam') ||
    ''
  ).trim().toLowerCase();

  return {
    isTelegram: Boolean(tg) || params.get('hub') === '1',
    user,
    startRoomCode,
    openLeaderboardOnBoot:
      params.get('tab') === 'leaderboard' || startParamRaw === 'leaderboard',
    startArenaOnBoot: params.get('mode') === 'arena' || startParamRaw === 'arena',
  };
}

export function telegramHaptic(kind: 'light' | 'medium' | 'success' | 'error' | 'select'): void {
  const hf = getWebApp()?.HapticFeedback;
  if (!hf) return;
  try {
    if (kind === 'select') {
      hf.selectionChanged?.();
    } else if (kind === 'success' || kind === 'error') {
      hf.notificationOccurred?.(kind);
    } else {
      hf.impactOccurred?.(kind);
    }
  } catch {
    // No-op on unsupported clients
  }
}

export function buildDirectInviteUrl(code: string): string {
  const cleanCode = code.trim().toUpperCase();
  const botUsername = (import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined)?.replace(/^@/, '').trim();
  const appShortName = (import.meta.env.VITE_TELEGRAM_APP_SHORT_NAME as string | undefined)?.trim();

  if (botUsername) {
    if (appShortName) {
      return `https://t.me/${botUsername}/${appShortName}?startapp=room_${cleanCode}`;
    }
    return `https://t.me/${botUsername}?start=room_${cleanCode}`;
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://blocade-game.vercel.app';
  return `${origin}/?room=${cleanCode}`;
}

export function shareDirectInvite(code: string, hostName: string): { url: string; openedTelegramShare: boolean } {
  const url = buildDirectInviteUrl(code);
  const text = `${hostName} ngajak duel BLOCADE! Klik link ini untuk langsung main (3-2-1 GO!):`;

  navigator.clipboard?.writeText(url).catch(() => {});

  const tg = getWebApp();
  if (tg?.openTelegramLink) {
    const shareLink = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    tg.openTelegramLink(shareLink);
    return { url, openedTelegramShare: true };
  }

  return { url, openedTelegramShare: false };
}
