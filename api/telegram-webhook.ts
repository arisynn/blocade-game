const APP_URL = (process.env.BLOCADE_APP_URL || 'https://blocade-game.vercel.app').replace(/\/$/, '');
const BOT_USERNAME = (process.env.VITE_TELEGRAM_BOT_USERNAME || 'JorjiGameBot').replace(/^@/, '').trim();
const APP_SHORT_NAME = (process.env.VITE_TELEGRAM_APP_SHORT_NAME || '').trim();
const THUMB_URL = `${APP_URL}/george-avatar.jpg`;

interface TelegramUpdate {
  message?: {
    chat?: { id: number };
    from?: { first_name?: string; username?: string };
    text?: string;
  };
  inline_query?: {
    id: string;
    from?: { id: number; first_name?: string; username?: string };
    query: string;
  };
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function extractRoomCode(raw: string): string | null {
  const cleaned = raw.trim().replace(/^room[_-]/i, '').toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(cleaned) ? cleaned : null;
}

function buildBotLaunchUrl(payload: string): string {
  if (APP_SHORT_NAME) {
    return `https://t.me/${BOT_USERNAME}/${APP_SHORT_NAME}?startapp=${payload}`;
  }
  return `https://t.me/${BOT_USERNAME}?start=${payload}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function telegramApi(
  botToken: string,
  method: string,
  body: unknown,
): Promise<{ ok: boolean; data: unknown }> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !(data as { ok?: boolean }).ok) {
    console.error(`[telegramApi] ${method} failed (${res.status}):`, JSON.stringify(data));
    return { ok: false, data };
  }
  return { ok: true, data };
}

async function handleInlineQuery(
  botToken: string,
  inlineQuery: NonNullable<TelegramUpdate['inline_query']>,
): Promise<void> {
  const rawQuery = (inlineQuery.query || '').trim();
  const q = rawQuery.toLowerCase();
  const senderName = escapeHtml((inlineQuery.from?.first_name || 'Player').slice(0, 24));

  const customCode = rawQuery ? extractRoomCode(rawQuery) : null;
  const duelCode = customCode ?? generateRoomCode();

  const allCards = [
    {
      keywords: ['duel', 'vs', 'online', 'room', 'main', 'play', '1v1', duelCode.toLowerCase()],
      result: {
        type: 'article',
        id: `duel-${duelCode}-${Date.now()}`,
        title: customCode
          ? `⚔️ Gabung Duel BLOCADE (Room ${duelCode})`
          : `⚔️ Tantang Duel 1v1 BLOCADE (Room ${duelCode})`,
        description:
          'Kirim undangan duel langsung ke chat ini — 2 orang pertama main (3-2-1 PLAY!), lainnya bisa nonton!',
        thumbnail_url: THUMB_URL,
        thumbnail_width: 512,
        thumbnail_height: 512,
        input_message_content: {
          message_text:
            `⚔️ <b>${senderName} menantang duel BLOCADE!</b>\n\n` +
            `🎯 Papan 9×9 Cozy Pastel Maze Duel\n` +
            `🔑 Room: <code>${duelCode}</code>\n` +
            `⏱️ Tap tombol di bawah untuk langsung masuk arena (<b>3-2-1 PLAY!</b>) & rebut <b>+120 XP</b>!`,
          parse_mode: 'HTML',
        },
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: `🚀 Terima Tantangan (Room ${duelCode})`,
                url: buildBotLaunchUrl(`room_${duelCode}`),
              },
            ],
            [
              {
                text: '🌐 Buka Cepat di Browser',
                url: `${APP_URL}/?room=${duelCode}`,
              },
            ],
          ],
        },
      },
    },
    {
      keywords: ['solo', 'bot', 'ai', 'play', 'main', 'tactician', 'grandmaster', 'xp'],
      result: {
        type: 'article',
        id: `solo-${Date.now()}`,
        title: '🎮 Main BLOCADE Solo (Lawan 3 Bot Pintar)',
        description: 'Tantang Casual, Tactician, hingga Grandmaster & kumpulkan XP ke Leaderboard!',
        thumbnail_url: THUMB_URL,
        thumbnail_width: 512,
        thumbnail_height: 512,
        input_message_content: {
          message_text:
            `🎮 <b>BLOCADE — 9×9 Cozy Tactical Maze Duel</b>\n\n` +
            `Geser pion pastelmu ke baris lawan dan pasang tembok untuk mengunci jalur!\n` +
            `🤖 3 Level Bot: <b>Casual</b> · <b>Tactician</b> · <b>Grandmaster</b>\n` +
            `🏆 Kumpulkan <b>XP</b> otomatis pakai akun Telegram-mu!`,
          parse_mode: 'HTML',
        },
        reply_markup: {
          inline_keyboard: [
            [{ text: '🎮 Main BLOCADE Sekarang', url: buildBotLaunchUrl('play') }],
          ],
        },
      },
    },
    {
      keywords: ['arena', 'watch', 'tonton', 'bot', 'ai', 'duel'],
      result: {
        type: 'article',
        id: `arena-${Date.now()}`,
        title: '⚡ Tonton AI Arena (Tactician vs Grandmaster)',
        description: 'Saksikan 2 bot master adu taktik tembok secara live di layar!',
        thumbnail_url: THUMB_URL,
        thumbnail_width: 512,
        thumbnail_height: 512,
        input_message_content: {
          message_text:
            `⚡ <b>BLOCADE LIVE AI ARENA</b>\n\n` +
            `Tonton pertarungan sengit <b>Tactician (Mint)</b> vs <b>Grandmaster (Coral)</b> secara langsung di papan 9×9!`,
          parse_mode: 'HTML',
        },
        reply_markup: {
          inline_keyboard: [
            [{ text: '⚡ Tonton Live AI Arena', url: buildBotLaunchUrl('arena') }],
          ],
        },
      },
    },
    {
      keywords: ['leaderboard', 'rank', 'top', 'xp', 'skor', 'juara'],
      result: {
        type: 'article',
        id: `leaderboard-${Date.now()}`,
        title: '🏆 Global XP Leaderboard BLOCADE',
        description: 'Lihat peringkat pemain terbaik, Win Streak, dan total XP global!',
        thumbnail_url: THUMB_URL,
        thumbnail_width: 512,
        thumbnail_height: 512,
        input_message_content: {
          message_text:
            `🏆 <b>BLOCADE Global XP Leaderboard</b>\n\n` +
            `Siapa ahli strategi nomor #1 hari ini? Cek peringkat XP & win streak langsung di Mini App!`,
          parse_mode: 'HTML',
        },
        reply_markup: {
          inline_keyboard: [
            [{ text: '🏆 Buka Global Leaderboard', url: buildBotLaunchUrl('leaderboard') }],
          ],
        },
      },
    },
  ];

  const matched = q
    ? allCards.filter(
        (c) =>
          customCode !== null ||
          c.keywords.some((k) => k.includes(q) || q.includes(k)),
      )
    : allCards;

  const results = (matched.length > 0 ? matched : allCards).map((c) => c.result);

  const firstAttempt = await telegramApi(botToken, 'answerInlineQuery', {
    inline_query_id: inlineQuery.id,
    results,
    cache_time: 1,
    is_personal: true,
    button: {
      text: '🎮 Buka Mini App BLOCADE',
      start_parameter: 'play',
    },
  });

  if (!firstAttempt.ok) {
    // Fallback without top button in case client/chat restricts inline button
    await telegramApi(botToken, 'answerInlineQuery', {
      inline_query_id: inlineQuery.id,
      results,
      cache_time: 1,
      is_personal: true,
    });
  }
}

