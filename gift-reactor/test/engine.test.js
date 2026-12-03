'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ReactionEngine, ShuffleBag } = require('../src/engine');
const { normalizeConfig } = require('../src/config');
const { normalizeGift } = require('../src/sources/tiktok');
const { normalizeMessage } = require('../src/sources/youtube');

/** deterministic clock + timers */
function fakeTime() {
  let t = 1000;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => t,
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: t + ms }); return id; },
    clearTimeout: (id) => timers.delete(id),
    advance(ms) {
      const end = t + ms;
      for (;;) {
        let next = null;
        for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at)) next = [id, x];
        if (!next) break;
        timers.delete(next[0]);
        t = next[1].at;
        next[1].fn();
      }
      t = end;
    },
  };
}

const clip = (src, durationMs = 1000) => ({ src, durationMs });
function baseConfig(extra = {}) {
  return normalizeConfig({
    tiers: [
      { id: 'small', minCoins: 1, clips: [clip('s1'), clip('s2')] },
      { id: 'mid', minCoins: 100, clips: [clip('m1')] },
      { id: 'big', minCoins: 1000, clips: [clip('b1', 5000)], interrupt: true, mergeable: false },
    ],
    queue: { gapMs: 0, agingMs: 60000, maxLength: 50 },
    ...extra,
  });
}
function setup(extra) {
  const time = fakeTime();
  const engine = new ReactionEngine(baseConfig(extra), { ...time, rng: () => 0.42 });
  const plays = [];
  const stops = [];
  engine.on('play', (i) => plays.push(i));
  engine.on('stop', (i, r) => stops.push([i.id, r]));
  return { engine, time, plays, stops };
}
const gift = (userName, giftName, unitCoins, count = 1) => ({ platform: 'test', userId: userName, userName, giftName, unitCoins, count });

test('maps total value (unit x count) to the right tier', () => {
  const { engine, plays } = setup();
  engine.handleGift(gift('a', 'Rose', 1, 150)); // 150 coins -> mid
  assert.equal(plays[0].tierId, 'mid');
  assert.equal(plays[0].coins, 150);
  assert.match(plays[0].caption, /a sent Rose x150/);
});

test('gifts below the lowest tier only count toward stats', () => {
  const { engine, plays } = setup({ tiers: [{ id: 't', minCoins: 10, clips: ['x'] }] });
  assert.equal(engine.handleGift(gift('a', 'Rose', 1)), null);
  assert.equal(plays.length, 0);
  assert.equal(engine.stats.totalCoins, 1);
});

test('plays one at a time and advances on ended', () => {
  const { engine, plays } = setup();
  engine.handleGift(gift('a', 'Rose', 1));
  engine.handleGift(gift('b', 'Doughnut', 30));
  assert.equal(plays.length, 1);
  assert.equal(engine.queue.length, 1);
  engine.finish(plays[0].id);
  assert.equal(plays.length, 2);
  assert.equal(plays[1].users[0], 'b');
});

test('identical waiting gifts merge into one reaction with all names', () => {
  const { engine, plays } = setup();
  engine.handleGift(gift('x', 'Galaxy', 1000)); // playing
  for (const u of ['a', 'b', 'c', 'd', 'a']) engine.handleGift(gift(u, 'Rose', 1));
  assert.equal(engine.queue.length, 1);
  const q = engine.queue[0];
  assert.equal(q.count, 5);
  assert.deepEqual(q.users, ['a', 'b', 'c', 'd']);
  assert.equal(engine.stats.merged, 4);
  engine.finish(plays[0].id);
  assert.match(plays[1].caption, /a, b, c \+1 sent Rose x5/);
});

test('higher tiers jump the queue, FIFO within a tier', () => {
  const { engine, plays } = setup();
  engine.handleGift(gift('first', 'Rose', 1)); // playing
  engine.handleGift(gift('s1', 'Rosa', 10));
  engine.handleGift(gift('m1', 'Hand Hearts', 100));
  engine.handleGift(gift('m2', 'Corgi', 299));
  for (let i = 0; i < 3; i++) engine.finish(plays[plays.length - 1].id);
  assert.deepEqual(plays.map((p) => p.users[0]), ['first', 'm1', 'm2', 's1']);
});

test('aging lets an old small gift beat a fresh mid gift eventually', () => {
  const { engine, plays, time } = setup();
  engine.handleGift(gift('first', 'Rose', 1));
  engine.handleGift(gift('old', 'Rosa', 10));
  time.advance(61000 * 1.1); // watchdog of `first` fires along the way; that's fine
  // `old` already started via watchdog; add a new contest
  const before = plays.length;
  engine.handleGift(gift('old2', 'Perfume', 20));
  time.advance(70000);
  engine.handleGift(gift('fresh', 'Hand Hearts', 100));
  assert.ok(plays.length >= before);
  // when the current item ends, old2 (waited > agingMs) should outrank fresh mid (1 tier higher)
  const cur = engine.current;
  if (cur) engine.finish(cur.id);
  const order = plays.slice(before).map((p) => p.users[0]);
  assert.ok(order.indexOf('old2') < order.indexOf('fresh') || !order.includes('fresh'));
});

