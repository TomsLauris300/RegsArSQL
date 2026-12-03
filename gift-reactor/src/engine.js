'use strict';
/**
 * ReactionEngine: turns normalised gift / social events into an ordered queue of
 * reaction clips and drives a player (the overlay) one clip at a time.
 *
 * It has no knowledge of TikTok or YouTube: source adapters translate platform
 * events into `handleGift()` / `handleSocial()` / `handleChat()` calls.
 *
 * Events emitted:
 *   'play'   (item)          -> overlay should play item.clip now
 *   'stop'   (item, reason)  -> overlay should stop item (interrupted)
 *   'state'  (snapshot)      -> anything visible changed (queue, leaderboard, goal, battle)
 *   'log'    (entry)         -> human readable activity line
 */
const { EventEmitter } = require('events');

const DEFAULT_CLIP_MS = 15000;
const WATCHDOG_SLACK_MS = 3000;

class ShuffleBag {
  constructor(items, rng) {
    this.items = items.slice();
    this.rng = rng;
    this.bag = [];
    this.last = null;
  }
  next() {
    if (this.items.length === 0) return null;
    if (this.items.length === 1) return this.items[0];
    if (this.bag.length === 0) {
      this.bag = this.items.slice();
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
      // never repeat the clip that just played across a refill boundary
      if (this.bag[this.bag.length - 1] === this.last) {
        [this.bag[0], this.bag[this.bag.length - 1]] = [this.bag[this.bag.length - 1], this.bag[0]];
      }
    }
    this.last = this.bag.pop();
    return this.last;
  }
}

function fillTemplate(tpl, vars) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? '' : String(vars[k])));
}

