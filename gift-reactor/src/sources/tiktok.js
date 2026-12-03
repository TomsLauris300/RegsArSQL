'use strict';
/**
 * TikTok LIVE source, built on the unofficial `tiktok-live-connector` (AGPL-3.0).
 * TikTok has no official public API for LIVE gift events (as of late 2026);
 * connections are signed through Euler Stream. Set EULER_API_KEY for higher limits.
 *
 * Streak handling: streakable gifts (giftType 1) fire repeatedly with a growing
 * repeatCount and a final event with repeatEnd=true. We report "streak" progress
 * immediately (so the overlay can show the combo counter) and send the gift to
 * the engine once, with the final count.
 */

function pickUser(data) {
  const u = data.user || {};
  return {
    userId: String(u.userId || u.uniqueId || data.userId || data.uniqueId || 'anon'),
    userName: u.nickname || u.uniqueId || data.nickname || data.uniqueId || 'someone',
    avatar: (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || data.profilePictureUrl,
  };
}

function normalizeGift(data) {
  const d = data.giftDetails || data.extendedGiftInfo || {};
  const unitCoins = Number(d.diamondCount ?? d.diamond_count ?? data.diamondCount ?? 0);
  const giftType = d.giftType ?? data.giftType;
  const repeatEnd = Boolean(data.repeatEnd);
  return {
    ...pickUser(data),
    platform: 'tiktok',
    giftId: data.giftId,
    giftName: d.giftName || d.name || data.giftName || `gift#${data.giftId}`,
    unitCoins,
    count: Math.max(1, Number(data.repeatCount) || 1),
    streakable: giftType === 1,
    final: giftType !== 1 || repeatEnd,
    imageUrl: (d.icon && d.icon.url && d.icon.url[0]) || data.giftPictureUrl,
    groupId: data.groupId,
  };
}

/**
 * @param {object} opts {username, signApiKey?}
 * @param {object} sink {gift(g), streak(g), social(ev), chat(ev), status(s)}
 */
function startTikTok(opts, sink) {
  let lib;
  try {
    lib = require('tiktok-live-connector');
  } catch (e) {
    sink.status({ source: 'tiktok', state: 'error', message: 'tiktok-live-connector not installed (npm install)' });
    return { stop() {} };
  }
  const { TikTokLiveConnection, WebcastEvent } = lib;
  const conn = new TikTokLiveConnection(opts.username, {
    signApiKey: opts.signApiKey || process.env.EULER_API_KEY || undefined,
    enableExtendedGiftInfo: true,
  });
  let stopped = false;
  let retry = 0;
  let timer = null;

  const connect = () => {
    sink.status({ source: 'tiktok', state: 'connecting', message: `@${opts.username}` });
    conn.connect().then((state) => {
      retry = 0;
      sink.status({ source: 'tiktok', state: 'connected', message: `room ${state.roomId}` });
    }).catch((err) => {
      sink.status({ source: 'tiktok', state: 'error', message: String(err && err.message || err) });
      schedule();
    });
  };
  const schedule = () => {
    if (stopped) return;
    const delay = Math.min(60000, 5000 * 2 ** retry++);
    timer = setTimeout(connect, delay);
  };

  conn.on(WebcastEvent.GIFT, (data) => {
    const g = normalizeGift(data);
    if (g.final) sink.gift(g);
    else sink.streak(g);
  });
  conn.on(WebcastEvent.CHAT, (data) => sink.chat({ ...pickUser(data), platform: 'tiktok', text: data.comment }));
  conn.on(WebcastEvent.FOLLOW, (data) => sink.social({ ...pickUser(data), platform: 'tiktok', type: 'follow' }));
  conn.on(WebcastEvent.SHARE, (data) => sink.social({ ...pickUser(data), platform: 'tiktok', type: 'share' }));
  conn.on(WebcastEvent.LIKE, (data) => sink.social({ ...pickUser(data), platform: 'tiktok', type: 'like', likeCount: data.likeCount }));
  conn.on(WebcastEvent.STREAM_END, () => {
    sink.status({ source: 'tiktok', state: 'ended', message: 'stream ended' });
    schedule();
  });
  conn.on('disconnected', () => {
    sink.status({ source: 'tiktok', state: 'disconnected', message: 'reconnecting' });
    schedule();
  });

  connect();
  return {
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      conn.disconnect().catch(() => {});
    },
  };
}

module.exports = { startTikTok, normalizeGift };