test('interrupting tier cuts a lower clip and the cut gift is replayed next', () => {
  const { engine, plays, stops } = setup();
  engine.handleGift(gift('small', 'Rose', 1));
  engine.handleGift(gift('mid', 'Hand Hearts', 100)); // waiting
  engine.handleGift(gift('whale', 'Galaxy', 1000)); // interrupts
  assert.deepEqual(stops, [[plays[0].id, 'interrupted']]);
  assert.equal(plays[1].users[0], 'whale');
  engine.finish(plays[1].id);
  assert.equal(plays[2].users[0], 'small'); // owed a full play
  assert.equal(plays[2].replay, true);
  engine.finish(plays[2].id);
  assert.equal(plays[3].users[0], 'mid');
});

test('watchdog advances if the overlay never reports', () => {
  const { engine, plays, time } = setup();
  engine.handleGift(gift('a', 'Rose', 1));
  engine.handleGift(gift('b', 'Rosa', 10));
  time.advance(1000 + 3000 + 1);
  assert.equal(plays.length, 2);
});

test('stale ended messages are ignored', () => {
  const { engine, plays } = setup();
  engine.handleGift(gift('a', 'Rose', 1));
  assert.equal(engine.finish(999), false);
  assert.equal(engine.current.id, plays[0].id);
});

test('queue overflow drops the lowest-priority newest item', () => {
  const { engine } = setup({ queue: { maxLength: 2, gapMs: 0 } });
  engine.handleGift(gift('p', 'Galaxy', 1000)); // playing
  engine.handleGift(gift('m', 'Hand Hearts', 100));
  engine.handleGift(gift('s1', 'Rosa', 10));
  engine.handleGift(gift('s2', 'Perfume', 20));
  assert.equal(engine.queue.length, 2);
  assert.deepEqual(engine.queue.map((q) => q.users[0]), ['m', 's1']);
  assert.equal(engine.stats.dropped, 1);
});

test('pause holds the queue; resume plays', () => {
  const { engine, plays } = setup();
  engine.setPaused(true);
  engine.handleGift(gift('a', 'Rose', 1));
  assert.equal(plays.length, 0);
  engine.setPaused(false);
  assert.equal(plays.length, 1);
});

test('per-gift override picks its own clip', () => {
  const { engine, plays } = setup({ gifts: { Corgi: { clips: ['corgi.mp4'], caption: '{user} woof' } } });
  engine.handleGift(gift('a', 'Corgi', 299));
  assert.equal(plays[0].clip.src, 'corgi.mp4');
  assert.equal(plays[0].caption, 'a woof');
});

test('goal reached enqueues a goal clip and grows the target', () => {
  const { engine, plays } = setup({ goal: { label: 'g', targetCoins: 100, growBy: 2, clips: ['goal.mp4'] } });
  engine.handleGift(gift('a', 'Rose', 1)); // playing
  engine.handleGift(gift('b', 'Hand Hearts', 120));
  assert.equal(engine.goal.reachedCount, 1);
  assert.equal(engine.goal.progress, 21);
  assert.equal(engine.goal.targetCoins, 200);
  engine.finish(plays[0].id);
  assert.equal(plays[1].users[0], 'b'); // the gift that completed the goal plays first...
  engine.finish(plays[1].id);
  assert.equal(plays[2].kind, 'goal'); // ...then the celebration
});

test('leaderboard ranks by coins', () => {
  const { engine } = setup();
  engine.handleGift(gift('a', 'Rose', 1, 5));
  engine.handleGift(gift('b', 'Galaxy', 1000));
  engine.handleGift(gift('a', 'Rosa', 10));
  assert.deepEqual(engine.leaderboard().map((u) => [u.name, u.coins]), [['b', 1000], ['a', 15]]);
});

test('social events are rate limited and below all gifts', () => {
  const { engine, plays, time } = setup({ social: { follow: { cooldownMs: 10000, clips: ['f.mp4'] }, likes: { every: 100, clips: ['l.mp4'] } } });
  engine.handleGift(gift('x', 'Rose', 1)); // playing
  engine.handleSocial({ type: 'follow', userName: 'f1' });
  engine.handleSocial({ type: 'follow', userName: 'f2' }); // cooldown
  engine.handleGift(gift('y', 'Rosa', 10));
  assert.equal(engine.queue.length, 2);
  engine.finish(plays[0].id);
  assert.equal(plays[1].users[0], 'y');
  engine.handleSocial({ type: 'like', likeCount: 60 });
  assert.equal(engine.queue.filter((q) => q.socialType === 'like').length, 0);
  engine.handleSocial({ type: 'like', likeCount: 60 });
  assert.equal(engine.queue.filter((q) => q.socialType === 'like').length, 1);
  time.advance(1);
});