function joinNames(names, max = 3) {
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max).join(', ')} +${names.length - max}`;
}

class ReactionEngine extends EventEmitter {
  /**
   * @param {object} config  validated config (see config.js)
   * @param {object} [deps]  injectable clock/timers/rng for tests
   */
  constructor(config, deps = {}) {
    super();
    this.config = config;
    this.now = deps.now || Date.now;
    this.setTimer = deps.setTimeout || setTimeout;
    this.clearTimer = deps.clearTimeout || clearTimeout;
    this.rng = deps.rng || Math.random;

    this.tiers = config.tiers.slice().sort((a, b) => a.minCoins - b.minCoins);
    this.bags = new Map();
    this.queue = [];
    this.current = null;
    this.watchdog = null;
    this.paused = false;
    this.seq = 0;

    this.stats = { totalCoins: 0, gifts: 0, reactionsPlayed: 0, dropped: 0, merged: 0, startedAt: this.now() };
    this.users = new Map(); // userId -> { name, coins, gifts }
    this.goal = config.goal ? { ...config.goal, progress: 0, reachedCount: 0 } : null;
    this.lastSocialAt = {};
    this.likeCounter = 0;

    this.battle = null;
    this.battleRound = 0;
    this.battleTimer = null;
    if (config.battle && config.battle.enabled) this.startBattleRound();
  }

  // ---------------------------------------------------------------- helpers
  tierIndexFor(coins) {
    let idx = -1;
    for (let i = 0; i < this.tiers.length; i++) if (coins >= this.tiers[i].minCoins) idx = i;
    return idx;
  }

  pickClip(key, clips) {
    if (!clips || clips.length === 0) return null;
    let bag = this.bags.get(key);
    if (!bag) {
      bag = new ShuffleBag(clips, this.rng);
      this.bags.set(key, bag);
    }
    return bag.next();
  }

  log(text, extra = {}) {
    this.emit('log', { t: this.now(), text, ...extra });
  }

  // ---------------------------------------------------------------- inputs
  /**
   * A finished gift (streaks already collapsed by the adapter).
   * @param {{platform:string,userId:string,userName:string,giftName:string,giftId?:any,
   *          unitCoins:number,count?:number,imageUrl?:string}} g
   */
  handleGift(g) {
    const count = Math.max(1, Math.floor(g.count || 1));
    const unitCoins = Math.max(0, Number(g.unitCoins) || 0);
    const coins = unitCoins * count;
    const userId = String(g.userId || g.userName || 'anon');
    const userName = g.userName || 'someone';

    this.stats.totalCoins += coins;
    this.stats.gifts += count;
    const u = this.users.get(userId) || { name: userName, coins: 0, gifts: 0, avatar: g.avatar };
    u.name = userName;
    u.coins += coins;
    u.gifts += count;
    if (g.avatar) u.avatar = g.avatar;
    this.users.set(userId, u);

    this.log(`${userName} sent ${g.giftName} x${count} (${coins} coins) [${g.platform || '?'}]`, { kind: 'gift' });

    this.applyBattle(userId, userName, g.giftName, coins);
    const result = this.enqueueGift(g, coins, count, userName);
    // the goal celebration queues right behind the gift that completed it
    this.applyGoal(coins, result ? result.tierIndex : 0);
    if (!result) this.emitState();
    return result;
  }

  enqueueGift(g, coins, count, userName) {

    const override = (this.config.gifts || {})[g.giftName];
    const tierIndex = this.tierIndexFor(coins);
    if (tierIndex < 0 && !override) return null;
    const tier = this.tiers[Math.max(0, tierIndex)];
    const key = override ? `gift:${g.giftName}` : `tier:${tier.id}`;
    const clips = override && override.clips ? override.clips : tier.clips;

    const item = {
      kind: 'gift',
      key,
      tierIndex: Math.max(0, tierIndex),
      tierId: tier.id,
      coins,
      count,
      giftName: g.giftName,
      imageUrl: g.imageUrl,
      platform: g.platform,
      users: [userName],
      captionTemplate: (override && override.caption) || tier.caption || '{users} sent {gift} x{count}!',
      mergeable: override ? override.mergeable !== false : tier.mergeable !== false,
      interrupt: Boolean(override ? override.interrupt : tier.interrupt),
      clips,
    };
    return this.enqueue(item);
  }

  /** follow / share / like events: free engagement, lowest priority, rate-limited */
  handleSocial(ev) {
    const social = this.config.social || {};
    let rule = null;
    if (ev.type === 'like') {
      rule = social.likes;
      if (!rule) return null;
      this.likeCounter += Math.max(1, ev.likeCount || 1);
      const every = rule.every || 1000;
      if (this.likeCounter < every) return null;
      this.likeCounter = this.likeCounter % every;
    } else {
      rule = social[ev.type];
      if (!rule) return null;
    }
    const last = this.lastSocialAt[ev.type];
    if (last !== undefined && this.now() - last < (rule.cooldownMs || 30000)) return null;
    if (this.queue.some((q) => q.kind === 'social' && q.socialType === ev.type)) return null;
    this.lastSocialAt[ev.type] = this.now();
    return this.enqueue({
      kind: 'social',
      socialType: ev.type,
      key: `social:${ev.type}`,
      tierIndex: -1,
      tierId: `social:${ev.type}`,
      coins: 0,
      count: 1,
      users: [ev.userName || 'someone'],
      captionTemplate: rule.caption || (ev.type === 'like' ? 'Like goal hit! Thank you!' : '{users} — thank you!'),
      mergeable: false,
      interrupt: false,
      clips: rule.clips,
    });
  }

  /** chat is only used to join battle teams by keyword */
  handleChat(ev) {
    if (!this.battle) return;
    const text = String(ev.text || '').trim().toLowerCase();
    const team = this.battle.teams.find((t) => t.keyword && text === t.keyword.toLowerCase());
    if (team) this.battle.members.set(String(ev.userId || ev.userName), team.name);
  }

  // ---------------------------------------------------------------- queue
  enqueue(item) {
    const qcfg = this.config.queue || {};
    // Merge into an identical item that is still waiting: one clip, many names.
    if (item.mergeable) {
      const twin = this.queue.find((q) => q.mergeable && q.key === item.key && q.giftName === item.giftName);
      if (twin) {
        twin.count += item.count;
        twin.coins += item.coins;
        for (const n of item.users) if (!twin.users.includes(n)) twin.users.push(n);
        this.stats.merged++;
        this.emitState();
        return twin;
      }
    }
    item.id = ++this.seq;
    item.createdAt = this.now();
    item.clip = this.pickClip(item.key, item.clips);
    delete item.clips;
    if (!item.clip) {
      this.log(`no clip configured for ${item.key}; skipped`, { kind: 'warn' });
      return null;
    }

    // Interrupt a lower-tier clip that is playing right now.
    if (item.interrupt && !this.paused && this.current && this.current.tierIndex < item.tierIndex) {
      const cut = this.current;
      this.stopCurrent('interrupted');
      cut.replay = true;
      this.queue.unshift(cut); // the cut gift is owed a full play, right after
      this.start(item);
      return item;
    }

    this.queue.push(item);
    const max = qcfg.maxLength || 50;
    while (this.queue.length > max) {
      // drop the lowest-priority, newest item
      let worst = 0;
      for (let i = 1; i < this.queue.length; i++) {
        const a = this.queue[i];
        const b = this.queue[worst];
        if (a.tierIndex < b.tierIndex || (a.tierIndex === b.tierIndex && a.createdAt >= b.createdAt)) worst = i;
      }
      const [dropped] = this.queue.splice(worst, 1);
      this.stats.dropped++;
      this.log(`queue full: dropped reaction for ${joinNames(dropped.users)}`, { kind: 'warn' });
    }
    if (!this.current) this.playNext();
    else this.emitState();
    return item;
  }

  effectivePriority(item) {
    const aging = (this.config.queue && this.config.queue.agingMs) || 60000;
    return item.tierIndex + (this.now() - item.createdAt) / aging;
  }

  selectNext() {
    if (this.queue.length === 0) return null;
    // replayed (interrupted) items always go first, then highest effective priority, FIFO on ties
    const replay = this.queue.findIndex((q) => q.replay);
    let best = replay;
    if (best < 0) {
      best = 0;
      for (let i = 1; i < this.queue.length; i++) {
        if (this.effectivePriority(this.queue[i]) > this.effectivePriority(this.queue[best])) best = i;
      }
    }
    return this.queue.splice(best, 1)[0];
  }

  playNext() {
    if (this.current || this.paused) return;
    const item = this.selectNext();
    if (!item) {
      this.emitState();
      return;
    }
    this.start(item);
  }

  start(item) {
    item.caption = fillTemplate(item.captionTemplate, {
      users: joinNames(item.users),
      user: item.users[0],
      gift: item.giftName || '',
      count: item.count,
      coins: item.coins,
    });
    item.startedAt = this.now();
    this.current = item;
    this.stats.reactionsPlayed++;
    const clipMs = (item.clip && item.clip.durationMs) || DEFAULT_CLIP_MS;
    this.watchdog = this.setTimer(() => this.finish(item.id, 'watchdog'), clipMs + WATCHDOG_SLACK_MS);
    this.emit('play', item);
    this.emitState();
  }

  /** called by the overlay when the clip has ended (or by the watchdog) */
  finish(playId, reason = 'ended') {
    if (!this.current || this.current.id !== playId) return false;
    if (this.watchdog) this.clearTimer(this.watchdog);
    this.watchdog = null;
    if (reason === 'watchdog') this.log(`player did not report end of #${playId}; moving on`, { kind: 'warn' });
    this.current = null;
    const gap = (this.config.queue && this.config.queue.gapMs) || 0;
    if (gap > 0) this.setTimer(() => this.playNext(), gap);
    else this.playNext();
    return true;
  }

  stopCurrent(reason) {
    if (!this.current) return;
    if (this.watchdog) this.clearTimer(this.watchdog);
    this.watchdog = null;
    const item = this.current;
    this.current = null;
    this.emit('stop', item, reason);
  }

  skip() {
    if (!this.current) return;
    this.stopCurrent('skipped');
    this.playNext();
  }

  setPaused(p) {
    this.paused = Boolean(p);
    if (!this.paused) this.playNext();
    this.emitState();
  }

  clearQueue() {
    this.queue = [];
    this.emitState();
  }

  // ---------------------------------------------------------------- goal
  applyGoal(coins, tierIndex = 0) {
    if (!this.goal || coins <= 0) return;
    this.goal.progress += coins;
    while (this.goal.progress >= this.goal.targetCoins) {
      this.goal.progress -= this.goal.targetCoins;
      this.goal.reachedCount++;
      this.log(`GOAL REACHED: ${this.goal.label}`, { kind: 'goal' });
      if (this.goal.clips && this.goal.clips.length) {
        this.enqueue({
          kind: 'goal',
          key: 'goal',
          tierIndex, // same priority as the gift that completed it, so it plays right after it (FIFO)
          tierId: 'goal',
          coins: 0,
          count: 1,
          users: ['everyone'],
          captionTemplate: this.goal.caption || 'GOAL REACHED! Thank you everyone!',
          mergeable: true, // several goals reached in one burst -> one celebration
          interrupt: false,
          clips: this.goal.clips,
        });
      }
      if (this.goal.growBy) this.goal.targetCoins = Math.round(this.goal.targetCoins * this.goal.growBy);
    }
  }

  // ---------------------------------------------------------------- battle
  startBattleRound() {
    const cfg = this.config.battle;
    const pool = cfg.teams;
    if (!pool || pool.length < 2) return;
    // rotate match-ups: research suggests repeated identical pairings lower gifting
    const n = pool.length;
    const a = this.battleRound % n;
    const b = (a + 1 + Math.floor(this.battleRound / n) % (n - 1)) % n;
    const teams = [pool[a], pool[b === a ? (a + 1) % n : b]].map((t) => ({ ...t, score: 0 }));
    this.battle = { round: ++this.battleRound, teams, members: new Map(), endsAt: this.now() + (cfg.durationSec || 300) * 1000 };
    this.log(`BATTLE round ${this.battle.round}: ${teams[0].name} vs ${teams[1].name}`, { kind: 'battle' });
    if (this.battleTimer) this.clearTimer(this.battleTimer);
    this.battleTimer = this.setTimer(() => this.endBattleRound(), (cfg.durationSec || 300) * 1000);
    this.emitState();
  }

  applyBattle(userId, userName, giftName, coins) {
    if (!this.battle) return;
    let teamName = null;
    const byGift = this.battle.teams.find((t) => (t.gifts || []).includes(giftName));
    if (byGift) {
      teamName = byGift.name;
      this.battle.members.set(userId, teamName);
    } else {
      teamName = this.battle.members.get(userId) || null;
    }
    if (!teamName) return;
    const team = this.battle.teams.find((t) => t.name === teamName);
    if (team) team.score += coins;
  }

  endBattleRound() {
    if (!this.battle) return;
    const [x, y] = this.battle.teams;
    const winner = x.score === y.score ? null : x.score > y.score ? x : y;
    this.log(winner ? `BATTLE won by ${winner.name} (${x.score}-${y.score})` : `BATTLE tied (${x.score})`, { kind: 'battle' });
    const clips = winner ? winner.winClips || this.config.battle.winClips : this.config.battle.tieClips;
    if (clips && clips.length && (x.score > 0 || y.score > 0)) {
      this.enqueue({
        kind: 'battle',
        key: winner ? `battle:${winner.name}` : 'battle:tie',
        tierIndex: this.tiers.length,
        tierId: 'battle',
        coins: 0,
        count: 1,
        users: [winner ? winner.name : 'both teams'],
        captionTemplate: winner ? '{users} WIN the battle!' : "It's a tie!",
        mergeable: false,
        interrupt: false,
        clips,
      });
    }
    this.startBattleRound();
  }

  // ---------------------------------------------------------------- output
  leaderboard(n = 5) {
    return [...this.users.values()].sort((a, b) => b.coins - a.coins).slice(0, n);
  }

  snapshot() {
    const pub = (i) => i && {
      id: i.id, kind: i.kind, tierId: i.tierId, giftName: i.giftName, count: i.count,
      coins: i.coins, users: i.users, caption: i.caption, clip: i.clip, replay: !!i.replay,
    };
    return {
      paused: this.paused,
      current: pub(this.current),
      queue: this.queue.map(pub),
      stats: { ...this.stats, uniqueGifters: this.users.size },
      leaderboard: this.leaderboard(),
      goal: this.goal && { label: this.goal.label, progress: this.goal.progress, targetCoins: this.goal.targetCoins, reachedCount: this.goal.reachedCount },
      battle: this.battle && {
        round: this.battle.round,
        endsAt: this.battle.endsAt,
        teams: this.battle.teams.map((t) => ({ name: t.name, color: t.color, score: t.score, keyword: t.keyword, gifts: t.gifts })),
      },
      tiers: this.tiers.map((t) => ({ id: t.id, label: t.label, minCoins: t.minCoins, menuText: t.menuText })),
    };
  }

  emitState() {
    this.emit('state', this.snapshot());
  }

  dispose() {
    if (this.watchdog) this.clearTimer(this.watchdog);
    if (this.battleTimer) this.clearTimer(this.battleTimer);
  }
}

module.exports = { ReactionEngine, ShuffleBag, fillTemplate, joinNames };
