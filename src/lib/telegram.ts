export interface TelegramUserProfile {
  telegramId: number | null;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface TelegramBootInfo {
  isTelegram: boolean;
  user: TelegramUserProfile | null;
  hubKey: string | null;
  launchedFromHub: boolean;
  startRoomCode: string | null;
  openLeaderboardOnBoot: boolean;
  startArenaOnBoot: boolean;
  hubReturnUrl: string;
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
  BackButton?: {
    show?: () => void;
    hide?: () => void;
    onClick?: (cb: () => void) => void;
    offClick?: (cb: () => void) => void;
  };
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

  // Support forwarded JorjiGame ecosystem identity or restore from sessionStorage
  const hubParam = params.get('hub');
  let hubReturnUrl = 'https://jorji-game.vercel.app';
  if (hubParam && /^https?:\/\//i.test(hubParam)) {
    hubReturnUrl = hubParam.replace(/\/$/, '');
    try {
      sessionStorage.setItem('jorji_eco_hub_url_v1', hubReturnUrl);
    } catch {}
  } else {
    try {
      const savedHub = sessionStorage.getItem('jorji_eco_hub_url_v1');
      if (savedHub && /^https?:\/\//i.test(savedHub)) hubReturnUrl = savedHub;
    } catch {}
  }

  let hubKey = params.get('hub_key')?.trim() || null;
  if (hubKey) {
    try {
      sessionStorage.setItem('jorji_eco_hub_key_v1', hubKey);
    } catch {}
  } else {
    try {
      hubKey = sessionStorage.getItem('jorji_eco_hub_key_v1');
    } catch {}
  }

  if (user) {
    try {
      sessionStorage.setItem('jorji_eco_user_v1', JSON.stringify(user));
    } catch {}
  } else {
    const hubTgIdRaw = params.get('hub_tg_id');
    const hubName = params.get('hub_name')?.trim();
    const parsedTgId = hubTgIdRaw && /^\d+$/.test(hubTgIdRaw) ? Number(hubTgIdRaw) : null;
    if (parsedTgId || hubName || hubKey) {
      user = {
        telegramId: parsedTgId,
        displayName: (hubName || params.get('hub_user') || (parsedTgId ? `TG-${parsedTgId}` : 'Player')).slice(0, 24),
        username: params.get('hub_user') || null,
        avatarUrl: params.get('hub_avatar') || null,
      };
      try {
        sessionStorage.setItem('jorji_eco_user_v1', JSON.stringify(user));
      } catch {}
    } else {
      try {
        const cached = sessionStorage.getItem('jorji_eco_user_v1');
        if (cached) user = JSON.parse(cached) as TelegramUserProfile;
      } catch {}
    }
  }

  const startParamRaw = (
    tg?.initDataUnsafe?.start_param ||
    params.get('tgWebAppStartParam') ||
    ''
  ).trim().toLowerCase();

  const entryParam = params.get('entry');
  let launchedFromHub = false;
  if (entryParam === 'hub') {
    launchedFromHub = true;
    try {
      sessionStorage.setItem('jorji_eco_entry_v1', 'hub');
    } catch {}
  } else if (entryParam === 'chat') {
    launchedFromHub = false;
    try {
      sessionStorage.setItem('jorji_eco_entry_v1', 'chat');
    } catch {}
  } else if (hubParam && !params.get('tgWebAppStartParam') && !params.get('room')) {
    launchedFromHub = true;
  } else {
    try {
      launchedFromHub = sessionStorage.getItem('jorji_eco_entry_v1') === 'hub';
    } catch {}
  }

  return {
    isTelegram: Boolean(tg),
    user,
    hubKey,
    launchedFromHub,
    startRoomCode,
    openLeaderboardOnBoot:
      params.get('tab') === 'leaderboard' || startParamRaw === 'leaderboard',
    startArenaOnBoot: params.get('mode') === 'arena' || startParamRaw === 'arena',
    hubReturnUrl,
  };
}

export function bindTelegramBackButton(visible: boolean, onBack: () => void): () => void {
  const bb = getWebApp()?.BackButton;
  if (!bb) return () => {};
  try {
    if (visible) {
      bb.show?.();
      bb.onClick?.(onBack);
    } else {
      bb.hide?.();
    }
  } catch {}
  return () => {
    try {
      bb.offClick?.(onBack);
      bb.hide?.();
    } catch {}
  };
}

export function navigateToJorjiHub(params: {
  hubUrl?: string;
  tab?: 'arcade' | 'leaderboard' | 'profile';
  displayName?: string | null;
  telegramId?: number | null;
  username?: string | null;
  avatarUrl?: string | null;
  hubKey?: string | null;
}): void {
  const target = new URL(params.hubUrl || 'https://jorji-game.vercel.app');
  target.searchParams.set('from_game', '1');
  if (params.tab && params.tab !== 'arcade') target.searchParams.set('tab', params.tab);
  if (params.hubKey) target.searchParams.set('hub_key', params.hubKey);
  if (params.telegramId) target.searchParams.set('hub_tg_id', String(params.telegramId));
  if (params.displayName) target.searchParams.set('hub_name', params.displayName);
  if (params.username) target.searchParams.set('hub_user', params.username);
  if (params.avatarUrl) target.searchParams.set('hub_avatar', params.avatarUrl);
  window.location.assign(target.toString());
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
