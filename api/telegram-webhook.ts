const APP_URL = (process.env.BLOCADE_APP_URL || 'https://blocade-game.vercel.app').replace(/\/$/, '');

interface TelegramUpdate {
  message?: {
    chat?: { id: number };
    from?: { first_name?: string; username?: string };
    text?: string;
  };
}

function extractRoomCode(text: string): string | null {
  const parts = text.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const raw = parts[1].replace(/^room[_-]/i, '').toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(raw) ? raw : null;
}

async function sendTelegramMessage(
  botToken: string,
  chatId: number,
  text: string,
  inlineKeyboard: Array<Array<{ text: string; web_app: { url: string } }>>,
): Promise<void> {
  await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: inlineKeyboard,
      },
    }),
  });
}

export async function GET(): Promise<Response> {
  return new Response(JSON.stringify({ ok: true, bot: 'JorjiGameBot', game: 'BLOCADE' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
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
    const msg = update.message;
    const chatId = msg?.chat?.id;
    const text = (msg?.text || '').trim();

    if (!chatId || !text) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const firstName = msg?.from?.first_name || 'Player';
    const cmd = text.split(/\s+/)[0].toLowerCase().split('@')[0];

    if (cmd === '/start') {
      const roomCode = extractRoomCode(text);
      if (roomCode) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `⚔️ <b>Tantangan BLOCADE Menunggumu!</b>\n\nRoom: <code>${roomCode}</code>\nAkun Telegram-mu langsung tersinkron & match mulai otomatis dengan countdown <b>3-2-1 PLAY!</b>`,
          [
            [
              {
                text: `🚀 Langsung Main (Room ${roomCode})`,
                web_app: { url: `${APP_URL}/?room=${roomCode}` },
              },
            ],
          ],
        );
      } else {
        await sendTelegramMessage(
          botToken,
          chatId,
          `👋 Halo <b>${firstName}</b>! Selamat datang di <b>BLOCADE</b>.\n\nGeser pion pastelmu ke baris lawan, pasang tembok untuk mengunci jalur, kumpulkan <b>XP</b>, dan rebut posisi #1 di <b>Global Leaderboard</b>!`,
          [
            [{ text: '🎮 Main BLOCADE Sekarang', web_app: { url: APP_URL } }],
            [{ text: '🏆 Global XP Leaderboard', web_app: { url: `${APP_URL}/?tab=leaderboard` } }],
          ],
        );
      }
    } else if (cmd === '/play') {
      await sendTelegramMessage(
        botToken,
        chatId,
        `🎯 Siap adu strategi di papan 9×9? Tap tombol di bawah untuk langsung buka <b>BLOCADE</b>!`,
        [[{ text: '🎮 Buka Mini App BLOCADE', web_app: { url: APP_URL } }]],
      );
    } else if (cmd === '/leaderboard') {
      await sendTelegramMessage(
        botToken,
        chatId,
        `🏆 Cek peringkat XP & win streak pemain <b>BLOCADE</b> secara live!`,
        [[{ text: '🏆 Buka Global Leaderboard', web_app: { url: `${APP_URL}/?tab=leaderboard` } }]],
      );
    }
  } catch {
    // Always return 200 to Telegram so malformed updates don't cause retry storms
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