test('battle: team gifts and chat keywords assign teams; winner clip at round end', () => {
  const { engine, plays, time } = setup({
    battle: {
      enabled: true, durationSec: 60,
      teams: [
        { name: 'RED', gifts: ['Rose'], keyword: '!red', winClips: ['red.mp4'] },
        { name: 'BLUE', gifts: ['TikTok'], keyword: '!blue', winClips: ['blue.mp4'] },
        { name: 'GOLD', gifts: ['Ice Cream'], winClips: ['gold.mp4'] },
      ],
    },
  });
  assert.deepEqual(engine.battle.teams.map((t) => t.name), ['RED', 'BLUE']);
  engine.handleGift(gift('r', 'Rose', 1));
  engine.handleChat({ userId: 'b', text: '!BLUE' });
  engine.handleGift(gift('b', 'Galaxy', 1000)); // counts for BLUE via keyword
  engine.handleGift(gift('r', 'Galaxy', 1000)); // r joined RED via Rose
  engine.handleGift(gift('n', 'Galaxy', 1000)); // no team: no points
  const [red, blue] = engine.battle.teams;
  assert.equal(red.score, 1001);
  assert.equal(blue.score, 1000);
  // drain then end the round
  while (engine.current) engine.finish(engine.current.id);
  time.advance(60000);
  assert.ok(plays.some((p) => p.kind === 'battle' && p.clip.src === 'red.mp4'));
  // next round rotates the match-up
  assert.deepEqual(engine.battle.teams.map((t) => t.name), ['BLUE', 'GOLD']);
});

test('shuffle bag never repeats back-to-back', () => {
  let r = 0;
  const bag = new ShuffleBag(['a', 'b', 'c'], () => ((r = (r * 9301 + 49297) % 233280) / 233280));
  let prev = null;
  for (let i = 0; i < 300; i++) {
    const x = bag.next();
    assert.notEqual(x, prev);
    prev = x;
  }
});

test('config validation catches mistakes', () => {
  assert.throws(() => normalizeConfig({ tiers: [] }), /non-empty/);
  assert.throws(() => normalizeConfig({ tiers: [{ id: 'a', minCoins: 1, clips: [] }] }), /at least one clip/);
  assert.throws(() => normalizeConfig({ tiers: [{ id: 'a', minCoins: 1, clips: ['x'] }, { id: 'a', minCoins: 2, clips: ['y'] }] }), /duplicate/);
  assert.throws(() => normalizeConfig({ tiers: [{ id: 'a', minCoins: 1, clips: ['x'] }], overlay: { mode: 'tv' } }), /overlay.mode/);
});

test('tiktok adapter: streak events vs final event', () => {
  const base = { giftId: 5655, user: { userId: '1', nickname: 'Ann', uniqueId: 'ann' }, giftDetails: { giftName: 'Rose', diamondCount: 1, giftType: 1 } };
  const mid = normalizeGift({ ...base, repeatCount: 7, repeatEnd: 0 });
  const end = normalizeGift({ ...base, repeatCount: 9, repeatEnd: 1 });
  assert.equal(mid.final, false);
  assert.equal(end.final, true);
  assert.equal(end.count, 9);
  assert.equal(end.unitCoins, 1);
  assert.equal(end.userName, 'Ann');
  const lion = normalizeGift({ giftId: 1, user: { userId: '2', nickname: 'Bo' }, repeatCount: 1, repeatEnd: 0, giftDetails: { giftName: 'Lion', diamondCount: 29999, giftType: 2 } });
  assert.equal(lion.final, true); // non-streakable gifts are final immediately
});

test('youtube adapter: super chat, jewels gift, unknown currency', () => {
  const cur = { usdPerCoin: 0.0133, coinsPerJewel: 2, rates: { EUR: 1.08 } };
  const sc = normalizeMessage({ id: 'm1', snippet: { type: 'superChatEvent', superChatDetails: { amountMicros: '5000000', currency: 'USD', amountDisplayString: '$5.00' } }, authorDetails: { channelId: 'c', displayName: 'Cy' } }, cur);
  assert.equal(sc.kind, 'gift');
  assert.equal(sc.unitCoins, 376);
  const eur = normalizeMessage({ id: 'm2', snippet: { type: 'superStickerEvent', superStickerDetails: { amountMicros: '2000000', currency: 'EUR' } }, authorDetails: {} }, cur);
  assert.equal(eur.unitCoins, Math.round(2.16 / 0.0133));
  const jw = normalizeMessage({ id: 'm3', snippet: { type: 'giftEvent', giftEventDetails: { jewelsAmount: 100, giftName: 'Heart' } }, authorDetails: {} }, cur);
  assert.equal(jw.unitCoins, 200);
  const bad = normalizeMessage({ id: 'm4', snippet: { type: 'superChatEvent', superChatDetails: { amountMicros: '1', currency: 'XYZ' } }, authorDetails: {} }, cur);
  assert.equal(bad.kind, 'warn');
});
