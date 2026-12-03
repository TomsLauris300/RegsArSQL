# gift-reactor

Plays a reaction video on your live stream when a viewer sends a gift. The size of the reaction matches the size of the gift. It works with **TikTok LIVE** and **YouTube Live** (Super Chat, Super Stickers, Jewels gifts, gifted memberships).

```
 TikTok LIVE ──(tiktok-live-connector / Euler)──┐
 YouTube Live ─(Live Streaming API)─────────────┼─► ReactionEngine ──WebSocket──► overlay.html (OBS / LIVE Studio Browser Source)
 Anything else ─(POST /api/gift)────────────────┘   tiers · merge · priority      └► dashboard.html (operator panel + simulator)
                                                    interrupt · goal · battle
```

## Quick start

```bash
cd gift-reactor
npm install
npm run clips          # generates placeholder 1080x1920 clips into ./clips (needs ffmpeg)
cp config.example.json config.json
npm start              # http://127.0.0.1:7355/dashboard.html
```

1. In OBS or TikTok LIVE Studio, add a **Browser Source**:
   - URL: `http://127.0.0.1:7355/overlay.html`
   - Size: 1080×1920
   - Tick "Control audio via OBS"
   - Put it *above* your camera.
2. Open the dashboard and press gift buttons or **Burst test** to check the queue before you go live.
3. Connect a live platform in `config.json`:
   - **TikTok:** set `sources.tiktok.enabled: true` and `username`. Optionally set `EULER_API_KEY` for higher connection limits.
   - **YouTube:** set `sources.youtube.enabled: true` and the live `videoId`. Export `YT_ACCESS_TOKEN` (OAuth) or `YT_API_KEY`.
   - **Other tools** (TikFinity, Streamer.bot, scripts) can push gifts with:
     `curl -X POST localhost:7355/api/gift -H 'content-type: application/json' -d '{"userName":"Ann","giftName":"Rose","unitCoins":1,"count":5}'`
4. Replace the placeholder clips in `clips/` with your real reactions. Keep `durationMs` accurate: it drives the watchdog.

`npm test` runs the engine tests (20 cases).

## How it decides what to play

| Rule | Why |
|---|---|
| **Value → tier.** Total coins (unit × streak count) choose the highest tier whose `minCoins` it reaches. | 50 Roses and one Hand Hearts land in the same tier. |
| **Streaks collapse.** TikTok streak gifts (giftType 1) fire many events. The overlay shows a live "×N" counter, and the engine queues one reaction with the final count. | One clip per streak, never 50. |
| **Merge.** An identical gift that is still waiting in the queue is merged into it: one clip, every name in the caption. | Gift floods don't create a backlog of identical clips. |
| **Priority + aging.** Higher tiers play first, first-in-first-out within a tier. Each waiting item gains +1 tier of priority per `agingMs`. | Big gifters are served fast, and small gifters are never starved. |
| **Interrupt.** Tiers with `interrupt: true` cut a lower clip that is playing. The cut clip replays right after. | Nobody's paid reaction is lost. |
| **Variety.** Clips are drawn from a shuffle bag, never the same clip twice in a row. | Reduces repetition fatigue. |
| **Watchdog.** If the overlay never reports "ended", the queue moves on after `durationMs` + 3 s. | The stream never freezes. |
| **Free triggers.** Follows, shares and like milestones play short "thank you" clips. These are rate limited and rank below every gift. | Rewards engagement that doesn't cost money. |
| **Goal.** A community coin goal fills up, plays a celebration clip and then grows (`growBy`). | A shared target the whole room works toward. |
| **Battle.** Rotating two-team rounds. Viewers join a team with a team gift or a chat keyword. The winner's clip plays at the end of the round. | Head-to-head battles are the best-evidenced gifting mechanic. Rotating match-ups avoids the fatigue of repeating the same pairing. |

Per-gift overrides (`"gifts": {"Corgi": {"clips": [...]}}`) give a specific gift its own signature clip, like TikTok's native gift-linked actions.

## Compliance by design (read before going live)

TikTok's LIVE Monetization Guidelines exclude "pre-recorded, spliced, and looping videos presented as authentic LIVE experiences" and content that is "largely passive, repetitive, unattended". This means a stream that is *only* a looping video plus auto-played clips is likely to have gifts disabled and reach removed. See `../reports/Gift reactive livestream system.md`. The defaults therefore assume:

- **A live host on camera.** `overlay.mode: "overlay"` uses a transparent overlay above your camera. The clip appears as a picture-in-picture card (`reactionLayout: "pip"`) or full-screen over it.
  - `mode: "fullscreen"` with `baseLoop` exists for YouTube or testing only. Label such streams honestly.
- **Live, changing elements on screen:** names, the leaderboard, the goal bar, the battle bar and the streak counter, which react to the room in real time.
- **No randomness for money.** The tier you pay for is always the tier you get. Variants within a tier are equal-value cosmetics. Don't add "mystery", "jackpot" or spin-wheel rewards: TikTok treats gift-for-a-chance as gambling-like.
- **A neutral menu, not begging.** The on-screen menu lists what each tier does. Don't loop voice lines asking for gifts.
- **Pause when you step away.** Use the **Pause reactions** button.

## Files

- `src/engine.js`: queue/tier/merge/priority/goal/battle logic (no I/O, fully tested)
- `src/sources/tiktok.js`: TikTok LIVE adapter (streak handling, follows/shares/likes/chat)
- `src/sources/youtube.js`: YouTube adapter (Super Chat/Sticker, Jewels `giftEvent`, memberships; currency → coin-equivalents)
- `src/server.js`: HTTP + WebSocket server, static files, `/api/gift`, `/api/state`
- `public/overlay.html`: the stream overlay (1080×1920, scales to any size)
- `public/dashboard.html`: operator panel, simulator, live preview
- `scripts/make-sample-clips.sh`: placeholder clip generator

## Notes and limits

- **TikTok:** there is no official TikTok API for LIVE gifts. `tiktok-live-connector` is unofficial, reverse-engineered and **AGPL-3.0**. It is fine for your own channel. If you sell this as a hosted service, use Euler Stream's managed WebSocket/API instead, or comply with the AGPL. The connector can break when TikTok changes things.
- **YouTube quota:** `liveChatMessages.list` costs 5 quota units per call. The default 10,000 units a day is about 2,000 polls, roughly 4.4 h at 8 s polling. Request more quota, or move to `streamList` for long streams.
- **Coin-equivalents:**
  - USD → coins uses `currency.usdPerCoin` (≈ the $0.0133 retail coin price).
  - Jewels and gifted memberships use the `coinsPerJewel` / `coinsPerGiftedMembership` settings.
  - The dashboard's "est. creator payout" assumes about $0.005 per coin gifted. TikTok doesn't publish its rate.
- **Server security:**
  - The server binds to `127.0.0.1`.
  - If you expose it (`HOST=0.0.0.0`), set `CONTROL_TOKEN` and open the dashboard with `?token=...`.
  - Use **one** real overlay. The dashboard preview is read-only (`?preview=1`).
