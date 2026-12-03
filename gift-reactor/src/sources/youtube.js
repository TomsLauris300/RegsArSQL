'use strict';
/**
 * YouTube Live source using the official YouTube Live Streaming API
 * (liveChatMessages.list polling). Paid events become gifts normalised to
 * "coin-equivalents" so they share the same tier ladder as TikTok:
 *
 *   Super Chat / Super Sticker : amount in USD / currency.usdPerCoin
 *   Jewels gift (giftEvent)    : jewels * currency.coinsPerJewel
 *   Gifted memberships         : count * currency.coinsPerGiftedMembership
 *
 * Quota: list costs 5 units; the default project quota is 10,000 units/day,
 * i.e. ~2,000 polls. At an 8 s interval that is ~4.4 h of streaming per day.
 * For longer streams request more quota or move to liveChatMessages.streamList.
 *
 * Auth: set YT_ACCESS_TOKEN (OAuth bearer, recommended) or YT_API_KEY.
 */

const API = 'https://www.googleapis.com/youtube/v3';

function authParams() {
  const headers = {};
  let key = '';
  if (process.env.YT_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.YT_ACCESS_TOKEN}`;
  else if (process.env.YT_API_KEY) key = `&key=${encodeURIComponent(process.env.YT_API_KEY)}`;
  return { headers, key };
}

async function getJson(url) {
  const { headers, key } = authParams();
  const res = await fetch(url + key, { headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`YouTube API ${res.status}: ${(body.error && body.error.message) || res.statusText}`);
  return body;
}

function toUsd(amountMicros, currency, rates) {
  const amount = Number(amountMicros || 0) / 1e6;
  const rate = currency === 'USD' ? 1 : rates[currency];
  return rate ? amount * rate : null;
}

/** Map one liveChatMessage resource to a normalised event (or null). */
function normalizeMessage(m, cur) {
  const s = m.snippet || {};
  const a = m.authorDetails || {};
  const user = { userId: a.channelId || s.authorChannelId || 'anon', userName: a.displayName || 'someone', avatar: a.profileImageUrl, platform: 'youtube' };
  const rates = cur.rates || {};
  switch (s.type) {
    case 'superChatEvent':
    case 'superStickerEvent': {
      const d = s.superChatDetails || s.superStickerDetails || {};
      const usd = toUsd(d.amountMicros, d.currency, rates);
      if (usd === null) return { kind: 'warn', message: `no FX rate for ${d.currency}; add currency.rates.${d.currency}` };
      return {
        kind: 'gift', ...user,
        giftName: s.type === 'superChatEvent' ? `Super Chat ${d.amountDisplayString || ''}`.trim() : `Super Sticker ${d.amountDisplayString || ''}`.trim(),
        unitCoins: Math.round(usd / cur.usdPerCoin), count: 1, id: m.id,
      };
    }
    case 'giftEvent': {
      // Jewels gifts on YouTube Live. Field names per API docs; tolerate variants.
      const d = s.giftEventDetails || s.giftDetails || {};
      const jewels = Number(d.jewelsAmount ?? d.jewelsCount ?? d.jewels ?? 0);
      const count = Math.max(1, Number(d.comboCount ?? d.count ?? 1));
      return {
        kind: 'gift', ...user,
        giftName: d.giftName || d.altText || 'YouTube Gift',
        unitCoins: Math.round((jewels / count) * (cur.coinsPerJewel || 2)), count, id: m.id,
      };
    }
    case 'membershipGiftingEvent': {
      const n = Number((s.membershipGiftingDetails || {}).giftMembershipsCount || 1);
      return { kind: 'gift', ...user, giftName: 'Gifted memberships', unitCoins: cur.coinsPerGiftedMembership || 375, count: n, id: m.id };
    }
    case 'newSponsorEvent':
      return { kind: 'social', ...user, type: 'follow', id: m.id };
    case 'textMessageEvent':
      return { kind: 'chat', ...user, text: (s.textMessageDetails || {}).messageText || s.displayMessage || '', id: m.id };
    default:
      return null;
  }
}

/**
 * @param {object} opts {videoId? , liveChatId?, minPollMs?, currency}
 * @param {object} sink same interface as the TikTok source
 */
function startYouTube(opts, sink) {
  let stopped = false;
  let timer = null;
  let pageToken = '';
  let liveChatId = opts.liveChatId || null;
  const seen = new Set();
  const minPoll = opts.minPollMs || 8000;
  let firstPage = true;

  const resolveChat = async () => {
    const r = await getJson(`${API}/videos?part=liveStreamingDetails&id=${encodeURIComponent(opts.videoId)}`);
    const id = r.items && r.items[0] && r.items[0].liveStreamingDetails && r.items[0].liveStreamingDetails.activeLiveChatId;
    if (!id) throw new Error('video has no active live chat (not live yet?)');
    return id;
  };

  const poll = async () => {
    if (stopped) return;
    let wait = minPoll;
    try {
      if (!liveChatId) {
        sink.status({ source: 'youtube', state: 'connecting', message: opts.videoId });
        liveChatId = await resolveChat();
        sink.status({ source: 'youtube', state: 'connected', message: liveChatId });
      }
      const url = `${API}/liveChat/messages?part=snippet,authorDetails&maxResults=2000&liveChatId=${encodeURIComponent(liveChatId)}${pageToken ? `&pageToken=${pageToken}` : ''}`;
      const r = await getJson(url);
      pageToken = r.nextPageToken || pageToken;
      wait = Math.max(minPoll, r.pollingIntervalMillis || 0);
      for (const m of r.items || []) {
        if (seen.has(m.id)) continue; // Jewels combos re-use the same id: count once
        seen.add(m.id);
        if (firstPage) continue; // don't replay chat history from before we connected
        const ev = normalizeMessage(m, opts.currency);
        if (!ev) continue;
        if (ev.kind === 'gift') sink.gift(ev);
        else if (ev.kind === 'social') sink.social(ev);
        else if (ev.kind === 'chat') sink.chat(ev);
        else if (ev.kind === 'warn') sink.status({ source: 'youtube', state: 'warn', message: ev.message });
      }
      firstPage = false;
      if (seen.size > 20000) seen.clear();
    } catch (err) {
      sink.status({ source: 'youtube', state: 'error', message: String(err.message || err) });
      wait = 30000;
      if (/not live|no active/.test(String(err.message))) liveChatId = opts.liveChatId || null;
    }
    timer = setTimeout(poll, wait);
  };

  if (!process.env.YT_ACCESS_TOKEN && !process.env.YT_API_KEY) {
    sink.status({ source: 'youtube', state: 'error', message: 'set YT_ACCESS_TOKEN or YT_API_KEY' });
    return { stop() {} };
  }
  poll();
  return { stop() { stopped = true; if (timer) clearTimeout(timer); } };
}

module.exports = { startYouTube, normalizeMessage };