export async function GET(): Promise<Response> {
  return new Response(
    JSON.stringify({ ok: true, bot: BOT_USERNAME, game: 'BLOCADE', inlineReady: true }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

export async function POST(request: Request): Promise<Response> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (!botToken) {
    return new Response(JSON.stringify({ ok: false, error: 'Bot token not configured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (expectedSecret) {
    const receivedSecret = request.headers.get('x-telegram-bot-api-secret-token');
    if (receivedSecret !== expectedSecret) {
      return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  try {
    const update = (await request.json()) as TelegramUpdate;
    console.log(
      '[tg-webhook] update:',
      update.inline_query
        ? `inline_query("${update.inline_query.query}")`
        : update.message?.text
          ? `message("${update.message.text}")`
          : 'other',
    );

    if (update.inline_query) {
      await handleInlineQuery(botToken, update.inline_query);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const msg = update.message;
    const chatId = msg?.chat?.id;
    const text = (msg?.text || '').trim();

    if (!chatId || !text) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const firstName = escapeHtml(msg?.from?.first_name || 'Player');
    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase().split('@')[0];
    const arg = (parts[1] || '').trim();

    if (cmd === '/start') {
      const argLower = arg.toLowerCase();
      if (argLower === 'arena') {
        await telegramApi(botToken, 'sendMessage', {
          chat_id: chatId,
          text: '⚡ <b>BLOCADE AI Arena</b> siap ditonton! Tap tombol di bawah:',
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[{ text: '⚡ Tonton AI Arena', web_app: { url: `${APP_URL}/?mode=arena` } }]],
          },
        });
      } else if (argLower === 'leaderboard') {
        await telegramApi(botToken, 'sendMessage', {
          chat_id: chatId,
          text: '🏆 Cek peringkat XP & win streak pemain <b>BLOCADE</b> secara live!',
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [{ text: '🏆 Buka Global Leaderboard', web_app: { url: `${APP_URL}/?tab=leaderboard` } }],
            ],
          },
        });
      } else if (argLower === 'play') {
        await telegramApi(botToken, 'sendMessage', {
          chat_id: chatId,
          text: `🎮 Siap main, <b>${firstName}</b>? Tap tombol di bawah untuk langsung masuk ke <b>BLOCADE</b>!`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[{ text: '🎮 Main BLOCADE Sekarang', web_app: { url: APP_URL } }]],
          },
        });
      } else {
        const roomCode = arg ? extractRoomCode(arg) : null;
        if (roomCode) {
          await telegramApi(botToken, 'sendMessage', {
            chat_id: chatId,
            text:
              `⚔️ <b>Tantangan BLOCADE Menunggumu!</b>\n\n` +
              `Room: <code>${roomCode}</code>\n` +
              `Akun Telegram-mu langsung tersinkron & match mulai otomatis dengan countdown <b>3-2-1 PLAY!</b>`,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: `🚀 Langsung Main (Room ${roomCode})`,
                    web_app: { url: `${APP_URL}/?room=${roomCode}` },
                  },
                ],
              ],
            },
          });
        } else {
          await telegramApi(botToken, 'sendMessage', {
            chat_id: chatId,
            text:
              `👋 Halo <b>${firstName}</b>! Selamat datang di <b>BLOCADE</b>.\n\n` +
              `Geser pion pastelmu ke baris lawan, pasang tembok untuk mengunci jalur, kumpulkan <b>XP</b>, dan tantang teman di chat mana pun dengan ketik <code>@${BOT_USERNAME}</code>!`,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [{ text: '🎮 Main BLOCADE Sekarang', web_app: { url: APP_URL } }],
                [{ text: '🏆 Global XP Leaderboard', web_app: { url: `${APP_URL}/?tab=leaderboard` } }],
                [{ text: '⚔️ Tantang Teman di Chat', switch_inline_query: 'duel' }],
              ],
            },
          });
        }
      }
    } else if (cmd === '/play') {
      await telegramApi(botToken, 'sendMessage', {
        chat_id: chatId,
        text: '🎯 Siap adu strategi di papan 9×9? Tap tombol di bawah atau tantang teman di grup!',
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🎮 Buka Mini App BLOCADE', web_app: { url: APP_URL } }],
            [{ text: '⚔️ Kirim Tantangan ke Grup/Teman', switch_inline_query: 'duel' }],
          ],
        },
      });
    } else if (cmd === '/leaderboard') {
      await telegramApi(botToken, 'sendMessage', {
        chat_id: chatId,
        text: '🏆 Cek peringkat XP & win streak pemain <b>BLOCADE</b> secara live!',
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🏆 Buka Global Leaderboard', web_app: { url: `${APP_URL}/?tab=leaderboard` } }],
          ],
        },
      });
    }
  } catch {
    // Always return 200 to Telegram
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
